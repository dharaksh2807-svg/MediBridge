import { z } from "zod";
import { evaluateBatchEligibility } from "./eligibility";
import { sortEligibleBatchesFEFO } from "./fefo";
import {
  buildIneligibleBatchProjection,
  projectEligibleBatchesFEFO,
} from "./projection";
import {
  DEFAULT_EXPIRY_POLICY,
  type ExpiryEngineInput,
  type ExpiryEngineOutput,
  type ExpiryPolicyConfig,
} from "./types";

function round4(value: number): number {
  return Math.round(value * 10_000) / 10_000;
}

const DOCUMENTED_ASSUMPTIONS: readonly string[] = [
  "Authoritative usable quantity is computed via src/domain/inventory/quantities.ts (usableQuantity), ensuring physical - reserved - quarantined - expired >= 0 and qualityStatus === 'RELEASED'.",
  "Expiry boundary follows docs/ALGORITHMS.md: a batch is expired when expiryDate < asOfFacilityDate (facility-local YYYY-MM-DD). A batch with expiryDate === asOfFacilityDate remains usable for that day.",
  "FEFO ordering sorts eligible batches deterministically by expiryDate ascending, receivedAt ascending, then stable batch id ascending.",
  "Consumption is projected sequentially in FEFO order at a constant dailyConsumptionRate; earlier-expiring batches deplete before later batches begin consuming.",
  "When recipient minRemainingShelfLifeAtArrivalDays is omitted or null, no clinical default is invented; status is set to UNKNOWN with SHELF_LIFE_POLICY_MISSING for human review.",
  "This engine is purely analytical and never mutates input DTOs or persisted database inventory.",
];

export function analyzeExpiryIntelligence(
  input: ExpiryEngineInput,
): ExpiryEngineOutput {
  z.iso.date().parse(input.asOfFacilityDate);

  if (
    input.dailyConsumptionRate < 0 ||
    !Number.isFinite(input.dailyConsumptionRate)
  ) {
    throw new Error(
      `dailyConsumptionRate must be a finite non-negative number, received: ${input.dailyConsumptionRate}`,
    );
  }

  const policy: ExpiryPolicyConfig = {
    ...DEFAULT_EXPIRY_POLICY,
    ...input.policy,
  };

  const eligibilityResults = input.batches.map((batch) =>
    evaluateBatchEligibility(batch, input.asOfFacilityDate),
  );

  const eligibleRaw = eligibilityResults.filter((r) => r.isEligible);
  const expiredRaw = eligibilityResults.filter((r) => r.isExpired);
  const excludedNonExpiredRaw = eligibilityResults.filter(
    (r) => !r.isEligible && !r.isExpired,
  );

  const fefoSorted = sortEligibleBatchesFEFO(eligibleRaw);

  const fefoOrderedEligibleBatches = projectEligibleBatchesFEFO(
    fefoSorted,
    input.dailyConsumptionRate,
    policy,
    input.redistributionContext,
  );

  const expiredBatches = expiredRaw.map(buildIneligibleBatchProjection);
  const excludedBatches = excludedNonExpiredRaw.map(
    buildIneligibleBatchProjection,
  );

  const allBatches = [
    ...fefoOrderedEligibleBatches,
    ...expiredBatches,
    ...excludedBatches,
  ];

  const totalPhysicalQuantity = input.batches.reduce(
    (s, b) => s + b.physicalQuantity,
    0,
  );
  const totalReservedQuantity = input.batches.reduce(
    (s, b) => s + b.reservedQuantity,
    0,
  );
  const totalQuarantinedQuantity = input.batches.reduce(
    (s, b) => s + b.quarantinedQuantity,
    0,
  );
  const totalExpiredBucketQuantity = input.batches.reduce(
    (s, b) => s + b.expiredQuantity,
    0,
  );
  const totalUsableQuantity = fefoOrderedEligibleBatches.reduce(
    (s, b) => s + b.usableQuantity,
    0,
  );
  const totalProjectedConsumedQuantity = round4(
    fefoOrderedEligibleBatches.reduce(
      (s, b) => s + b.projectedConsumedQuantity,
      0,
    ),
  );
  const totalPotentiallyUnusedQuantity = round4(
    fefoOrderedEligibleBatches.reduce(
      (s, b) => s + b.potentiallyUnusedQuantity,
      0,
    ) +
      expiredBatches.reduce((s, b) => s + b.potentiallyUnusedQuantity, 0),
  );

  const valuedBatches = allBatches.filter(
    (b) => b.expiryExposureValueMinor !== null,
  );
  const totalExpiryExposureValueMinor =
    valuedBatches.length > 0
      ? valuedBatches.reduce(
          (s, b) => s + (b.expiryExposureValueMinor ?? 0),
          0,
        )
      : null;

  const redistributionCandidateBatchIds = fefoOrderedEligibleBatches
    .filter((b) => b.redistribution?.status === "SUITABLE")
    .map((b) => b.batchId);

  const humanReviewRequiredBatchIds = fefoOrderedEligibleBatches
    .filter((b) => b.redistribution?.requiresHumanReview === true)
    .map((b) => b.batchId);

  const totalRecommendedRedistributionQuantity =
    fefoOrderedEligibleBatches.reduce(
      (s, b) =>
        s + (b.redistribution?.recommendedRedistributionQuantity ?? 0),
      0,
    );

  return {
    summary: {
      asOfFacilityDate: input.asOfFacilityDate,
      totalBatchesEvaluated: input.batches.length,
      eligibleBatchCount: fefoOrderedEligibleBatches.length,
      expiredBatchCount: expiredBatches.length,
      excludedNonExpiredBatchCount: excludedBatches.length,
      totalPhysicalQuantity,
      totalReservedQuantity,
      totalQuarantinedQuantity,
      totalExpiredBucketQuantity,
      totalUsableQuantity,
      totalProjectedConsumedQuantity,
      totalPotentiallyUnusedQuantity,
      totalExpiryExposureValueMinor,
      redistributionCandidateBatchIds,
      humanReviewRequiredBatchIds,
      totalRecommendedRedistributionQuantity,
    },
    fefoOrderedEligibleBatches,
    expiredBatches,
    excludedBatches,
    allBatches,
    assumptions: DOCUMENTED_ASSUMPTIONS,
  };
}
