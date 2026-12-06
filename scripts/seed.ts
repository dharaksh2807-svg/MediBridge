import "dotenv/config";
import { createHash } from "node:crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { hashPassword } from "../src/server/auth/password";
import { seedConfiguration } from "./seed-guard";
import { roleSchema } from "../src/contracts/auth";
const seedKey = "medibridge-foundation-v1";
function seedId(label: string): string {
  const hex = createHash("sha256")
    .update(seedKey + ":" + label)
    .digest("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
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
    const passwordHash = await hashPassword(config.DEMO_SEED_PASSWORD);
    const asOf = new Date(config.SCENARIO_AS_OF);
    const day = (offset: number) =>
      new Date(asOf.getTime() + offset * 86400000);
    await db.$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(18284601)`;
        const seedHash = "foundation-v1:" + config.SCENARIO_AS_OF;
        const previous = await tx.idempotencyRecord.findUnique({
          where: { key: seedKey },
        });
        if (previous) {
          if (
            previous.action !== "DEMO_SEED" ||
            previous.requestHash !== seedHash
          )
            throw new Error(
              "Seed marker conflicts with requested configuration; existing data preserved.",
            );
          console.log("Seed already applied; existing data preserved.");
          return;
        }
        if (
          (await tx.user.count()) ||
          (await tx.facility.count()) ||
          (await tx.medicine.count())
        )
          throw new Error(
            "Seed requires an empty foundation database; existing data was preserved.",
          );
        const facilities = [];
        for (const [index, name] of [
          "Central Community Hospital",
          "North District Hospital",
          "East Care Centre",
        ].entries())
          facilities.push(
            await tx.facility.create({
              data: {
                id: seedId(`facility-${index}`),
                createdAt: asOf,
                updatedAt: asOf,
                code: `DEMO-${String.fromCharCode(65 + index)}`,
                name: `Synthetic ${name}`,
                type: "HOSPITAL",
                timezone: "Asia/Kolkata",
                status: "ACTIVE",
                latitude: [23.2599, 23.28, 23.25][index],
                longitude: [77.4126, 77.39, 77.45][index],
                storageCapabilities: ["AMBIENT"],
              },
            }),
          );
        const users = [];
        for (const code of roleSchema.options) {
          const role = await tx.role.create({
            data: {
              id: seedId(`role-${code}`),
              code,
              name: code.replaceAll("_", " "),
            },
          });
          const user = await tx.user.create({
            data: {
              id: seedId(`user-${code}`),
              createdAt: asOf,
              updatedAt: asOf,
              name: `Demo ${role.name}`,
              email: `${code.toLowerCase()}@demo.medibridge.invalid`,
              passwordHash,
            },
          });
          await tx.userRole.create({
            data: {
              id: seedId(`user-role-${code}`),
              userId: user.id,
              roleId: role.id,
            },
          });
          // Manager at B approves A's inventory officer requests; separate identities enforce SoD.
          const facility =
            facilities[
              code === "FACILITY_MANAGER" || code === "LOGISTICS_COORDINATOR"
                ? 1
                : 0
            ];
          await tx.facilityMembership.create({
            data: {
              id: seedId(`membership-${code}`),
              userId: user.id,
              facilityId: facility.id,
            },
          });
          users.push(user);
        }
        const actor = users[0];
        await tx.idempotencyRecord.create({
          data: {
            key: seedKey,
            action: "DEMO_SEED",
            entityType: "User",
            entityId: actor.id,
            requestHash: "foundation-v1:" + config.SCENARIO_AS_OF,
            createdAt: asOf,
          },
        });
        const medicine = await tx.medicine.create({
          data: {
            id: seedId("medicine"),
            createdAt: asOf,
            updatedAt: asOf,
            canonicalCode: "DEMO-X",
            genericName: "Synthetic Medicine X",
            displayName: "Medicine X (synthetic)",
            strength: "10 mg",
            dosageForm: "TABLET",
            unitOfMeasure: "TABLET",
            category: "DEMO",
            configuredCriticality: "HIGH",
            storageRequirements: ["AMBIENT"],
          },
        });
        for (const [index, facility] of facilities.entries()) {
          await tx.stockPolicy.create({
            data: {
              facilityId: facility.id,
              medicineId: medicine.id,
              id: seedId(`policy-${index}`),
              updatedAt: asOf,
              safetyStockQuantity: [10, 30, 25][index],
              reviewPeriodDays: 7,
              forecastHorizonDays: 30,
              minRemainingShelfLifeDays: null,
              deliverySafetyBufferMinutes: 60,
              serviceDependencyScore: 0.5,
            },
          });
          for (let b = 0; b < 2; b++) {
            const closing = b === 0 ? [10, 40, 20][index] : [10, 60, 25][index];
            const consumed = index === 0 && b === 1 ? 150 : 0;
            const blocked = index === 1 && b === 1 ? 20 : 0;
            const batch = await tx.medicineBatch.create({
              data: {
                facilityId: facility.id,
                medicineId: medicine.id,
                id: seedId(`batch-${index}-${b}`),
                createdAt: asOf,
                updatedAt: asOf,
                batchNumber: `DEMO-${index}-${b}`,
                expiryDate: day(b === 0 ? 10 : 180),
                receivedAt: day(-31),
                qualityStatus: "RELEASED",
                storageStatus: "AMBIENT",
                physicalQuantity: closing,
                quarantinedQuantity: blocked,
              },
            });
            const common = {
              facilityId: facility.id,
              medicineId: medicine.id,
              batchId: batch.id,
              actorUserId: actor.id,
              referenceType: "DEMO_SEED",
              referenceId: seedKey,
              reason: "Synthetic opening fixture",
              idempotencyKey: seedKey,
            };
            await tx.inventoryLedgerEntry.create({
              data: {
                ...common,
                id: seedId(`receipt-${index}-${b}`),
                eventType: "RECEIPT",
                physicalDelta: closing + consumed,
                createdAt: day(-31),
              },
            });
            if (blocked)
              await tx.inventoryLedgerEntry.create({
                data: {
                  ...common,
                  id: seedId(`quarantine-${index}-${b}`),
                  eventType: "QUARANTINE",
                  quarantinedDelta: blocked,
                  createdAt: day(-30),
                },
              });
            if (consumed)
              for (let d = -30; d < 0; d++) {
                await tx.inventoryLedgerEntry.create({
                  data: {
                    ...common,
                    id: seedId(`consumption-ledger-${index}-${b}-${d}`),
                    eventType: "CONSUMPTION",
                    physicalDelta: -5,
                    createdAt: day(d),
                  },
                });
                await tx.consumptionRecord.create({
                  data: {
                    facilityId: facility.id,
                    medicineId: medicine.id,
                    id: seedId(`consumption-${index}-${d}`),
                    consumedOn: day(d),
                    quantity: 5,
                    source: "SYNTHETIC",
                    confidence: 1,
                    createdAt: day(d),
                  },
                });
              }
          }
        }
        const supplier = await tx.supplier.create({
          data: {
            id: seedId("supplier"),
            code: "DEMO-SUPPLIER",
            name: "Synthetic supplier",
            leadTimeDays: 3,
            minimumOrderQuantity: 10,
            packSize: 10,
            status: "ACTIVE",
          },
        });
        await tx.supplierMedicine.create({
          data: {
            id: seedId("supplier-medicine"),
            supplierId: supplier.id,
            medicineId: medicine.id,
            leadTimeDays: 3,
            minimumOrderQuantity: 10,
            packSize: 10,
            unitCostMinor: 100,
            currency: "INR",
          },
        });
        await tx.transportPricingProfile.create({
          data: {
            id: seedId("transport-profile"),
            name: "Synthetic ambient vehicle",
            currency: "INR",
            fixedVehicleMinor: 10000,
            ratePerKmMinor: 1000,
            handlingCostMinor: 1000,
            specialHandlingMinor: 0,
            coldChainCostMinor: 0,
            supportsColdChain: false,
            maxUnitsPerTrip: 100,
          },
        });
        await tx.auditEvent.create({
          data: {
            actorUserId: actor.id,
            id: seedId("seed-audit"),
            action: "DEMO_SEED",
            entityType: "Seed",
            entityId: seedKey,
            reason: "Initialize synthetic demonstration",
            requestId: seedKey,
            createdAt: asOf,
          },
        });
      },
      { timeout: 60000 },
    );
    console.log(
      "Synthetic seed completed. Passwords and connection details are never printed.",
    );
  } finally {
    await db.$disconnect();
  }
}
main().catch(() => {
  console.error(
    "Seed failed. Check the documented seed prerequisites and database availability. No credentials were logged.",
  );
  process.exitCode = 1;
});
