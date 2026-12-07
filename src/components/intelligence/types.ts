import type {
  CanonicalRoleCode,
  DataProvenance,
  ForecastDataQuality,
  MedicineCriticality,
  RouteSource,
  UrgencyTier,
} from "@/components/shared/types";
import type { TransferDTO } from "@/contracts/dto";

export type ExpiryWindowDays = 7 | 15 | 30 | 60;
export type ExpiryWindowFilter = ExpiryWindowDays | "expired" | "all";

export interface ActorScopeContext {
  userId: string;
  roles: CanonicalRoleCode[];
  facilityIds: string[];
  isAdmin: boolean;
  scenarioAsOf: string;
}

export interface PotentialRecipientFacility {
  facilityId: string;
  facilityCode: string;
  facilityName: string;
  storageCompatible: boolean;
  minRemainingShelfLifeDays: number | null;
  remainingShelfLifeDaysAtArrival: number | null;
  /** Null when recipient shelf-life policy is missing and requires human review. */
  shelfLifeEligible: boolean | null;
  recipientNeedQuantity: number;
  recipientDaysOfSupply: number | null;
  recipientUrgencyTier: UrgencyTier;
  straightLineDistanceKm: number | null;
  roadDistanceKm: number | null;
  etaMinutes: number | null;
  estimatedCostMinor: number | null;
  currency: string;
  routeSource: RouteSource;
  feasibilityNote: string;
}

export interface ExpiryBatchItem {
  batchId: string;
  batchNumber: string;
  facilityId: string;
  facilityCode: string;
  facilityName: string;
  facilityTimezone: string;
  medicineId: string;
  canonicalCode: string;
  medicineDisplayName: string;
  strength: string;
  dosageForm: string;
  unitOfMeasure: string;
  criticality: MedicineCriticality;
  storageRequirements: string[];
  expiryDate: string;
  receivedAt: string;
  daysUntilExpiry: number;
  expiryWindow: "EXPIRED" | "7D" | "15D" | "30D" | "60D";
  qualityStatus: string;
  physicalQuantity: number;
  reservedQuantity: number;
  quarantinedQuantity: number;
  expiredQuantity: number;
  usableAvailableQuantity: number;
  /** 1-based FEFO rank among eligible released batches for this facility+medicine; null if ineligible. */
  fefoOrder: number | null;
  fefoEligibilityStatus:
    | "ELIGIBLE"
    | "EXPIRED"
    | "QUARANTINED"
    | "PENDING_QC"
    | "DEPLETED";
  fefoViolationFlag: boolean;
  fefoViolationReason: string | null;
  averageDailyUsage: number | null;
  dataQuality: ForecastDataQuality;
  projectedConsumedBeforeExpiry: number | null;
  potentiallyUnusedQuantity: number | null;
  unitCostMinor: number | null;
  estimatedWastageCostMinor: number | null;
  currency: string;
  costProvenance: "CONFIGURED_SIMULATION" | "QUOTE" | "INCOMPLETE";
  shelfLifePolicyMissing: boolean;
  potentialRecipients: PotentialRecipientFacility[];
  recommendedAction:
    | "REDISTRIBUTE_SURPLUS"
    | "PRIORITIZE_FEFO"
    | "QUARANTINE_OR_WRITE_OFF"
    | "HUMAN_REVIEW_POLICY"
    | "MONITOR";
  assumptions: string[];
  reasonCodes: string[];
}

export interface ExpiryHorizonSummary {
  withinDays: ExpiryWindowDays;
  batchCount: number;
  usableUnits: number;
  potentiallyUnusedUnits: number;
  estimatedWastageCostMinor: number;
  currency: string;
}

export interface ExpiryIntelligencePayload {
  asOf: string;
  currency: string;
  batches: ExpiryBatchItem[];
  horizonSummaries: ExpiryHorizonSummary[];
  hasMissingConsumptionFallback: boolean;
  dataSource: "api" | "simulated_fallback";
  endpointStatusNote?: string;
}

export interface UrgencyScoreFactor {
  key:
    | "stockoutUrgency"
    | "medicineCriticality"
    | "demandSurge"
    | "serviceDependency";
  label: string;
  rawValueDisplay: string;
  /** Normalized factor in [0, 1]. */
  normalizedValue: number;
  /** Configured weight in [0, 1]; weights sum to 1.0. */
  weight: number;
  /** Exact weighted contribution = normalizedValue * weight. */
  weightedContribution: number;
  dataStatus: "OBSERVED" | "CONFIGURED" | "SIMULATED_FALLBACK" | "MISSING";
  provenance: DataProvenance;
  explanation: string;
}

export interface EmergencyDonorPreview {
  donorFacilityId: string;
  donorFacilityCode: string;
  donorFacilityName: string;
  feasible: boolean;
  rejectionCodes: string[];
  transferableQuantity: number;
  straightLineDistanceKm: number | null;
  roadDistanceKm: number | null;
  etaMinutes: number | null;
  expectedArrivalAt: string | null;
  deadlineMarginMinutes: number | null;
  feasibility: "ON_TIME" | "LATE" | "UNKNOWN";
  estimatedCostMinor: number | null;
  currency: string;
  routeSource: RouteSource;
  batchAllocations: Array<{
    batchId: string;
    batchNumber: string;
    quantity: number;
    expiryDate: string;
  }>;
}

export type EmergencyResponseType =
  | "FAST_TRACK_REDISTRIBUTION"
  | "SPLIT_REDISTRIBUTION_AND_PROCURE"
  | "ESCALATE_EXTERNAL_PROCUREMENT"
  | "HUMAN_REVIEW_REQUIRED";

export interface EmergencyRecommendedResponse {
  actionType: EmergencyResponseType;
  headline: string;
  detail: string;
  primaryHref: string;
  primaryLabel: string;
  secondaryHref?: string;
  secondaryLabel?: string;
}

export interface EmergencyAlertItem {
  id: string;
  facilityId: string;
  facilityCode: string;
  facilityName: string;
  medicineId: string;
  canonicalCode: string;
  medicineDisplayName: string;
  strength: string;
  dosageForm: string;
  unitOfMeasure: string;
  storageRequirements: string[];
  usableAvailableQuantity: number;
  safetyStockQuantity: number;
  confirmedInboundQuantity: number;
  openProposedQuantity: number;
  recipientNeedAtArrival: number;
  averageDailyUsage: number | null;
  baselineDailyUsage: number | null;
  forecastMethod: "ROLLING_AVERAGE" | "EXPONENTIAL_SMOOTHING";
  dataQuality: ForecastDataQuality;
  stockoutEtaAt: string | null;
  daysOfSupply: number | null;
  hoursToStockout: number | null;
  safetyStockBreachAt: string | null;
  medicineCriticality: MedicineCriticality;
  criticalitySource: "CONFIGURED_POLICY" | "SIMULATED_FALLBACK";
  criticalityClassificationLabel: string;
  demandSurgeRatio: number | null;
  demandSurgeClassification:
    | "CRITICAL_SURGE"
    | "ELEVATED_SURGE"
    | "STABLE"
    | "INSUFFICIENT_HISTORY";
  serviceDependencyScore: number | null;
  serviceDisruptionRisk:
    | "HIGH_DISRUPTION_RISK"
    | "MODERATE_DISRUPTION_RISK"
    | "LOW_DISRUPTION_RISK"
    | "SIMULATED_UNKNOWN";
  serviceDisruptionLabel: string;
  deliverySafetyBufferMinutes: number;
  deliveryDeadlineAt: string | null;
  minutesUntilDeadline: number | null;
  urgencyTier: UrgencyTier;
  urgencyClassificationSource: "DETERMINISTIC_SIMULATED" | "SIMULATED_FALLBACK";
  urgencyScore: number;
  scoreFactors: UrgencyScoreFactor[];
  recommendedResponse: EmergencyRecommendedResponse;
  donorCandidates: EmergencyDonorPreview[];
  reasonCodes: string[];
  uncertaintyFlags: string[];
  assumptions: string[];
  clinicalDisclaimer: string;
}

export interface EmergencyIntelligencePayload {
  asOf: string;
  currency: string;
  alerts: EmergencyAlertItem[];
  routingHealth: "OSRM_LIVE" | "SIMULATED_FALLBACK";
  dataSource: "api" | "simulated_fallback";
  endpointStatusNote?: string;
}

export interface RedistributionProposalSubmissionResult {
  status: "created" | "endpoint_unavailable";
  transfer?: TransferDTO;
  message: string;
}
