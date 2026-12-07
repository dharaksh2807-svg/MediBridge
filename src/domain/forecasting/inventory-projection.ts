/**
 * Inventory projection, stockout prediction, safety-stock breach detection, and reorder point
 * (ALGORITHMS.md §3-§4 & IMPLEMENTATION_CONTRACT.md §5):
 * 5. Days of stock remaining (strictly usable on-hand; never counts unreceived inbound)
 * 6. Daily projected inventory (credits confirmed inbound on expected arrival date)
 * 7. Predicted stockout date (first end-of-day where closingStock <= 0)
 * 8. Safety-stock breach (first day where stock < safetyStock; strictly separated from stockout)
 * 9. Reorder point (forecastDemandDuringLeadTime + safetyStock)
 */

import type { ISODateTime } from "@/contracts/dto";
import {
  addDaysIsoDate,
  diffDaysIsoDate,
  extractIsoDateFromTimestamp,
} from "./date-utils";
import {
  assertFiniteNumber,
  assertNonNegative,
  assertPositiveInteger,
  roundTo,
} from "./math-utils";
import type {
  DailyForecastDemandPoint,
  DailyInventoryProjectionResult,
  DailyProjectedInventoryPoint,
  DaysOfStockRemainingResult,
  IncomingSupplyReceipt,
  ISODate,
  PredictedStockoutResult,
  ReorderPointResult,
  SafetyStockBreachResult,
} from "./types";

export const DEFAULT_LEAD_TIME_DAYS = 5;
export const DEFAULT_SAFETY_STOCK_DAYS = 5;

/**
 * 5. Days of Stock Remaining
 * daysOfSupply = usableAvailable / ADU.
 * If ADU <= 0, returns null (unknown/not predicted), never Infinity.
 * Strictly excludes unreceived inbound supply.
 */
export function calculateDaysOfStockRemaining(
  usableAvailableQuantity: number,
  forecastDailyDemand: number,
): DaysOfStockRemainingResult {
  assertFiniteNumber(usableAvailableQuantity, "usableAvailableQuantity");
  assertNonNegative(forecastDailyDemand, "forecastDailyDemand");

  const safeUsable = roundTo(usableAvailableQuantity, 2);

  if (safeUsable <= 0) {
    return {
      usableAvailableQuantityUsed: safeUsable,
      forecastDailyDemandUsed: roundTo(forecastDailyDemand, 4),
      daysOfSupply: 0,
      status: "DEPLETED",
      provenance: "ESTIMATED",
    };
  }

  if (forecastDailyDemand <= 0) {
    return {
      usableAvailableQuantityUsed: safeUsable,
      forecastDailyDemandUsed: 0,
      daysOfSupply: null,
      status: "UNKNOWN_ZERO_DEMAND",
      provenance: "ESTIMATED",
    };
  }

  return {
    usableAvailableQuantityUsed: safeUsable,
    forecastDailyDemandUsed: roundTo(forecastDailyDemand, 4),
    daysOfSupply: roundTo(safeUsable / forecastDailyDemand, 2),
    status: "FINITE_COVER",
    provenance: "ESTIMATED",
  };
}

export type DailyProjectionOptions = {
  asOf: ISODateTime;
  usableAvailableQuantity: number;
  dailyDemand: readonly DailyForecastDemandPoint[];
  safetyStockQuantity: number;
  incomingSupplies?: readonly IncomingSupplyReceipt[];
};

/**
 * 6. Daily Projected Inventory
 * projectedStock[d] = previousProjectedStock + confirmedReceiptsArrivingOnDay[d] - forecastDemand[d].
 *
 * End-of-day convention (matches tests/fixtures/EXPECTED_OUTPUTS.md):
 * - Day 0 (`asOf`) holds `usableAvailableQuantity` (never adding unreceived inbound).
 * - Day `d` (`asOf + d days`) credits confirmed receipts whose UTC date equals Day `d`.
 * - Closing stock may go negative to represent cumulative projected deficit.
 * - Overdue unreceived confirmed receipts (`arrivalDate <= asOfDate`) are flagged, never added to on-hand.
 * - Unconfirmed receipts (`isConfirmed === false`) are excluded and listed.
 */
export function projectDailyInventory(
  options: DailyProjectionOptions,
): DailyInventoryProjectionResult {
  const asOfDate = extractIsoDateFromTimestamp(options.asOf);
  assertFiniteNumber(
    options.usableAvailableQuantity,
    "usableAvailableQuantity",
  );
  assertNonNegative(options.safetyStockQuantity, "safetyStockQuantity");

  const incomingSupplies = options.incomingSupplies ?? [];
  const confirmedByDate = new Map<
    ISODate,
    { totalQty: number; referenceIds: string[] }
  >();
  const overdueUnreceivedReferenceIds: string[] = [];
  const excludedUnconfirmedReferenceIds: string[] = [];

  for (let i = 0; i < incomingSupplies.length; i += 1) {
    const receipt = incomingSupplies[i];
    assertNonNegative(receipt.quantity, `incomingSupplies[${i}].quantity`);
    const arrivalDate = extractIsoDateFromTimestamp(receipt.expectedArrivalAt);

    if (!receipt.isConfirmed) {
      excludedUnconfirmedReferenceIds.push(receipt.referenceId);
      continue;
    }

    const dayDelta = diffDaysIsoDate(asOfDate, arrivalDate);
    if (dayDelta <= 0) {
      // Confirmed but not yet received on or before asOf: never count as on-hand stock.
      overdueUnreceivedReferenceIds.push(receipt.referenceId);
      continue;
    }

    const bucket = confirmedByDate.get(arrivalDate);
    if (bucket) {
      bucket.totalQty = roundTo(bucket.totalQty + receipt.quantity, 2);
      bucket.referenceIds.push(receipt.referenceId);
    } else {
      confirmedByDate.set(arrivalDate, {
        totalQty: roundTo(receipt.quantity, 2),
        referenceIds: [receipt.referenceId],
      });
    }
  }

  const dailyProjections: DailyProjectedInventoryPoint[] = [];
  let runningStock = roundTo(options.usableAvailableQuantity, 2);

  for (let i = 0; i < options.dailyDemand.length; i += 1) {
    const demandPoint = options.dailyDemand[i];
    const openingStock = runningStock;
    const arrival = confirmedByDate.get(demandPoint.date);
    const confirmedIncomingQuantity = arrival ? arrival.totalQty : 0;
    const confirmedIncomingReferenceIds = arrival
      ? [...arrival.referenceIds]
      : [];

    const closingStock = roundTo(
      openingStock + confirmedIncomingQuantity - demandPoint.expectedDemand,
      2,
    );
    const projectedDeficit =
      closingStock < 0 ? roundTo(Math.abs(closingStock), 2) : 0;
    const isSafetyStockBreached =
      options.safetyStockQuantity > 0
        ? closingStock < options.safetyStockQuantity
        : closingStock < 0;
    const isStockout = closingStock <= 0;

    dailyProjections.push({
      dayOffset: demandPoint.dayOffset,
      date: demandPoint.date,
      timestamp: demandPoint.timestamp,
      openingStock,
      confirmedIncomingQuantity,
      confirmedIncomingReferenceIds,
      forecastDemand: roundTo(demandPoint.expectedDemand, 4),
      closingStock,
      projectedDeficit,
      isSafetyStockBreached,
      isStockout,
    });

    runningStock = closingStock;
  }

  return {
    asOf: options.asOf,
    openingUsableStock: roundTo(options.usableAvailableQuantity, 2),
    horizonDays: options.dailyDemand.length,
    dailyProjections,
    overdueUnreceivedReferenceIds,
    excludedUnconfirmedReferenceIds,
    provenance: "ESTIMATED",
  };
}

/**
 * 7. Predicted Stockout Date
 * First day where projected end-of-day usable stock <= 0 (or `asOf` if already <= 0).
 */
export function detectPredictedStockout(
  projection: DailyInventoryProjectionResult,
): PredictedStockoutResult {
  const isCurrentlyStockedOut = projection.openingUsableStock <= 0;

  let minimumProjectedStock = projection.openingUsableStock;
  let minimumProjectedStockAt: ISODateTime | null = projection.asOf;
  let firstStockout: DailyProjectedInventoryPoint | null = null;

  for (let i = 0; i < projection.dailyProjections.length; i += 1) {
    const point = projection.dailyProjections[i];
    if (point.closingStock < minimumProjectedStock) {
      minimumProjectedStock = point.closingStock;
      minimumProjectedStockAt = point.timestamp;
    }
    if (firstStockout === null && point.isStockout) {
      firstStockout = point;
    }
  }

  const maximumProjectedDeficit =
    minimumProjectedStock < 0 ? roundTo(Math.abs(minimumProjectedStock), 2) : 0;

  if (isCurrentlyStockedOut) {
    return {
      isCurrentlyStockedOut: true,
      willStockoutWithinHorizon: true,
      projectedStockoutAt: projection.asOf,
      daysUntilStockout: 0,
      projectedDeficitAtStockout:
        projection.openingUsableStock < 0
          ? roundTo(Math.abs(projection.openingUsableStock), 2)
          : 0,
      minimumProjectedStock: roundTo(minimumProjectedStock, 2),
      minimumProjectedStockAt,
      maximumProjectedDeficit,
      provenance: "ESTIMATED",
    };
  }

  if (firstStockout === null) {
    return {
      isCurrentlyStockedOut: false,
      willStockoutWithinHorizon: false,
      projectedStockoutAt: null,
      daysUntilStockout: null,
      projectedDeficitAtStockout: 0,
      minimumProjectedStock: roundTo(minimumProjectedStock, 2),
      minimumProjectedStockAt,
      maximumProjectedDeficit,
      provenance: "ESTIMATED",
    };
  }

  return {
    isCurrentlyStockedOut: false,
    willStockoutWithinHorizon: true,
    projectedStockoutAt: firstStockout.timestamp,
    daysUntilStockout: firstStockout.dayOffset,
    projectedDeficitAtStockout: firstStockout.projectedDeficit,
    minimumProjectedStock: roundTo(minimumProjectedStock, 2),
    minimumProjectedStockAt,
    maximumProjectedDeficit,
    provenance: "ESTIMATED",
  };
}

/**
 * 8. Safety-Stock Breach
 * First day where projected usable stock falls strictly below configured safety stock.
 * Explicitly separated from predicted stockout.
 */
export function detectSafetyStockBreach(
  projection: DailyInventoryProjectionResult,
  safetyStockQuantity: number,
  safetyStockSource: "CONFIGURED_QUANTITY" | "DERIVED_FROM_DAYS",
  predictedStockout: PredictedStockoutResult,
): SafetyStockBreachResult {
  assertNonNegative(safetyStockQuantity, "safetyStockQuantity");
  const roundedSafety = roundTo(safetyStockQuantity, 2);

  const isCurrentlyBelowSafetyStock =
    roundedSafety > 0
      ? projection.openingUsableStock < roundedSafety
      : projection.openingUsableStock < 0;

  if (isCurrentlyBelowSafetyStock) {
    return {
      safetyStockQuantity: roundedSafety,
      safetyStockSource,
      isCurrentlyBelowSafetyStock: true,
      willBreachWithinHorizon: true,
      safetyStockBreachAt: projection.asOf,
      daysUntilSafetyStockBreach: 0,
      stockAtBreach: projection.openingUsableStock,
      bufferDaysBeforeStockout:
        predictedStockout.daysUntilStockout !== null
          ? Math.max(0, predictedStockout.daysUntilStockout)
          : null,
      provenance: "ESTIMATED",
    };
  }

  const firstBreach =
    projection.dailyProjections.find((p) => p.isSafetyStockBreached) ?? null;

  if (firstBreach === null) {
    return {
      safetyStockQuantity: roundedSafety,
      safetyStockSource,
      isCurrentlyBelowSafetyStock: false,
      willBreachWithinHorizon: false,
      safetyStockBreachAt: null,
      daysUntilSafetyStockBreach: null,
      stockAtBreach: null,
      bufferDaysBeforeStockout: null,
      provenance: "ESTIMATED",
    };
  }

  return {
    safetyStockQuantity: roundedSafety,
    safetyStockSource,
    isCurrentlyBelowSafetyStock: false,
    willBreachWithinHorizon: true,
    safetyStockBreachAt: firstBreach.timestamp,
    daysUntilSafetyStockBreach: firstBreach.dayOffset,
    stockAtBreach: firstBreach.closingStock,
    bufferDaysBeforeStockout:
      predictedStockout.daysUntilStockout !== null
        ? Math.max(0, predictedStockout.daysUntilStockout - firstBreach.dayOffset)
        : null,
    provenance: "ESTIMATED",
  };
}

export type ReorderPointOptions = {
  asOf: ISODateTime;
  usableAvailableQuantity: number;
  forecastDailyDemand: number;
  safetyStockQuantity: number;
  leadTimeDays?: number;
  incomingSupplies?: readonly IncomingSupplyReceipt[];
};

/**
 * 9. Reorder Point (ALGORITHMS.md §4)
 * ROP = forecastDemandDuringLeadTime + safetyStock.
 * Reports usable on-hand stock separately from confirmed inbound arriving within lead time.
 */
export function calculateReorderPoint(
  options: ReorderPointOptions,
): ReorderPointResult {
  const asOfDate = extractIsoDateFromTimestamp(options.asOf);
  assertFiniteNumber(
    options.usableAvailableQuantity,
    "usableAvailableQuantity",
  );
  assertNonNegative(options.forecastDailyDemand, "forecastDailyDemand");
  assertNonNegative(options.safetyStockQuantity, "safetyStockQuantity");

  const leadTimeDays = options.leadTimeDays ?? DEFAULT_LEAD_TIME_DAYS;
  assertPositiveInteger(leadTimeDays, "leadTimeDays");

  const forecastDemandDuringLeadTime = roundTo(
    options.forecastDailyDemand * leadTimeDays,
    2,
  );
  const reorderPointQuantity = roundTo(
    forecastDemandDuringLeadTime + options.safetyStockQuantity,
    2,
  );

  const leadTimeCutoffDate = addDaysIsoDate(asOfDate, leadTimeDays);
  const incomingSupplies = options.incomingSupplies ?? [];

  let confirmedInboundWithinLeadTime = 0;
  for (let i = 0; i < incomingSupplies.length; i += 1) {
    const r = incomingSupplies[i];
    if (!r.isConfirmed) continue;
    const arrivalDate = extractIsoDateFromTimestamp(r.expectedArrivalAt);
    const daysFromAsOf = diffDaysIsoDate(asOfDate, arrivalDate);
    const daysUntilCutoff = diffDaysIsoDate(arrivalDate, leadTimeCutoffDate);
    if (daysFromAsOf > 0 && daysUntilCutoff >= 0) {
      confirmedInboundWithinLeadTime += r.quantity;
    }
  }

  confirmedInboundWithinLeadTime = roundTo(confirmedInboundWithinLeadTime, 2);
  const safeUsable = roundTo(options.usableAvailableQuantity, 2);
  const effectiveInventoryPosition = roundTo(
    safeUsable + confirmedInboundWithinLeadTime,
    2,
  );

  const shouldReorderOnHandOnly = safeUsable <= reorderPointQuantity;
  const shouldReorderWithConfirmedInbound =
    effectiveInventoryPosition <= reorderPointQuantity;
  const netReorderGap = shouldReorderWithConfirmedInbound
    ? roundTo(Math.max(0, reorderPointQuantity - effectiveInventoryPosition), 2)
    : 0;

  return {
    reorderPointQuantity,
    leadTimeDays,
    forecastDemandDuringLeadTime,
    safetyStockQuantity: roundTo(options.safetyStockQuantity, 2),
    usableAvailableQuantity: safeUsable,
    confirmedInboundWithinLeadTime,
    effectiveInventoryPosition,
    shouldReorderOnHandOnly,
    shouldReorderWithConfirmedInbound,
    netReorderGap,
    provenance: "ESTIMATED",
  };
}
