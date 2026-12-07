/**
 * MediBridge — Phase 2H: Emergency Prioritisation Engine
 * Module 1: Stockout urgency calculation & confirmed inbound replenishment analysis.
 *
 * Uses injected `asOf` clock (never `Date.now()`).
 * Counts only confirmed inbound supply per IMPLEMENTATION_CONTRACT.md §5:
 * - Transfers: RESERVED, DISPATCHED, IN_TRANSIT, PARTIALLY_RECEIVED
 * - Purchase orders: APPROVED, ORDERED
 * Draft/submitted POs and proposed/pending transfers are explicitly excluded.
 */

import {
  buildReasonCode,
  clampUnitScore,
  diffHours,
  parseClockTimestamp,
  roundMetric,
} from "./reason-codes";
import type {
  EmergencyPrioritisationConfig,
  EmergencyPrioritisationInput,
  ExpectedReplenishmentItem,
  ReplenishmentCoverageSummary,
  StockoutUrgencyBand,
  StockoutUrgencyResult,
  StructuredReasonCode,
} from "./types";

function isConfirmedReplenishment(
  item: ExpectedReplenishmentItem,
  config: EmergencyPrioritisationConfig,
): boolean {
  if (item.sourceType === "TRANSFER") {
    return config.confirmedTransferStatuses.includes(item.status);
  }
  return config.confirmedPurchaseOrderStatuses.includes(item.status);
}

function classifyStockoutBand(
  hours: number | null,
  config: EmergencyPrioritisationConfig,
): StockoutUrgencyBand {
  if (hours === null) {
    return "STABLE";
  }
  if (hours <= 0) {
    return "ALREADY_STOCKED_OUT";
  }
  const days = hours / 24;
  const { imminentDays, highDays, moderateDays, lowDays } =
    config.stockoutThresholds;

  if (days <= imminentDays) {
    return "IMMINENT";
  }
  if (days <= highDays) {
    return "HIGH";
  }
  if (days <= moderateDays) {
    return "MODERATE";
  }
  if (days <= lowDays) {
    return "LOW";
  }
  return "STABLE";
}

/**
 * Piecewise-linear urgency score in [0, 1]:
 * - <= 0h (ALREADY_STOCKED_OUT): 1.00
 * - (0, imminentDays]: 0.99 -> 0.85
 * - (imminentDays, highDays]: 0.84 -> 0.65
 * - (highDays, moderateDays]: 0.64 -> 0.40
 * - (moderateDays, lowDays]: 0.39 -> 0.15
 * - > lowDays or null (STABLE): 0.00
 */
function scoreStockoutHours(
  hours: number | null,
  config: EmergencyPrioritisationConfig,
): number {
  if (hours === null) {
    return 0;
  }
  if (hours <= 0) {
    return 1;
  }

  const days = hours / 24;
  const { imminentDays, highDays, moderateDays, lowDays } =
    config.stockoutThresholds;

  if (days <= imminentDays) {
    const ratio = days / imminentDays;
    return clampUnitScore(0.99 - ratio * (0.99 - 0.85));
  }
  if (days <= highDays) {
    const ratio = (days - imminentDays) / (highDays - imminentDays);
    return clampUnitScore(0.84 - ratio * (0.84 - 0.65));
  }
  if (days <= moderateDays) {
    const ratio = (days - highDays) / (moderateDays - highDays);
    return clampUnitScore(0.64 - ratio * (0.64 - 0.4));
  }
  if (days <= lowDays) {
    const ratio = (days - moderateDays) / (lowDays - moderateDays);
    return clampUnitScore(0.39 - ratio * (0.39 - 0.15));
  }
  return 0;
}

function estimateHourlyConsumption(
  input: EmergencyPrioritisationInput,
  rawStockoutHours: number | null,
): number {
  if (input.demandSurge.recentDailyUsage > 0) {
    return input.demandSurge.recentDailyUsage / 24;
  }
  if (
    input.projectedAvailableStock > 0 &&
    rawStockoutHours !== null &&
    rawStockoutHours > 0
  ) {
    return input.projectedAvailableStock / rawStockoutHours;
  }
  if (input.demandSurge.baselineDailyUsage > 0) {
    return input.demandSurge.baselineDailyUsage / 24;
  }
  return 0;
}

export function evaluateStockoutUrgency(
  input: EmergencyPrioritisationInput,
  config: EmergencyPrioritisationConfig,
): StockoutUrgencyResult {
  const reasons: StructuredReasonCode[] = [];
  const asOfDate = parseClockTimestamp(input.asOf, "asOf");

  const bufferMinutes =
    input.deliverySafetyBufferMinutes ??
    config.stockoutThresholds.defaultDeliverySafetyBufferMinutes;
  const bufferHours = bufferMinutes / 60;
  const coverageHorizonHours =
    config.stockoutThresholds.coverageHorizonDays * 24;

  const parsedStockoutAt =
    input.predictedStockoutAt !== null
      ? parseClockTimestamp(input.predictedStockoutAt, "predictedStockoutAt")
      : null;

  const rawStockoutHours: number | null =
    input.projectedAvailableStock <= 0
      ? 0
      : parsedStockoutAt !== null
        ? diffHours(parsedStockoutAt, asOfDate)
        : null;

  const rawBand = classifyStockoutBand(rawStockoutHours, config);

  const timelyCutoffHours =
    rawStockoutHours === null
      ? coverageHorizonHours
      : rawStockoutHours <= 0
        ? 0
        : Math.max(0, rawStockoutHours - bufferHours);

  let confirmedTimelyQuantity = 0;
  let confirmedLateQuantity = 0;
  let unconfirmedExcludedQuantity = 0;
  let earliestConfirmedArrivalHours: number | null = null;

  for (const shipment of input.expectedReplenishment) {
    if (shipment.remainingQuantity <= 0) {
      continue;
    }

    const isConfirmed = isConfirmedReplenishment(shipment, config);
    if (!isConfirmed) {
      unconfirmedExcludedQuantity += shipment.remainingQuantity;
      continue;
    }

    if (shipment.expectedArrivalAt === null) {
      // Confirmed shipment without ETA cannot be guaranteed timely before stockout
      confirmedLateQuantity += shipment.remainingQuantity;
      continue;
    }

    const arrivalDate = parseClockTimestamp(
      shipment.expectedArrivalAt,
      `expectedReplenishment[${shipment.referenceId}].expectedArrivalAt`,
    );
    const etaHours = diffHours(arrivalDate, asOfDate);

    if (
      earliestConfirmedArrivalHours === null ||
      etaHours < earliestConfirmedArrivalHours
    ) {
      earliestConfirmedArrivalHours = etaHours;
    }

    if (etaHours <= timelyCutoffHours) {
      confirmedTimelyQuantity += shipment.remainingQuantity;
    } else {
      confirmedLateQuantity += shipment.remainingQuantity;
    }
  }

  const hourlyConsumption = estimateHourlyConsumption(input, rawStockoutHours);

  let effectiveStockoutHours: number | null = rawStockoutHours;
  if (
    confirmedTimelyQuantity > 0 &&
    rawStockoutHours !== null &&
    rawStockoutHours > 0
  ) {
    if (hourlyConsumption > 0) {
      effectiveStockoutHours = roundMetric(
        rawStockoutHours + confirmedTimelyQuantity / hourlyConsumption,
        4,
      );
    } else {
      effectiveStockoutHours = null;
    }
  }

  const parsedDeadlineAt =
    input.requiredDeliveryDeadlineAt !== null
      ? parseClockTimestamp(
          input.requiredDeliveryDeadlineAt,
          "requiredDeliveryDeadlineAt",
        )
      : null;

  const deliveryDeadlineHours =
    parsedDeadlineAt !== null ? diffHours(parsedDeadlineAt, asOfDate) : null;

  const coversHorizonDeficit =
    rawStockoutHours !== null &&
    rawStockoutHours > 0 &&
    confirmedTimelyQuantity > 0 &&
    (effectiveStockoutHours === null ||
      effectiveStockoutHours >= coverageHorizonHours) &&
    (deliveryDeadlineHours === null ||
      effectiveStockoutHours === null ||
      effectiveStockoutHours >= deliveryDeadlineHours);

  const effectiveBand = classifyStockoutBand(effectiveStockoutHours, config);
  const effectiveDaysOfSupply =
    effectiveStockoutHours !== null
      ? roundMetric(effectiveStockoutHours / 24, 3)
      : null;

  const deliveryDeadlineMarginMinutes =
    effectiveStockoutHours !== null && deliveryDeadlineHours !== null
      ? roundMetric((effectiveStockoutHours - deliveryDeadlineHours) * 60, 2)
      : null;

  const isDeliveryDeadlineBreached =
    deliveryDeadlineHours !== null &&
    effectiveBand !== "STABLE" &&
    (deliveryDeadlineHours <= 0 ||
      (effectiveStockoutHours !== null &&
        effectiveStockoutHours < deliveryDeadlineHours));

  let score = scoreStockoutHours(effectiveStockoutHours, config);
  if (
    effectiveBand !== "STABLE" &&
    deliveryDeadlineMarginMinutes !== null &&
    deliveryDeadlineMarginMinutes <=
      config.stockoutThresholds.tightDeadlineMarginMinutes
  ) {
    score = clampUnitScore(score + 0.05);
  }

  // Primary urgency reason code
  switch (effectiveBand) {
    case "ALREADY_STOCKED_OUT":
      reasons.push(
        buildReasonCode(
          "ALREADY_STOCKED_OUT",
          "URGENCY",
          "CRITICAL",
          `Projected usable stock is depleted (${input.projectedAvailableStock} units remaining as of ${asOfDate.toISOString()}).`,
          {
            projectedAvailableStock: input.projectedAvailableStock,
            effectiveStockoutHours,
          },
        ),
      );
      break;
    case "IMMINENT":
      reasons.push(
        buildReasonCode(
          "STOCKOUT_IMMINENT",
          "URGENCY",
          "CRITICAL",
          `Effective stockout predicted in ${roundMetric(effectiveStockoutHours ?? 0, 2)}h (${effectiveDaysOfSupply}d), within the ${config.stockoutThresholds.imminentDays}d imminent threshold.`,
          {
            effectiveStockoutHours,
            effectiveDaysOfSupply,
            imminentDays: config.stockoutThresholds.imminentDays,
          },
        ),
      );
      break;
    case "HIGH":
      reasons.push(
        buildReasonCode(
          "STOCKOUT_HIGH",
          "URGENCY",
          "HIGH",
          `Effective stockout predicted in ${roundMetric(effectiveStockoutHours ?? 0, 2)}h (${effectiveDaysOfSupply}d), within the ${config.stockoutThresholds.highDays}d high-urgency window.`,
          {
            effectiveStockoutHours,
            effectiveDaysOfSupply,
            highDays: config.stockoutThresholds.highDays,
          },
        ),
      );
      break;
    case "MODERATE":
      reasons.push(
        buildReasonCode(
          "STOCKOUT_MODERATE",
          "URGENCY",
          "MEDIUM",
          `Effective stockout predicted in ${roundMetric(effectiveStockoutHours ?? 0, 2)}h (${effectiveDaysOfSupply}d), within the ${config.stockoutThresholds.moderateDays}d moderate window.`,
          {
            effectiveStockoutHours,
            effectiveDaysOfSupply,
            moderateDays: config.stockoutThresholds.moderateDays,
          },
        ),
      );
      break;
    case "LOW":
      reasons.push(
        buildReasonCode(
          "STOCKOUT_LOW",
          "URGENCY",
          "LOW",
          `Effective stockout predicted in ${roundMetric(effectiveStockoutHours ?? 0, 2)}h (${effectiveDaysOfSupply}d), within the ${config.stockoutThresholds.lowDays}d routine planning window.`,
          {
            effectiveStockoutHours,
            effectiveDaysOfSupply,
            lowDays: config.stockoutThresholds.lowDays,
          },
        ),
      );
      break;
    case "STABLE":
      reasons.push(
        buildReasonCode(
          "STOCKOUT_STABLE",
          "URGENCY",
          "INFO",
          effectiveStockoutHours === null
            ? "No stockout predicted within the planning horizon."
            : `Effective stockout (${effectiveDaysOfSupply}d) exceeds the ${config.stockoutThresholds.lowDays}d shortage window.`,
          {
            effectiveStockoutHours,
            effectiveDaysOfSupply,
            lowDays: config.stockoutThresholds.lowDays,
          },
        ),
      );
      break;
  }

  // Replenishment reason codes
  if (coversHorizonDeficit) {
    reasons.push(
      buildReasonCode(
        "STOCKOUT_MITIGATED_BY_CONFIRMED_SUPPLY",
        "REPLENISHMENT",
        "INFO",
        `Confirmed inbound supply of ${confirmedTimelyQuantity} units arrives in time to extend cover to ${effectiveDaysOfSupply ?? "horizon+"}d.`,
        {
          confirmedTimelyQuantity,
          rawStockoutHours,
          effectiveStockoutHours,
          earliestConfirmedArrivalHours,
        },
      ),
    );
  } else if (
    confirmedTimelyQuantity > 0 &&
    rawStockoutHours !== null &&
    rawStockoutHours > 0
  ) {
    reasons.push(
      buildReasonCode(
        "STOCKOUT_PARTIALLY_EXTENDED_BY_CONFIRMED_SUPPLY",
        "REPLENISHMENT",
        "MEDIUM",
        `Confirmed inbound supply of ${confirmedTimelyQuantity} units extends runway from ${roundMetric(rawStockoutHours, 2)}h to ${roundMetric(effectiveStockoutHours ?? 0, 2)}h but does not cover the ${config.stockoutThresholds.coverageHorizonDays}d horizon.`,
        {
          confirmedTimelyQuantity,
          rawStockoutHours,
          effectiveStockoutHours,
          coverageHorizonDays: config.stockoutThresholds.coverageHorizonDays,
        },
      ),
    );
  }

  if (confirmedLateQuantity > 0 && rawStockoutHours !== null) {
    reasons.push(
      buildReasonCode(
        "REPLENISHMENT_ARRIVES_AFTER_STOCKOUT",
        "REPLENISHMENT",
        "HIGH",
        `Confirmed inbound supply of ${confirmedLateQuantity} units arrives after the safe stockout cutoff (${roundMetric(timelyCutoffHours, 2)}h) or lacks an ETA and cannot prevent stockout.`,
        {
          confirmedLateQuantity,
          rawStockoutHours,
          timelyCutoffHours: roundMetric(timelyCutoffHours, 2),
          earliestConfirmedArrivalHours,
        },
      ),
    );
  }

  if (unconfirmedExcludedQuantity > 0 && rawStockoutHours !== null) {
    reasons.push(
      buildReasonCode(
        "REPLENISHMENT_UNCONFIRMED_EXCLUDED",
        "REPLENISHMENT",
        "MEDIUM",
        `Unconfirmed inbound supply of ${unconfirmedExcludedQuantity} units (draft/submitted PO or proposed/pending transfer) was excluded from shortage mitigation.`,
        {
          unconfirmedExcludedQuantity,
          rawStockoutHours,
        },
      ),
    );
  }

  const replenishmentCoverage: ReplenishmentCoverageSummary = {
    confirmedTimelyQuantity,
    confirmedLateQuantity,
    unconfirmedExcludedQuantity,
    coversHorizonDeficit,
    earliestConfirmedArrivalHours,
    effectiveStockoutHours,
  };

  return {
    rawStockoutHours,
    effectiveStockoutHours,
    effectiveDaysOfSupply,
    rawBand,
    effectiveBand,
    score,
    deliveryDeadlineHours,
    deliveryDeadlineMarginMinutes,
    isDeliveryDeadlineBreached,
    replenishmentCoverage,
    reasons,
  };
}
