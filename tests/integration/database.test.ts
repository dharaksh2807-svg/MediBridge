import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import type { Prisma } from "@/generated/prisma/client";
// Explicit opt-in against an isolated database with the foundation migration applied.
const connection = process.env.TEST_DATABASE_URL;
const db = connection
  ? new PrismaClient({
      adapter: new PrismaPg({
        connectionString: connection,
        connectionTimeoutMillis: 10000,
      }),
      log: [],
    })
  : null;
afterAll(async () => {
  await db?.$disconnect();
});
async function fixture(tx: Prisma.TransactionClient) {
  const suffix = randomUUID();
  const user = await tx.user.create({
    data: {
      name: "Synthetic test user",
      email: `${suffix}@test.invalid`,
      passwordHash: "not-a-login-hash",
    },
  });
  const facility = await tx.facility.create({
    data: {
      code: suffix,
      name: "Synthetic test facility",
      type: "TEST",
      timezone: "UTC",
      storageCapabilities: [],
    },
  });
  const medicine = await tx.medicine.create({
    data: {
      canonicalCode: suffix,
      genericName: "Synthetic",
      displayName: "Synthetic",
      strength: "1",
      dosageForm: "TABLET",
      unitOfMeasure: "UNIT",
      category: "TEST",
      configuredCriticality: "NORMAL",
      storageRequirements: [],
    },
  });
  const batch = await tx.medicineBatch.create({
    data: {
      facilityId: facility.id,
      medicineId: medicine.id,
      batchNumber: suffix,
      expiryDate: new Date("2030-01-01"),
      receivedAt: new Date("2026-12-06"),
      qualityStatus: "RELEASED",
      storageStatus: "AMBIENT",
      physicalQuantity: 10,
    },
  });
  return { user, facility, medicine, batch };
}
describe.skipIf(!db)("PostgreSQL migration integrity", () => {
  it("rejects blocked buckets exceeding physical and rolls back the fixture", async () => {
    await expect(
      db!.$transaction(async (tx) => {
        const { batch } = await fixture(tx);
        await tx.medicineBatch.update({
          where: { id: batch.id },
          data: { reservedQuantity: 11 },
        });
      }),
    ).rejects.toThrow(/MedicineBatch_invariants/);
  });
  it("history cannot be edited", async () => {
    await expect(
      db!.$transaction(async (tx) => {
        const f = await fixture(tx);
        const e = await tx.inventoryLedgerEntry.create({
          data: {
            batchId: f.batch.id,
            facilityId: f.facility.id,
            medicineId: f.medicine.id,
            eventType: "RECEIPT",
            physicalDelta: 10,
            referenceType: "TEST",
            referenceId: "test",
            reason: "Synthetic test",
            idempotencyKey: "test",
            actorUserId: f.user.id,
          },
        });
        await tx.inventoryLedgerEntry.update({
          where: { id: e.id },
          data: { physicalDelta: 1 },
        });
      }),
    ).rejects.toThrow(/append-only/);
  });
  it("one request can create multiple ledger rows; rollback removes all", async () => {
    let batchId = "";
    const rollback = new Error("TEST_ROLLBACK");
    await expect(
      db!.$transaction(async (tx) => {
        const f = await fixture(tx);
        batchId = f.batch.id;
        const common = {
          batchId: f.batch.id,
          facilityId: f.facility.id,
          medicineId: f.medicine.id,
          referenceType: "TEST",
          referenceId: "test",
          reason: "Synthetic test",
          idempotencyKey: "shared-request-key",
          actorUserId: f.user.id,
        };
        await tx.inventoryLedgerEntry.create({
          data: { ...common, eventType: "RECEIPT", physicalDelta: 10 },
        });
        await tx.inventoryLedgerEntry.create({
          data: { ...common, eventType: "QUARANTINE", quarantinedDelta: 2 },
        });
        expect(
          await tx.inventoryLedgerEntry.count({ where: { batchId } }),
        ).toBe(2);
        throw rollback;
      }),
    ).rejects.toThrow("TEST_ROLLBACK");
    expect(
      await db!.medicineBatch.findUnique({ where: { id: batchId } }),
    ).toBeNull();
  });
});
