/**
 * MediBridge — Phase 3B: Transportation Time Intelligence
 * Pure calculators for:
 * 1. Dispatch preparation time
 * 2. Loading and handling time
 * 3. Travel time (with missing-duration & uncertainty handling)
 * 4. Receiving time
 * 5. Total estimated delivery time = Preparation + Travel + Handling + Receiving
 */

import type { ISODateTime } from "@/contracts/dto";
import type {
  OperationalTimeOverrides,
  RouteEstimateInput,
  RouteSource,
  ShipmentHandlingContext,
  TransportTimeBreakdown,
  TransportTimeConfig,
  TransportTimeReasonCode,
  TravelDurationRangeMinutes,
} from "./types";
import {
  diffMinutes,
  isValidNonNegativeDuration,
  parseStrictTimestamp,
  roundTo,
} from "./time-utils";

export interface ComponentDurationResult {
  readonly minutes: number;
  readonly valid: boolean;
  readonly reasons: readonly TransportTimeReasonCode[];
}

export interface TravelTimeEvaluation {
  readonly travelMinutes: number | null;
  readonly travelRangeMinutes: TravelDurationRangeMinutes | null;
  readonly travelUncertaintySpreadRatio: number | null;
  readonly isTravelUncertain: boolean;
  readonly routeSource: RouteSource;
  readonly routeRetrievedAt: ISODateTime | null;
  readonly routeAgeMinutes: number | null;
  readonly isRouteCacheStale: boolean;
  readonly hasInvalidRetrievedAt: boolean;
  readonly reasons: readonly TransportTimeReasonCode[];
}

function computeQuantityOverhead(
  quantityUnits: number | undefined,
  minutesPerBlock: number,
  blockSize: number,
  maxMinutes: number,
): number {
  if (
    quantityUnits === undefined ||
    !Number.isFinite(quantityUnits) ||
    quantityUnits <= 0
  ) {
    return 0;
  }
  const blocks = Math.floor(quantityUnits / blockSize);
  return roundTo(Math.min(maxMinutes, blocks * minutesPerBlock), 2);
}

/**
 * 1. Calculates dispatch preparation time (minutes).
 * Combines base (or overridden) preparation time + cold-chain conditioning + extra prep.
 */
export function calculateDispatchPreparationMinutes(
  handlingContext: ShipmentHandlingContext | undefined,
  overrides: OperationalTimeOverrides | undefined,
  config: TransportTimeConfig,
): ComponentDurationResult {
  const reasons: TransportTimeReasonCode[] = [];
  const base =
    overrides?.dispatchPreparationMinutes !== undefined
      ? overrides.dispatchPreparationMinutes
      : config.baseDispatchPreparationMinutes;

  const extra = overrides?.extraPreparationMinutes ?? 0;

  if (!isValidNonNegativeDuration(base) || !isValidNonNegativeDuration(extra)) {
    reasons.push({
      code: "INVALID_COMPONENT_DURATION",
      severity: "HIGH",
      summary:
        "Dispatch preparation time must be a non-negative finite number.",
      metrics: {
        baseDispatchPreparationMinutes: Number.isFinite(base) ? base : null,
        extraPreparationMinutes: Number.isFinite(extra) ? extra : null,
      },
    });
    return { minutes: 0, valid: false, reasons };
  }

  const coldChainAdd =
    overrides?.dispatchPreparationMinutes === undefined &&
    handlingContext?.requiresColdChain
      ? config.coldChainPreparationMinutes
      : 0;

  return {
    minutes: roundTo(base + coldChainAdd + extra, 2),
    valid: true,
    reasons,
  };
}

/**
 * 2. Calculates loading and handling time (minutes).
 * Combines base (or overridden) loading/handling + cold-chain/special handling + quantity scaling.
 */
export function calculateLoadingHandlingMinutes(
  handlingContext: ShipmentHandlingContext | undefined,
  overrides: OperationalTimeOverrides | undefined,
  config: TransportTimeConfig,
): ComponentDurationResult {
  const reasons: TransportTimeReasonCode[] = [];
  const base =
    overrides?.loadingHandlingMinutes !== undefined
      ? overrides.loadingHandlingMinutes
      : config.baseLoadingHandlingMinutes;

  const extra = overrides?.extraHandlingMinutes ?? 0;

  if (!isValidNonNegativeDuration(base) || !isValidNonNegativeDuration(extra)) {
    reasons.push({
      code: "INVALID_COMPONENT_DURATION",
      severity: "HIGH",
      summary: "Loading and handling time must be a non-negative finite number.",
      metrics: {
        baseLoadingHandlingMinutes: Number.isFinite(base) ? base : null,
        extraHandlingMinutes: Number.isFinite(extra) ? extra : null,
      },
    });
    return { minutes: 0, valid: false, reasons };
  }

  let operationalAdd = 0;
  if (overrides?.loadingHandlingMinutes === undefined) {
    if (handlingContext?.requiresColdChain) {
      operationalAdd += config.coldChainHandlingMinutes;
    }
    if (handlingContext?.requiresSpecialHandling) {
      operationalAdd += config.specialHandlingMinutes;
    }
    operationalAdd += computeQuantityOverhead(
      handlingContext?.quantityUnits,
      config.loadingMinutesPerQuantityBlock,
      config.quantityBlockUnits,
      config.maxQuantityScaledMinutes,
    );
  }

  return {
    minutes: roundTo(base + operationalAdd + extra, 2),
    valid: true,
    reasons,
  };
}

/**
 * 4. Calculates receiving and intake verification time (minutes).
 * Combines base (or overridden) receiving + cold-chain temperature verification + quantity scaling.
 */
export function calculateReceivingMinutes(
  handlingContext: ShipmentHandlingContext | undefined,
  overrides: OperationalTimeOverrides | undefined,
  config: TransportTimeConfig,
): ComponentDurationResult {
  const reasons: TransportTimeReasonCode[] = [];
  const base =
    overrides?.receivingMinutes !== undefined
      ? overrides.receivingMinutes
      : config.baseReceivingMinutes;

  const extra = overrides?.extraReceivingMinutes ?? 0;

  if (!isValidNonNegativeDuration(base) || !isValidNonNegativeDuration(extra)) {
    reasons.push({
      code: "INVALID_COMPONENT_DURATION",
      severity: "HIGH",
      summary: "Receiving time must be a non-negative finite number.",
      metrics: {
        baseReceivingMinutes: Number.isFinite(base) ? base : null,
        extraReceivingMinutes: Number.isFinite(extra) ? extra : null,
      },
    });
    return { minutes: 0, valid: false, reasons };
  }

  let operationalAdd = 0;
  if (overrides?.receivingMinutes === undefined) {
    if (handlingContext?.requiresColdChain) {
      operationalAdd += config.coldChainReceivingMinutes;
    }
    operationalAdd += computeQuantityOverhead(
      handlingContext?.quantityUnits,
      config.receivingMinutesPerQuantityBlock,
      config.quantityBlockUnits,
      config.maxQuantityScaledMinutes,
    );
  }

  return {
    minutes: roundTo(base + operationalAdd + extra, 2),
    valid: true,
    reasons,
  };
}

/**
 * 3. Evaluates travel time and uncertainty bounds from a route estimate.
 * Never silently coerces missing, unavailable, or invalid route durations to zero.
 */
export function calculateTravelTime(
  route: RouteEstimateInput | null | undefined,
  asOfEpochMs: number | null,
  config: TransportTimeConfig,
): TravelTimeEvaluation {
  const reasons: TransportTimeReasonCode[] = [];

  if (!route) {
    reasons.push({
      code: "MISSING_ROUTE_DURATION",
      severity: "HIGH",
      summary:
        "No route estimate was provided; travel time and total ETA are unknown.",
    });
    return {
      travelMinutes: null,
      travelRangeMinutes: null,
      travelUncertaintySpreadRatio: null,
      isTravelUncertain: true,
      routeSource: "UNAVAILABLE",
      routeRetrievedAt: null,
      routeAgeMinutes: null,
      isRouteCacheStale: false,
      hasInvalidRetrievedAt: false,
      reasons,
    };
  }

  // Validate retrievedAt if provided
  let routeRetrievedAt: ISODateTime | null = null;
  let routeAgeMinutes: number | null = null;
  let isRouteCacheStale = false;
  let hasInvalidRetrievedAt = false;

  if (route.retrievedAt !== undefined && route.retrievedAt !== null) {
    const parsedRetrieved = parseStrictTimestamp(route.retrievedAt);
    if (!parsedRetrieved.valid) {
      hasInvalidRetrievedAt = true;
      reasons.push({
        code: "INVALID_ROUTE_RETRIEVED_AT",
        severity: "MEDIUM",
        summary: `Route retrievedAt timestamp is invalid: ${parsedRetrieved.reason}`,
      });
    } else {
      routeRetrievedAt = parsedRetrieved.iso;
      if (asOfEpochMs !== null) {
        routeAgeMinutes = Math.max(
          0,
          diffMinutes(asOfEpochMs, parsedRetrieved.epochMs),
        );
        if (
          route.source === "CACHE" &&
          routeAgeMinutes > config.maxRouteCacheAgeMinutes
        ) {
          isRouteCacheStale = true;
          reasons.push({
            code: "STALE_ROUTE_CACHE",
            severity: "MEDIUM",
            summary: `Cached route duration is ${routeAgeMinutes} minutes old (exceeds ${config.maxRouteCacheAgeMinutes} min freshness threshold).`,
            metrics: {
              routeAgeMinutes,
              maxRouteCacheAgeMinutes: config.maxRouteCacheAgeMinutes,
            },
          });
        }
      }
    }
  } else if (route.source !== "UNAVAILABLE") {
    reasons.push({
      code: "MISSING_ROUTE_RETRIEVED_AT",
      severity: "LOW",
      summary:
        "Route estimate does not include a retrievedAt timestamp; freshness cannot be verified.",
    });
  }

  if (route.source === "UNAVAILABLE") {
    reasons.push({
      code: "ROUTE_UNAVAILABLE",
      severity: "HIGH",
      summary:
        "Routing source is UNAVAILABLE; travel duration and total ETA cannot be computed.",
    });
    return {
      travelMinutes: null,
      travelRangeMinutes: null,
      travelUncertaintySpreadRatio: null,
      isTravelUncertain: true,
      routeSource: "UNAVAILABLE",
      routeRetrievedAt,
      routeAgeMinutes,
      isRouteCacheStale,
      hasInvalidRetrievedAt,
      reasons,
    };
  }

  if (
    route.travelDurationMinutes === null ||
    route.travelDurationMinutes === undefined
  ) {
    reasons.push({
      code: "MISSING_ROUTE_DURATION",
      severity: "HIGH",
      summary:
        "Route travel duration is missing; total ETA and expected arrival are unknown.",
    });
    return {
      travelMinutes: null,
      travelRangeMinutes: null,
      travelUncertaintySpreadRatio: null,
      isTravelUncertain: true,
      routeSource: route.source,
      routeRetrievedAt,
      routeAgeMinutes,
      isRouteCacheStale,
      hasInvalidRetrievedAt,
      reasons,
    };
  }

  if (!isValidNonNegativeDuration(route.travelDurationMinutes)) {
    reasons.push({
      code: "INVALID_ROUTE_DURATION",
      severity: "HIGH",
      summary:
        "Route travel duration must be a non-negative finite number; total ETA is unknown.",
      metrics: {
        rawTravelDurationMinutes: Number.isFinite(route.travelDurationMinutes)
          ? route.travelDurationMinutes
          : null,
      },
    });
    return {
      travelMinutes: null,
      travelRangeMinutes: null,
      travelUncertaintySpreadRatio: null,
      isTravelUncertain: true,
      routeSource: route.source,
      routeRetrievedAt,
      routeAgeMinutes,
      isRouteCacheStale,
      hasInvalidRetrievedAt,
      reasons,
    };
  }

  const travelMinutes = roundTo(route.travelDurationMinutes, 2);

  if (route.source === "SIMULATED") {
    reasons.push({
      code: "SIMULATED_ROUTE_FALLBACK",
      severity: "MEDIUM",
      summary:
        "Travel duration comes from a deterministic simulated fallback route, not live routing.",
      metrics: { travelMinutes },
    });
  }

  // Derive deterministic uncertainty bounds around travelMinutes
  let minMinutes: number;
  let maxMinutes: number;

  const explicitRange = route.travelDurationRangeMinutes;
  if (
    explicitRange &&
    isValidNonNegativeDuration(explicitRange.minMinutes) &&
    isValidNonNegativeDuration(explicitRange.maxMinutes) &&
    explicitRange.minMinutes <= explicitRange.maxMinutes
  ) {
    minMinutes = roundTo(Math.min(explicitRange.minMinutes, travelMinutes), 2);
    maxMinutes = roundTo(Math.max(explicitRange.maxMinutes, travelMinutes), 2);
  } else {
    let factor = config.providerBaselineUncertaintyFactor;
    if (route.source === "SIMULATED") {
      factor = Math.max(factor, config.simulatedRouteUncertaintyFactor);
    }
    if (isRouteCacheStale) {
      factor = Math.max(factor, config.staleCacheUncertaintyFactor);
    }
    if (route.hasTrafficOrWeatherUncertainty) {
      factor = Math.max(factor, config.trafficUncertaintyFactor);
    }
    if (
      route.uncertaintyFactor !== undefined &&
      route.uncertaintyFactor !== null &&
      Number.isFinite(route.uncertaintyFactor) &&
      route.uncertaintyFactor >= 0
    ) {
      factor = Math.max(factor, Math.min(1, route.uncertaintyFactor));
    }

    minMinutes = roundTo(Math.max(0, travelMinutes * (1 - factor)), 2);
    maxMinutes = roundTo(travelMinutes * (1 + factor), 2);
  }

  const spreadRatio =
    travelMinutes > 0
      ? roundTo((maxMinutes - minMinutes) / travelMinutes, 4)
      : 0;

  const isTravelUncertain =
    route.source === "SIMULATED" ||
    isRouteCacheStale ||
    Boolean(route.hasTrafficOrWeatherUncertainty) ||
    spreadRatio >= config.uncertainSpreadThreshold;

  if (isTravelUncertain) {
    reasons.push({
      code: "UNCERTAIN_TRAVEL_ESTIMATE",
      severity: "MEDIUM",
      summary: `Travel duration estimate (${travelMinutes} min) has elevated uncertainty (${minMinutes}–${maxMinutes} min).`,
      metrics: {
        travelMinutes,
        minTravelMinutes: minMinutes,
        maxTravelMinutes: maxMinutes,
        spreadRatio,
      },
    });
  }

  return {
    travelMinutes,
    travelRangeMinutes: { minMinutes, maxMinutes },
    travelUncertaintySpreadRatio: spreadRatio,
    isTravelUncertain,
    routeSource: route.source,
    routeRetrievedAt,
    routeAgeMinutes,
    isRouteCacheStale,
    hasInvalidRetrievedAt,
    reasons,
  };
}

/**
 * 5. Calculates Total ETA = Preparation + Travel + Handling + Receiving.
 * Returns `null` if travel duration is missing or any component is invalid.
 */
export function calculateTotalEtaMinutes(
  dispatchPreparationMinutes: number,
  loadingHandlingMinutes: number,
  travelMinutes: number | null,
  receivingMinutes: number,
): number | null {
  if (
    travelMinutes === null ||
    !isValidNonNegativeDuration(dispatchPreparationMinutes) ||
    !isValidNonNegativeDuration(loadingHandlingMinutes) ||
    !isValidNonNegativeDuration(travelMinutes) ||
    !isValidNonNegativeDuration(receivingMinutes)
  ) {
    return null;
  }

  return roundTo(
    dispatchPreparationMinutes +
      travelMinutes +
      loadingHandlingMinutes +
      receivingMinutes,
    2,
  );
}

/**
 * Assembles the complete 1–5 component & total ETA breakdown.
 */
export function buildTransportTimeBreakdown(
  prep: ComponentDurationResult,
  handling: ComponentDurationResult,
  travel: TravelTimeEvaluation,
  receiving: ComponentDurationResult,
): TransportTimeBreakdown {
  const allComponentsValid = prep.valid && handling.valid && receiving.valid;
  const totalEtaMinutes = allComponentsValid
    ? calculateTotalEtaMinutes(
        prep.minutes,
        handling.minutes,
        travel.travelMinutes,
        receiving.minutes,
      )
    : null;

  const fixedNonTravelMinutes = roundTo(
    prep.minutes + handling.minutes + receiving.minutes,
    2,
  );

  const minTotalEtaMinutes =
    totalEtaMinutes !== null && travel.travelRangeMinutes !== null
      ? roundTo(fixedNonTravelMinutes + travel.travelRangeMinutes.minMinutes, 2)
      : null;

  const maxTotalEtaMinutes =
    totalEtaMinutes !== null && travel.travelRangeMinutes !== null
      ? roundTo(fixedNonTravelMinutes + travel.travelRangeMinutes.maxMinutes, 2)
      : null;

  return {
    dispatchPreparationMinutes: prep.minutes,
    loadingHandlingMinutes: handling.minutes,
    travelMinutes: travel.travelMinutes,
    receivingMinutes: receiving.minutes,
    totalEtaMinutes,
    minTotalEtaMinutes,
    maxTotalEtaMinutes,
    travelRangeMinutes: travel.travelRangeMinutes,
    travelUncertaintySpreadRatio: travel.travelUncertaintySpreadRatio,
    isTravelUncertain: travel.isTravelUncertain,
  };
}
