import type {
  ExpiryBatchInput,
  ExpiryPolicyConfig,
  RedistributionAssessment,
  RedistributionContext,
  RiskExplanation,
} from "./types";

function round4(value: number): number {
  return Math.round(value * 10_000) / 10_000;
}

export function evaluateRedistributionSuitability(
  batch: ExpiryBatchInput,
  daysUntilExpiry: number,
  potentiallyUnusedQuantity: number,
  context: RedistributionContext,
  policy: ExpiryPolicyConfig,
): RedistributionAssessment {
  const blockers: RiskExplanation[] = [];
  const notes: RiskExplanation[] = [];

  const expectedDeliveryDays = Math.max(0, context.expectedDeliveryDays);
  const remainingShelfLifeAtArrivalDays = round4(
    daysUntilExpiry - expectedDeliveryDays,
  );

  let requiresHumanReview = false;

  if (
    context.minRemainingShelfLifeAtArrivalDays === null ||
    context.minRemainingShelfLifeAtArrivalDays === undefined
  ) {
    requiresHumanReview = true;
    notes.push({
      code: "SHELF_LIFE_POLICY_MISSING",
      severity: "WARNING",
      message:
        "Recipient minimum remaining shelf-life policy is not configured; human review required before redistribution.",
      metrics: { remainingShelfLifeAtArrivalDays },
    });
  } else if (
    remainingShelfLifeAtArrivalDays < context.minRemainingShelfLifeAtArrivalDays
  ) {
    blockers.push({
      code: "INSUFFICIENT_POST_DELIVERY_SHELF_LIFE",
      severity: "CRITICAL",
      message: `Remaining shelf life at arrival (${remainingShelfLifeAtArrivalDays}d) is below recipient minimum (${context.minRemainingShelfLifeAtArrivalDays}d).`,
      metrics: {
        expectedDeliveryDays,
        remainingShelfLifeAtArrivalDays,
        minRequiredDays: context.minRemainingShelfLifeAtArrivalDays,
      },
    });
  }

  const requiredStorage = batch.storageRequirements ?? [];
  if (requiredStorage.length > 0) {
    const transportStorage = context.transportSupportedStorage;
    const recipientStorage = context.recipientSupportedStorage;
    const missingTransport = transportStorage
      ? requiredStorage.filter((req) => !transportStorage.includes(req))
      : [];
    const missingRecipient = recipientStorage
      ? requiredStorage.filter((req) => !recipientStorage.includes(req))
      : [];

    if (missingTransport.length > 0 || missingRecipient.length > 0) {
      blockers.push({
        code: "STORAGE_REQUIREMENT_MISMATCH",
        severity: "CRITICAL",
        message: `Storage requirements not met (transport missing: [${missingTransport.join(", ")}], recipient missing: [${missingRecipient.join(", ")}]).`,
        metrics: {
          missingTransportCount: missingTransport.length,
          missingRecipientCount: missingRecipient.length,
        },
      });
    }
  }

  const activeRestrictions = (batch.handlingRestrictions ?? []).filter(
    (r) => r !== "NONE",
  );
  if (activeRestrictions.length > 0) {
    const transportHandling = context.transportHandlingCapabilities;
    const recipientHandling = context.recipientHandlingCapabilities;
    const missingTransport = transportHandling
      ? activeRestrictions.filter((r) => !transportHandling.includes(r))
      : [];
    const missingRecipient = recipientHandling
      ? activeRestrictions.filter((r) => !recipientHandling.includes(r))
      : [];

    if (missingTransport.length > 0 || missingRecipient.length > 0) {
      blockers.push({
        code: "HANDLING_RESTRICTION_MISMATCH",
        severity: "CRITICAL",
        message: `Handling restrictions not met (transport missing: [${missingTransport.join(", ")}], recipient missing: [${missingRecipient.join(", ")}]).`,
        metrics: {
          missingTransportCount: missingTransport.length,
          missingRecipientCount: missingRecipient.length,
        },
      });
    }
  }

  const unusedWholeUnits = Math.floor(Math.max(0, potentiallyUnusedQuantity));
  const recipientAdu = context.recipientDailyConsumptionRate;
  let recipientProjectedConsumableQuantity: number | null = null;
  let maxRedistributableQuantity = unusedWholeUnits;

  if (recipientAdu !== null && recipientAdu > 0) {
    const usableDays = Math.max(0, remainingShelfLifeAtArrivalDays);
    recipientProjectedConsumableQuantity = Math.floor(
      usableDays * recipientAdu,
    );
    maxRedistributableQuantity = Math.min(
      unusedWholeUnits,
      recipientProjectedConsumableQuantity,
    );

    if (
      unusedWholeUnits >= policy.minRedistributionQuantity &&
      maxRedistributableQuantity < policy.minRedistributionQuantity
    ) {
      blockers.push({
        code: "RECIPIENT_CANNOT_CONSUME_IN_TIME",
        severity: "WARNING",
        message: `Recipient can consume at most ${recipientProjectedConsumableQuantity} units before expiry, below minimum redistribution threshold (${policy.minRedistributionQuantity}).`,
        metrics: {
          recipientAdu,
          usableDays,
          recipientProjectedConsumableQuantity,
        },
      });
    }
  } else {
    notes.push({
      code: "RECIPIENT_DEMAND_UNKNOWN",
      severity: "WARNING",
      message:
        "Recipient daily consumption rate is unknown or zero; demand-based shelf-life cap skipped.",
    });
  }

  if (
    blockers.length > 0 ||
    maxRedistributableQuantity < policy.minRedistributionQuantity
  ) {
    return {
      status: "UNSUITABLE",
      requiresHumanReview: false,
      remainingShelfLifeAtArrivalDays,
      recipientProjectedConsumableQuantity,
      maxRedistributableQuantity: 0,
      recommendedRedistributionQuantity: 0,
      blockers,
      notes,
    };
  }

  if (requiresHumanReview) {
    return {
      status: "UNKNOWN",
      requiresHumanReview: true,
      remainingShelfLifeAtArrivalDays,
      recipientProjectedConsumableQuantity,
      maxRedistributableQuantity,
      recommendedRedistributionQuantity: 0,
      blockers,
      notes,
    };
  }

  notes.push({
    code: "SUITABLE_FOR_REDISTRIBUTION",
    severity: "INFO",
    message: `Batch can safely redistribute up to ${maxRedistributableQuantity} units with ${remainingShelfLifeAtArrivalDays}d shelf life remaining at arrival.`,
    metrics: {
      recommendedRedistributionQuantity: maxRedistributableQuantity,
      remainingShelfLifeAtArrivalDays,
    },
  });

  return {
    status: "SUITABLE",
    requiresHumanReview: false,
    remainingShelfLifeAtArrivalDays,
    recipientProjectedConsumableQuantity,
    maxRedistributableQuantity,
    recommendedRedistributionQuantity: maxRedistributableQuantity,
    blockers,
    notes,
  };
}
