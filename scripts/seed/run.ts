import "dotenv/config";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../../src/generated/prisma/client";
import { hashPassword } from "../../src/server/auth/password";
import { seedConfiguration } from "../seed-guard";
import { buildSyntheticDataset } from "./dataset";
import { SEED_VERSION } from "./ids";

export type SeedRunResult = {
  status: "APPLIED" | "ALREADY_APPLIED";
  counts: Record<string, number>;
};

export async function seedSyntheticDataset(
  db: PrismaClient,
  options: { scenarioAsOf: string; password: string },
): Promise<SeedRunResult> {
  const passwordHash = await hashPassword(options.password);
  const dataset = buildSyntheticDataset({
    scenarioAsOf: options.scenarioAsOf,
    passwordHash,
  });
  const asOf = new Date(dataset.scenarioAsOf);
  const requestHash = `${SEED_VERSION}:${dataset.scenarioAsOf}`;

  return db.$transaction(
    async (tx): Promise<SeedRunResult> => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(18284601)`;

      const previous = await tx.idempotencyRecord.findUnique({
        where: { key: SEED_VERSION },
      });
      if (previous) {
        if (
          previous.action !== "DEMO_SEED" ||
          previous.requestHash !== requestHash
        ) {
          throw new Error(
            "Seed marker conflicts with requested configuration; existing data preserved.",
          );
        }
        const existingCounts: Record<string, number> = {
          facilities: await tx.facility.count(),
          medicines: await tx.medicine.count(),
          batches: await tx.medicineBatch.count(),
          consumptionRecords: await tx.consumptionRecord.count(),
        };
        return {
          status: "ALREADY_APPLIED",
          counts: existingCounts,
        };
      }

      if (
        (await tx.user.count()) > 0 ||
        (await tx.facility.count()) > 0 ||
        (await tx.medicine.count()) > 0
      ) {
        throw new Error(
          "Seed requires an empty database; existing data was preserved.",
        );
      }

      const actor = dataset.users[0];
      await tx.role.createMany({ data: dataset.roles });
      await tx.facility.createMany({ data: dataset.facilities });
      await tx.user.createMany({ data: dataset.users });
      await tx.userRole.createMany({ data: dataset.userRoles });
      await tx.facilityMembership.createMany({
        data: dataset.facilityMemberships,
      });

      await tx.idempotencyRecord.create({
        data: {
          key: SEED_VERSION,
          action: "DEMO_SEED",
          entityType: "User",
          entityId: actor.id,
          requestHash,
          createdAt: asOf,
        },
      });

      await tx.medicine.createMany({ data: dataset.medicines });
      await tx.supplier.createMany({ data: dataset.suppliers });
      await tx.supplierMedicine.createMany({ data: dataset.supplierMedicines });
      await tx.transportPricingProfile.createMany({
        data: dataset.transportPricingProfiles,
      });
      await tx.routeCache.createMany({ data: dataset.routeCache });
      await tx.stockPolicy.createMany({ data: dataset.stockPolicies });
      await tx.medicineBatch.createMany({ data: dataset.medicineBatches });
      await tx.consumptionRecord.createMany({ data: dataset.consumptionRecords });
      await tx.purchaseOrder.createMany({ data: dataset.purchaseOrders });
      await tx.purchaseOrderLine.createMany({
        data: dataset.purchaseOrderLines,
      });
      await tx.recommendation.createMany({ data: dataset.recommendations });
      await tx.recommendationCandidate.createMany({
        data: dataset.recommendationCandidates,
      });
      await tx.transfer.createMany({ data: dataset.transfers });
      await tx.transferLineBatch.createMany({ data: dataset.transferLineBatches });
      await tx.transferEvent.createMany({ data: dataset.transferEvents });
      await tx.inventoryLedgerEntry.createMany({
        data: dataset.inventoryLedgerEntries,
      });
      await tx.simulationRun.createMany({ data: dataset.simulationRuns });
      await tx.decisionExplanation.createMany({
        data: dataset.decisionExplanations,
      });
      await tx.auditEvent.createMany({ data: dataset.auditEvents });

      return {
        status: "APPLIED" as const,
        counts: {
          facilities: dataset.facilities.length,
          medicines: dataset.medicines.length,
          batches: dataset.medicineBatches.length,
          consumptionRecords: dataset.consumptionRecords.length,
          ledgerEntries: dataset.inventoryLedgerEntries.length,
          purchaseOrders: dataset.purchaseOrders.length,
          transfers: dataset.transfers.length,
        },
      };
    },
    { timeout: 60000 },
  );
}

async function main() {
  const config = seedConfiguration(process.env);
  const db = new PrismaClient({
    adapter: new PrismaPg({
      connectionString: config.DATABASE_URL,
      connectionTimeoutMillis: 10000,
    }),
    log: [],
  });
  try {
    const result = await seedSyntheticDataset(db, {
      scenarioAsOf: config.SCENARIO_AS_OF,
      password: config.DEMO_SEED_PASSWORD,
    });
    if (result.status === "ALREADY_APPLIED") {
      console.log("Synthetic seed already applied; existing data preserved.");
    } else {
      console.log(
        `Synthetic seed completed (${result.counts.facilities} facilities, ${result.counts.medicines} medicines, ${result.counts.batches} batches, ${result.counts.consumptionRecords} consumption records). Passwords and connection details are never printed.`,
      );
    }
  } finally {
    await db.$disconnect();
  }
}

const isEntrypoint =
  typeof process !== "undefined" &&
  Boolean(process.argv[1]) &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href;

if (isEntrypoint) {
  main().catch(() => {
    console.error(
      "Synthetic seed failed. Check documented seed prerequisites and database availability. No credentials were logged.",
    );
    process.exitCode = 1;
  });
}
