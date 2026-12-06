import { z } from "zod";
import {
  uuidSchema,
  positiveQuantitySchema,
  reasonSchema,
  idempotencyKeySchema,
} from "./common";
export const transferStatusSchema = z.enum([
  "PROPOSED",
  "PENDING_APPROVAL",
  "RESERVED",
  "DISPATCHED",
  "IN_TRANSIT",
  "PARTIALLY_RECEIVED",
  "COMPLETED",
  "REJECTED",
  "CANCELLED",
  "EXCEPTION",
]);
export type TransferStatus = z.infer<typeof transferStatusSchema>;
export const transferProposalSchema = z
  .object({
    recommendationId: uuidSchema.optional(),
    donorFacilityId: uuidSchema,
    recipientFacilityId: uuidSchema,
    medicineId: uuidSchema,
    proposedQuantity: positiveQuantitySchema,
    requiredBy: z.iso.datetime().optional(),
    reason: reasonSchema,
    idempotencyKey: idempotencyKeySchema,
  })
  .strict()
  .refine(
    (x) => x.donorFacilityId !== x.recipientFacilityId,
    "Donor and recipient must differ",
  );
