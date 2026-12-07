import type { BatchDTO, Quantity, UUID } from "@/contracts/dto";

export type DataProvenance = "VERIFIED" | "ESTIMATED" | "SIMULATED";

export type ExpiryRiskLevel =
  | "EXPIRED"
  | "EXCLUDED"
  | "CRITICAL"
  | "HIGH"
  | "MEDIUM"
  | "LOW";

export type RedistributionSuitabilityStatus =
  | "SUITABLE"
  | "UNSUITABLE"
  | "UNKNOWN";

export type ExclusionReasonCode =
  | "EXPIRED"
  | "NOT_QUALITY_RELEASED"
  | "FULLY_QUARANTINED"
  | "FULLY_RESERVED"
  | "ZERO_USABLE_QUANTITY"
  | "INVALID_BUCKETS";

export type RiskExplanationCode =
  | "BATCH_EXPIRED"
  | "BATCH_NOT_RELEASED"
  | "BATCH_QUARANTINED_STOCK_EXCLUDED"
  | "BATCH_RESERVED_STOCK_EXCLUDED"
  | "BATCH_ZERO_USABLE_QUANTITY"
  | "ZERO_CONSUMPTION_RATE"
  | "PROJECTED_UNUSED_BEFORE_EXPIRY"
  | "SHORT_REMAINING_SHELF_LIFE"
  | "FEFO_QUEUE_DELAY_EXPOSURE"
  | "FULLY_CONSUMED_BEFORE_EXPIRY"
  | "SHELF_LIFE_POLICY_MISSING"
  | "INSUFFICIENT_POST_DELIVERY_SHELF_LIFE"
  | "STORAGE_REQUIREMENT_MISMATCH"
  | "HANDLING_RESTRICTION_MISMATCH"
  | "RECIPIENT_DEMAND_UNKNOWN"
  | "RECIPIENT_CANNOT_CONSUME_IN_TIME"
  | "SUITABLE_FOR_REDISTRIBUTION";

export type ExpiryBatchInput = BatchDTO & {
  receivedAt?: string | null;
  unitCostMinor?: number | null;
  storageRequirements?: readonly string[];
  handlingRestrictions?: readonly string[];
  provenance?: DataProvenance;
};

export interface RedistributionContext {
  readonly expectedDeliveryDays: number;
  readonly recipientDailyConsumptionRate: number | null;
  readonly minRemainingShelfLifeAtArrivalDays?: number | null;
  readonly recipientSupportedStorage?: readonly string[];
  readonly transportSupportedStorage?: readonly string[];
  readonly recipientHandlingCapabilities?: readonly string[];
  readonly transportHandlingCapabilities?: readonly string[];
}

export interface ExpiryPolicyConfig {
  readonly criticalShelfLifeDays: number;
  readonly highRiskShelfLifeDays: number;
  readonly mediumRiskShelfLifeDays: number;
  readonly minRedistributionQuantity: number;
}

export const DEFAULT_EXPIRY_POLICY: ExpiryPolicyConfig = {
  criticalShelfLifeDays: 14,
  highRiskShelfLifeDays: 30,
  mediumRiskShelfLifeDays: 60,
  minRedistributionQuantity: 1,
};

export interface RiskExplanation {
  readonly code: RiskExplanationCode;
  readonly severity: "INFO" | "WARNING" | "CRITICAL";
  readonly message: string;
  readonly metrics?: Readonly<Record<string, number | string | boolean>>;
}

export interface BatchEligibilityResult {
  readonly batch: ExpiryBatchInput;
  readonly isEligible: boolean;
  readonly isExpired: boolean;
  readonly daysUntilExpiry: number;
  readonly authoritativeUsableQuantity: Quantity;
  readonly exclusionReasons: readonly ExclusionReasonCode[];
}

export interface RedistributionAssessment {
  readonly status: RedistributionSuitabilityStatus;
  readonly requiresHumanReview: boolean;
  readonly remainingShelfLifeAtArrivalDays: number;
  readonly recipientProjectedConsumableQuantity: number | null;
  readonly maxRedistributableQuantity: Quantity;
  readonly recommendedRedistributionQuantity: Quantity;
  readonly blockers: readonly RiskExplanation[];
  readonly notes: readonly RiskExplanation[];
}

export interface BatchExpiryProjection {
  readonly batchId: UUID;
  readonly batchNumber: string;
  readonly medicineId: UUID;
  readonly facilityId: UUID;
  readonly expiryDate: string;
  readonly qualityStatus: string;
  readonly physicalQuantity: Quantity;
  readonly reservedQuantity: Quantity;
  readonly quarantinedQuantity: Quantity;
  readonly expiredQuantity: Quantity;
  readonly usableQuantity: Quantity;
  readonly daysUntilExpiry: number;
  readonly isEligible: boolean;
  readonly isExpired: boolean;
  readonly fefoRank: number | null;
  readonly exclusionReasons: readonly ExclusionReasonCode[];
  readonly projectedConsumedQuantity: number;
  readonly potentiallyUnusedQuantity: number;
  readonly expiryExposureRatio: number;
  readonly expiryExposureValueMinor: number | null;
  readonly riskLevel: ExpiryRiskLevel;
  readonly redistribution: RedistributionAssessment | null;
  readonly explanations: readonly RiskExplanation[];
}

export interface ExpiryEngineInput {
  readonly asOfFacilityDate: string;
  readonly batches: readonly ExpiryBatchInput[];
  readonly dailyConsumptionRate: number;
  readonly redistributionContext?: RedistributionContext;
  readonly policy?: Partial<ExpiryPolicyConfig>;
}

export interface ExpiryIntelligenceSummary {
  readonly asOfFacilityDate: string;
  readonly totalBatchesEvaluated: number;
  readonly eligibleBatchCount: number;
  readonly expiredBatchCount: number;
  readonly excludedNonExpiredBatchCount: number;
  readonly totalPhysicalQuantity: Quantity;
  readonly totalReservedQuantity: Quantity;
  readonly totalQuarantinedQuantity: Quantity;
  readonly totalExpiredBucketQuantity: Quantity;
  readonly totalUsableQuantity: Quantity;
  readonly totalProjectedConsumedQuantity: number;
  readonly totalPotentiallyUnusedQuantity: number;
  readonly totalExpiryExposureValueMinor: number | null;
  readonly redistributionCandidateBatchIds: readonly UUID[];
  readonly humanReviewRequiredBatchIds: readonly UUID[];
  readonly totalRecommendedRedistributionQuantity: Quantity;
}

export interface ExpiryEngineOutput {
  readonly summary: ExpiryIntelligenceSummary;
  readonly fefoOrderedEligibleBatches: readonly BatchExpiryProjection[];
  readonly expiredBatches: readonly BatchExpiryProjection[];
  readonly excludedBatches: readonly BatchExpiryProjection[];
  readonly allBatches: readonly BatchExpiryProjection[];
  readonly assumptions: readonly string[];
}

export interface FefoAllocationLine {
  readonly batchId: UUID;
  readonly batchNumber: string;
  readonly expiryDate: string;
  readonly fefoRank: number;
  readonly usableBeforeAllocation: Quantity;
  readonly allocatedQuantity: Quantity;
  readonly remainingUsableAfterAllocation: Quantity;
  readonly isPartialBatchAllocation: boolean;
}

export interface FefoAllocationInput {
  readonly asOfFacilityDate: string;
  readonly batches: readonly ExpiryBatchInput[];
  readonly requestedQuantity: Quantity;
}

export interface FefoAllocationResult {
  readonly asOfFacilityDate: string;
  readonly requestedQuantity: Quantity;
  readonly totalUsableAvailable: Quantity;
  readonly totalAllocatedQuantity: Quantity;
  readonly shortfallQuantity: Quantity;
  readonly isFulfilled: boolean;
  readonly allocations: readonly FefoAllocationLine[];
  readonly excludedBatchIds: readonly UUID[];
  readonly reconciliation: {
    readonly totalPhysicalQuantity: Quantity;
    readonly totalReservedQuantity: Quantity;
    readonly totalQuarantinedQuantity: Quantity;
    readonly totalExpiredBucketQuantity: Quantity;
    readonly totalUsableBeforeAllocation: Quantity;
    readonly totalUsableAfterAllocation: Quantity;
  };
}
