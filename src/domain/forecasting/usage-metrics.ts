/**
 * Demand baseline calculations (ALGORITHMS.md §2):
 * 1. Average daily usage (over valid observations; missing days never silently zero-filled)
 * 2. Rolling average (last n valid days)
 * 3. Exponential smoothing baseline (alpha in [0, 1], initialized with mean of initial valid observations)
 */

import { diffDaysIsoDate, parseIsoDateUtc } from "./date-utils";
import {
  assertNonNegative,
  assertPositiveInteger,
  calculateMean,
  roundTo,
} from "./math-utils";
import type {
  AverageDailyUsageResult,
  DailyConsumptionObservation,
  ExponentialSmoothingPoint,
  ExponentialSmoothingResult,
  ISODate,
  NormalizedConsumptionSeries,
  RollingAverageResult,
} from "./types";

export const DEFAULT_ROLLING_WINDOW_DAYS = 7;
export const DEFAULT_SMOOTHING_ALPHA = 0.3;
export const DEFAULT_SMOOTHING_INIT_WINDOW = 3;

/**
 * Normalizes daily consumption observations:
 * - Validates ISO dates and non-negative numeric quantities.
 * - Preserves missing observations (`null` or omitted dates) as missing rather than silently zero.
 * - Aggregates multiple valid entries on the same calendar date deterministically.
 */
export function normalizeConsumptionHistory(
  history: readonly DailyConsumptionObservation[],
): NormalizedConsumptionSeries {
  if (history.length === 0) {
    return {
      validObservations: [],
      explicitMissingDates: [],
      inferredMissingDaysCount: 0,
      totalMissingDaysCount: 0,
      zeroConsumptionDaysCount: 0,
      validDaysCount: 0,
      calendarSpanDays: 0,
    };
  }

  const validByDate = new Map<ISODate, number>();
  const explicitMissingSet = new Set<ISODate>();
  const allDates: ISODate[] = [];

  for (let i = 0; i < history.length; i += 1) {
    const obs = history[i];
    parseIsoDateUtc(obs.date);
    allDates.push(obs.date);

    if (obs.quantityConsumed === null) {
      if (!validByDate.has(obs.date)) {
        explicitMissingSet.add(obs.date);
      }
      continue;
    }

    assertNonNegative(
      obs.quantityConsumed,
      `consumptionHistory[${i}].quantityConsumed`,
    );
    explicitMissingSet.delete(obs.date);

    const prev = validByDate.get(obs.date);
    validByDate.set(
      obs.date,
      prev === undefined
        ? roundTo(obs.quantityConsumed, 4)
        : roundTo(prev + obs.quantityConsumed, 4),
    );
  }

  const sortedAllDates = [...new Set(allDates)].sort(
    (a, b) => parseIsoDateUtc(a) - parseIsoDateUtc(b),
  );
  const calendarSpanDays =
    sortedAllDates.length === 0
      ? 0
      : diffDaysIsoDate(
          sortedAllDates[0],
          sortedAllDates[sortedAllDates.length - 1],
        ) + 1;

  const validObservations = Array.from(validByDate.entries())
    .sort((a, b) => parseIsoDateUtc(a[0]) - parseIsoDateUtc(b[0]))
    .map(([date, quantityConsumed]) => ({ date, quantityConsumed }));

  const explicitMissingDates = Array.from(explicitMissingSet).sort(
    (a, b) => parseIsoDateUtc(a) - parseIsoDateUtc(b),
  );

  const validDaysCount = validObservations.length;
  const totalMissingDaysCount = Math.max(0, calendarSpanDays - validDaysCount);
  const inferredMissingDaysCount = Math.max(
    0,
    totalMissingDaysCount - explicitMissingDates.length,
  );

  let zeroConsumptionDaysCount = 0;
  for (let i = 0; i < validObservations.length; i += 1) {
    if (validObservations[i].quantityConsumed === 0) {
      zeroConsumptionDaysCount += 1;
    }
  }

  return {
    validObservations,
    explicitMissingDates,
    inferredMissingDaysCount,
    totalMissingDaysCount,
    zeroConsumptionDaysCount,
    validDaysCount,
    calendarSpanDays,
  };
}

/**
 * 1. Average Daily Usage
 * ADU = sum(x[t]) / count(valid observations). Missing days are excluded, never coerced to zero.
 */
export function calculateAverageDailyUsage(
  history: readonly DailyConsumptionObservation[],
): AverageDailyUsageResult {
  const normalized = normalizeConsumptionHistory(history);
  const values = normalized.validObservations.map((o) => o.quantityConsumed);

  let totalConsumed = 0;
  for (let i = 0; i < values.length; i += 1) {
    totalConsumed += values[i];
  }

  return {
    averageDailyUsage:
      values.length === 0 ? 0 : roundTo(calculateMean(values), 4),
    totalConsumed: roundTo(totalConsumed, 4),
    validDaysCount: normalized.validDaysCount,
    missingDaysCount: normalized.totalMissingDaysCount,
    zeroConsumptionDaysCount: normalized.zeroConsumptionDaysCount,
    provenance: "ESTIMATED",
  };
}

/**
 * 2. Rolling Average
 * Simple moving average over the most recent `windowDays` valid observations.
 */
export function calculateRollingAverage(
  history: readonly DailyConsumptionObservation[],
  windowDays: number = DEFAULT_ROLLING_WINDOW_DAYS,
): RollingAverageResult {
  assertPositiveInteger(windowDays, "windowDays");
  const normalized = normalizeConsumptionHistory(history);
  const values = normalized.validObservations.map((o) => o.quantityConsumed);

  if (values.length === 0) {
    return {
      rollingAverage: 0,
      requestedWindowDays: windowDays,
      effectiveWindowDays: 0,
      windowTotalConsumed: 0,
      provenance: "ESTIMATED",
    };
  }

  const slice = values.slice(Math.max(0, values.length - windowDays));
  let windowTotal = 0;
  for (let i = 0; i < slice.length; i += 1) {
    windowTotal += slice[i];
  }

  return {
    rollingAverage: roundTo(calculateMean(slice), 4),
    requestedWindowDays: windowDays,
    effectiveWindowDays: slice.length,
    windowTotalConsumed: roundTo(windowTotal, 4),
    provenance: "ESTIMATED",
  };
}

/**
 * 3. Exponential Smoothing Baseline (ALGORITHMS.md §2)
 * forecast[t+1] = alpha * actual[t] + (1 - alpha) * forecast[t]
 * `alpha` is configured in [0, 1] (default 0.3).
 * First forecast is initialized with the mean of the initial valid observations.
 */
export function calculateExponentialSmoothing(
  history: readonly DailyConsumptionObservation[],
  alpha: number = DEFAULT_SMOOTHING_ALPHA,
  initWindow: number = DEFAULT_SMOOTHING_INIT_WINDOW,
): ExponentialSmoothingResult {
  if (
    typeof alpha !== "number" ||
    !Number.isFinite(alpha) ||
    alpha < 0 ||
    alpha > 1
  ) {
    throw new Error(`smoothingAlpha must be in [0, 1], received ${alpha}.`);
  }
  assertPositiveInteger(initWindow, "smoothingInitWindow");

  const normalized = normalizeConsumptionHistory(history);
  const obs = normalized.validObservations;

  if (obs.length === 0) {
    return {
      smoothedDailyDemand: 0,
      alpha,
      initialForecast: 0,
      sampleSize: 0,
      series: [],
      provenance: "ESTIMATED",
    };
  }

  const initCount = Math.min(initWindow, obs.length);
  const initialForecast = calculateMean(
    obs.slice(0, initCount).map((o) => o.quantityConsumed),
  );

  let currentForecast = initialForecast;
  const series: ExponentialSmoothingPoint[] = [];

  for (let i = 0; i < obs.length; i += 1) {
    const actual = obs[i].quantityConsumed;
    series.push({
      date: obs[i].date,
      actual: roundTo(actual, 4),
      forecast: roundTo(currentForecast, 4),
    });
    currentForecast = alpha * actual + (1 - alpha) * currentForecast;
  }

  return {
    smoothedDailyDemand: roundTo(currentForecast, 4),
    alpha,
    initialForecast: roundTo(initialForecast, 4),
    sampleSize: obs.length,
    series,
    provenance: "ESTIMATED",
  };
}
