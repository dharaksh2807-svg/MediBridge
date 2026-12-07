import "dotenv/config";
import { randomBytes } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { spawn, type ChildProcess } from "node:child_process";
import pg from "pg";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { seedSyntheticDataset } from "./seed/run";

// A new, uniquely named schema only. Never migrate, reset or seed public/application data.
const connection = process.env.TEST_DATABASE_URL || process.env.DIRECT_URL;
if (!connection)
  throw new Error(
    "Set TEST_DATABASE_URL or DIRECT_URL for disposable PostgreSQL schema tests.",
  );
const schema = `medibridge_test_${randomBytes(8).toString("hex")}`;
const url = new URL(connection);
url.searchParams.set("schema", schema);
url.searchParams.set("options", `-c search_path=${schema}`);
const testUrl = url.toString();
const client = new pg.Client({
  connectionString: connection,
  connectionTimeoutMillis: 10000,
});
let db: PrismaClient | undefined;
let server: ChildProcess | undefined;
let created = false;
async function stopServer() {
  if (!server || server.exitCode !== null) return;
  const child = server;
  await new Promise<void>((resolve) => {
    child.once("exit", () => resolve());
    child.kill("SIGTERM");
    const force = setTimeout(() => child.kill("SIGKILL"), 5000);
    force.unref();
  });
}
try {
  await client.connect();
  await client.query(`CREATE SCHEMA "${schema}"`);
  created = true;
  await client.query(`SET search_path TO "${schema}"`);
  for (const directory of (
    await readdir("prisma/migrations", { withFileTypes: true })
  )
    .filter((x) => x.isDirectory())
    .sort((a, b) => a.name.localeCompare(b.name))) {
    const sql = await readFile(
      `prisma/migrations/${directory.name}/migration.sql`,
      "utf8",
    );
    await client.query(sql);
  }
  console.log("Applied all migrations to a new disposable PostgreSQL schema.");
  db = new PrismaClient({
    adapter: new PrismaPg({ connectionString: testUrl }, { schema }),
  });
  const password =
    process.env.DEMO_SEED_PASSWORD || randomBytes(24).toString("hex");
  const scenarioAsOf = process.env.SCENARIO_AS_OF || "2026-12-06T00:00:00.000Z";
  await seedSyntheticDataset(db, { scenarioAsOf, password });
  console.log("Seeded synthetic fixtures in the disposable schema.");
  const port = "3187";
  const baseUrl = `http://localhost:${port}`;
  const env = {
    ...process.env,
    DATABASE_URL: testUrl,
    TEST_DATABASE_URL: testUrl,
    NEXTAUTH_URL: baseUrl,
    TEST_AUTH_BASE_URL: baseUrl,
    DEMO_SEED_PASSWORD: password,
    SCENARIO_AS_OF: scenarioAsOf,
    APP_ENV: "demo",
  };
  server = spawn(
    process.execPath,
    ["node_modules/next/dist/bin/next", "start", "--port", port],
    { env, stdio: ["ignore", "ignore", "pipe"] },
  );
  // Do not print raw server/driver errors, which can include connection details.
  server.stderr?.resume();
  let ready = false;
  for (let i = 0; i < 100; i++) {
    if (server.exitCode !== null)
      throw new Error("Integration application failed to start.");
    try {
      ready = (await fetch(`${baseUrl}/api/auth/csrf`)).ok;
    } catch {
      /* startup */
    }
    if (ready) break;
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  if (!ready) throw new Error("Integration application did not become ready.");
  const code = await new Promise<number>((resolve, reject) => {
    const tests = spawn(
      process.execPath,
      [
        "node_modules/vitest/vitest.mjs",
        "run",
        "--no-file-parallelism",
        "--testTimeout=30000",
        "--hookTimeout=30000",
      ],
      { env, stdio: "inherit" },
    );
    tests.on("error", reject);
    tests.on("exit", (result) => resolve(result ?? 1));
  });
  process.exitCode = code;
} catch (error) {
  console.error(
    "Disposable integration run failed:",
    error instanceof Error ? error.name : "unknown error",
  );
  process.exitCode = 1;
} finally {
  await stopServer();
  await db?.$disconnect();
  if (created) {
    await client.query(`DROP SCHEMA "${schema}" CASCADE`);
    console.log("Removed the disposable test schema.");
  }
  await client.end();
}
