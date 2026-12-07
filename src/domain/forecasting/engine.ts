/**
 * MediBridge — Phase 2F: Forecasting and Stockout Engine Orchestrator.
 * Pure, deterministic TypeScript module producing the approved `ForecastDTO`
 * alongside detailed intermediate and projection structures.
 */

import type { ForecastDTO } from "@/contracts/dto";
import { resolveAsOfTimestamp } from "./date-utils";
import {
  assessForecastDataQuality,
  calculateForecastDemand,
  DEFAULT_EXPECTED_HISTORY_DAYS,
  DEFAULT_FORECAST_METHOD,
  DEFAULT_HORIZON_DAYS,
  DEFAULT_LIMITED_HISTORY_DAYS,
  DEFAULT_SUFFICIENT_HISTORY_DAYS,
} from "./demand-forecast";
import {
  calculateDaysOfStockRemaining,
  calculateReorderPoint,
  DEFAULT_LEAD_TIME_DAYS,
  DEFAULT_SAFETY_STOCK_DAYS,
  detectPredictedStockout,
  detectSafetyStockBreach,
  projectDailyInventory,
} from "./inventory-projection";
import { assertFiniteNumber, assertNonNegative, roundTo } from "./math-utils";
import {
  calculateAverageDailyUsage,
  calculateExponentialSmoothing,
  calculateRollingAverage,
  DEFAULT_ROLLING_WINDOW_DAYS,
  DEFAULT_SMOOTHING_ALPHA,
  DEFAULT_SMOOTHING_INIT_WINDOW,
} from "./usage-metrics";
import type { ForecastEngineInput, ForecastEngineOutput } from "./types";

export function runForecastAndStockoutEngine(
  input: ForecastEngineInput,
): ForecastEngineOutput {
  const asOf = resolveAsOfTimestamp(
    input.asOf ?? input.inventoryPosition?.asOf,
    input.clock,
  );

  // Strictly use usableAvailableQuantity (never add inTransitInboundQuantity to on-hand)
  const rawUsable =
    input.inventoryPosition !== undefined
      ? input.inventoryPosition.usableAvailableQuantity
      : input.usableAvailableQuantity;

  if (rawUsable === undefined) {
    throw new Error(
      "Either `inventoryPosition` or `usableAvailableQuantity` must be provided.",
    );
  }
  assertFiniteNumber(rawUsable, "usableAvailableQuantity");
  const usableAvailableQuantity = roundTo(rawUsable, 2);

  const config = input.config ?? {};
  const method = config.method ?? DEFAULT_FORECAST_METHOD;
  const rollingWindowDays =
    config.rollingWindowDays ?? DEFAULT_ROLLING_WINDOW_DAYS;
  const smoothingAlpha = config.smoothingAlpha ?? DEFAULT_SMOOTHING_ALPHA;
  const smoothingInitWindow =
    config.smoothingInitWindow ?? DEFAULT_SMOOTHING_INIT_WINDOW;
  const horizonDays = config.horizonDays ?? DEFAULT_HORIZON_DAYS;
  const expectedHistoryDays =
    config.expectedHistoryDays ?? DEFAULT_EXPECTED_HISTORY_DAYS;
  const sufficientHistoryDays =
    config.sufficientHistoryDays ?? DEFAULT_SUFFICIENT_HISTORY_DAYS;
  const limitedHistoryDays =
    config.limitedHistoryDays ?? DEFAULT_LIMITED_HISTORY_DAYS;
  const leadTimeDays = config.leadTimeDays ?? DEFAULT_LEAD_TIME_DAYS;
  const safetyStockDays = config.safetyStockDays ?? DEFAULT_SAFETY_STOCK_DAYS;

  // 1. Average daily usage
  const averageDailyUsage = calculateAverageDailyUsage(
    input.consumptionHistory,
  );

  // 2. Rolling average
  const rollingAverage = calculateRollingAverage(
    input.consumptionHistory,
    rollingWindowDays,
  );

  // 3. Exponential smoothing baseline
  const exponentialSmoothing = calculateExponentialSmoothing(
    input.consumptionHistory,
    smoothingAlpha,
    smoothingInitWindow,
  );

  // 4. Forecast demand
  const forecastDemand = calculateForecastDemand(input.consumptionHistory, {
    asOf,
    method,
    horizonDays,
    rollingWindowDays,
    smoothingAlpha,
    smoothingInitWindow,
  });

  // Resolve safety stock threshold
  let safetyStockQuantity: number;
  let safetyStockSource: "CONFIGURED_QUANTITY" | "DERIVED_FROM_DAYS";
  if (config.safetyStockQuantity !== undefined) {
    assertNonNegative(config.safetyStockQuantity, "config.safetyStockQuantity");
    safetyStockQuantity = roundTo(config.safetyStockQuantity, 2);
    safetyStockSource = "CONFIGURED_QUANTITY";
  } else {
    assertNonNegative(safetyStockDays, "config.safetyStockDays");
    safetyStockQuantity = roundTo(
      forecastDemand.forecastDailyDemand * safetyStockDays,
      2,
    );
    safetyStockSource = "DERIVED_FROM_DAYS";
  }

  // 5. Days of stock remaining (on-hand only)
  const daysOfStockRemaining = calculateDaysOfStockRemaining(
    usableAvailableQuantity,
    forecastDemand.forecastDailyDemand,
  );

  // 6. Daily projected inventory
  const dailyProjection = projectDailyInventory({
    asOf,
    usableAvailableQuantity,
    dailyDemand: forecastDemand.dailyDemand,
    safetyStockQuantity,
    incomingSupplies: input.incomingSupplies,
  });

  // 7. Predicted stockout date
  const predictedStockout = detectPredictedStockout(dailyProjection);

  // 8. Safety-stock breach (clearly separated from stockout)
  const safetyStockBreach = detectSafetyStockBreach(
    dailyProjection,
    safetyStockQuantity,
    safetyStockSource,
    predictedStockout,
  );

  // 9. Reorder point
  const reorderPoint = calculateReorderPoint({
    asOf,
    usableAvailableQuantity,
    forecastDailyDemand: forecastDemand.forecastDailyDemand,
    safetyStockQuantity,
    leadTimeDays,
    incomingSupplies: input.incomingSupplies,
  });

  // 10. Forecast uncertainty / data-quality indicator
  const dataQualityIndicator = assessForecastDataQuality(
    input.consumptionHistory,
    {
      forecastDailyDemand: forecastDemand.forecastDailyDemand,
      method,
      rollingWindowDays,
      smoothingAlpha,
      expectedHistoryDays,
      sufficientHistoryDays,
      limitedHistoryDays,
    },
  );

  // Compose structured reasonCodes and assumptions for approved ForecastDTO
  const reasonCodes = [...dataQualityIndicator.reasonCodes];
  if (predictedStockout.isCurrentlyStockedOut) {
    reasonCodes.push("ALREADY_STOCKED_OUT");
  } else if (predictedStockout.willStockoutWithinHorizon) {
    reasonCodes.push("PROJECTED_STOCKOUT_WITHIN_HORIZON");
  }
  if (safetyStockBreach.willBreachWithinHorizon) {
    reasonCodes.push("SAFETY_STOCK_BREACH_PROJECTED");
  }
  if (dailyProjection.overdueUnreceivedReferenceIds.length > 0) {
    reasonCodes.push("OVERDUE_UNRECEIVED_INBOUND_EXCLUDED");
  }
  if (dailyProjection.excludedUnconfirmedReferenceIds.length > 0) {
    reasonCodes.push("UNCONFIRMED_INBOUND_EXCLUDED");
  }

  const assumptions = [
    ...dataQualityIndicator.assumptions,
    "Unreceived inbound supply is excluded from current on-hand stock and credited only on confirmed expected arrival dates.",
    "End-of-day stockout convention: stockout occurs on the first day closingStock <= 0; safety-stock breach occurs on the first day stock < safetyStockQuantity.",
  ];

  const forecast: ForecastDTO = {
    facilityId: input.facilityId,
    medicineId: input.medicineId,
    method: forecastDemand.method,
    averageDailyUsage: forecastDemand.forecastDailyDemand,
    projectedStockoutAt: predictedStockout.projectedStockoutAt,
    daysOfSupply: daysOfStockRemaining.daysOfSupply,
    safetyStockBreachAt: safetyStockBreach.safetyStockBreachAt,
    horizonDays: forecastDemand.horizonDays,
    dataQuality: dataQualityIndicator.dataQuality,
    assumptions,
    reasonCodes,
  };

  return {
    forecast,
    asOf,
    usableAvailableQuantity,
    averageDailyUsage,
    rollingAverage,
    exponentialSmoothing,
    forecastDemand,
    daysOfStockRemaining,
    dailyProjection,
    predictedStockout,
    safetyStockBreach,
    reorderPoint,
    dataQualityIndicator,
  };
}
