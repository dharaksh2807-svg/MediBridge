/**
 * MediBridge — Phase 3D: Transport Feasibility, Delivery Deadline & Cost Engine
 *
 * Implements ALGORITHMS.md (§7, §8, §9, §12 #5, #7, #9) & IMPLEMENTATION_CONTRACT.md (§6, §7):
 * - Haversine straight-line distance with R = 6371.0088 km and strict coordinate validation.
 * - Total ETA = dispatchPreparation + loadingHandling + travelDuration + receivingHandling.
 * - Delivery deadline = min(explicitDeadline, predictedStockoutAt - safetyBuffer) when present.
 * - Deadline feasibility: ON_TIME (margin >= 0), LATE (margin < 0 -> hard rejection unless
 *   recipient is ALREADY_STOCKED_OUT rescue mode), UNKNOWN (missing ETA -> hard rejection when mandatory).
 * - Cold-chain max transit limit check (`maxColdChainTransitMinutes`).
 * - Integer-minor-unit transport cost; cold-chain surcharge derived from medicine storage requirements;
 *   costPerUnitMinor = null when transferQuantity <= 0; missing pricing/distance => INCOMPLETE (never 0).
 */

import type {
  CostEstimateDTO,
  Quantity,
  RouteDTO,
  TransportEstimateDTO,
} from "@/contracts/dto";
import { medicineRequiresColdChain } from "./compatibility";
import type {
  FacilityProfile,
  MedicineSpecification,
  RecipientRequirementInput,
  RedistributionConfig,
  RouteInput,
  StructuredExplanation,
  StructuredRejection,
  TransportPricingProfileInput,
  TransportTimingInput,
} from "./types";

const EARTH_RADIUS_KM = 6371.0088;
const MS_PER_MINUTE = 60_000;

function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

function round4(value: number): number {
  return Math.round(value * 10_000) / 10_000;
}

/**
 * Haversine straight-line distance in kilometers.
 * Returns null if coordinates are missing; throws on out-of-range coordinates.
 */
export function calculateHaversineDistanceKm(
  origin: Pick<FacilityProfile, "latitude" | "longitude">,
  destination: Pick<FacilityProfile, "latitude" | "longitude">,
): number | null {
  if (
    origin.latitude === null ||
    origin.longitude === null ||
    destination.latitude === null ||
    destination.longitude === null
  ) {
    return null;
  }

  for (const [label, lat] of [
    ["origin.latitude", origin.latitude],
    ["destination.latitude", destination.latitude],
  ] as const) {
    if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
      throw new Error(`Invalid latitude for ${label}: ${lat}`);
    }
  }
  for (const [label, lon] of [
    ["origin.longitude", origin.longitude],
    ["destination.longitude", destination.longitude],
  ] as const) {
    if (!Number.isFinite(lon) || lon < -180 || lon > 180) {
      throw new Error(`Invalid longitude for ${label}: ${lon}`);
    }
  }

  const dLat = toRadians(destination.latitude - origin.latitude);
  const dLon = toRadians(destination.longitude - origin.longitude);
  const lat1 = toRadians(origin.latitude);
  const lat2 = toRadians(destination.latitude);

  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  const clampedA = Math.min(1, Math.max(0, a));
  const c = 2 * Math.atan2(Math.sqrt(clampedA), Math.sqrt(1 - clampedA));
  return round4(EARTH_RADIUS_KM * c);
}

export interface TransportDeadlineAssessment {
  readonly route: RouteDTO;
  readonly transport: TransportEstimateDTO;
  readonly stockoutRescueMode: boolean;
  readonly rejections: readonly StructuredRejection[];
  readonly explanations: readonly StructuredExplanation[];
}

/**
 * Responsibilities 11 & 12: Evaluate route availability, cold-chain max transit limit,
 * total ETA, expected arrival, and delivery deadline feasibility.
 */
export function evaluateTransportAndDeadline(params: {
  readonly asOf: string;
  readonly donorFacility: FacilityProfile;
  readonly recipient: RecipientRequirementInput;
  readonly route: RouteInput | null;
  readonly transportTiming: TransportTimingInput | null | undefined;
  readonly transportProfile: TransportPricingProfileInput | null;
  readonly config: RedistributionConfig;
}): TransportDeadlineAssessment {
  const {
    asOf,
    donorFacility,
    recipient,
    route,
    transportTiming,
    transportProfile,
    config,
  } = params;

  const rejections: StructuredRejection[] = [];
  const explanations: StructuredExplanation[] = [];

  const straightLineDistanceKm = calculateHaversineDistanceKm(
    donorFacility,
    recipient.facility,
  );

  const routeDto: RouteDTO = {
    originFacilityId: donorFacility.id,
    destinationFacilityId: recipient.facility.id,
    straightLineDistanceKm,
    roadDistanceKm: route?.roadDistanceKm ?? null,
    travelDurationMinutes: route?.travelDurationMinutes ?? null,
    source: route?.source ?? "UNAVAILABLE",
    retrievedAt: route?.retrievedAt ?? null,
  };

  const preparationMinutes =
    transportTiming?.dispatchPreparationMinutes ??
    config.defaultDispatchPreparationMinutes;
  const handlingMinutes =
    transportTiming?.loadingHandlingMinutes ??
    config.defaultLoadingHandlingMinutes;
  const receivingMinutes =
    transportTiming?.receivingHandlingMinutes ??
    config.defaultReceivingHandlingMinutes;

  const departureIso = transportTiming?.departureAt ?? asOf;
  const departureMs = Date.parse(departureIso);
  if (Number.isNaN(departureMs)) {
    throw new Error(`Invalid departure/asOf timestamp: "${departureIso}"`);
  }

  // Compute delivery deadline from predictedStockoutAt - safetyBuffer and/or explicit deadline.
  let computedStockoutDeadlineMs: number | null = null;
  if (recipient.predictedStockoutAt) {
    const stockoutMs = Date.parse(recipient.predictedStockoutAt);
    if (!Number.isNaN(stockoutMs)) {
      computedStockoutDeadlineMs =
        stockoutMs - recipient.deliverySafetyBufferMinutes * MS_PER_MINUTE;
    }
  }

  let explicitDeadlineMs: number | null = null;
  if (recipient.explicitDeliveryDeadlineAt) {
    const parsedExplicit = Date.parse(recipient.explicitDeliveryDeadlineAt);
    if (!Number.isNaN(parsedExplicit)) {
      explicitDeadlineMs = parsedExplicit;
    }
  }

  let deliveryDeadlineMs: number | null = null;
  if (computedStockoutDeadlineMs !== null && explicitDeadlineMs !== null) {
    deliveryDeadlineMs = Math.min(computedStockoutDeadlineMs, explicitDeadlineMs);
  } else {
    deliveryDeadlineMs = computedStockoutDeadlineMs ?? explicitDeadlineMs;
  }

  const deliveryDeadlineAt =
    deliveryDeadlineMs !== null
      ? new Date(deliveryDeadlineMs).toISOString()
      : null;

  const alreadyStockedOut = recipient.currentUsableStock <= 0;
  const deadlineMandatory = recipient.deadlineMandatory ?? true;

  const routeUnavailable =
    !route ||
    route.source === "UNAVAILABLE" ||
    route.travelDurationMinutes === null ||
    !Number.isFinite(route.travelDurationMinutes) ||
    route.travelDurationMinutes < 0;

  if (routeUnavailable) {
    if (!route || route.source === "UNAVAILABLE") {
      rejections.push({
        code: "TRANSPORT_ROUTE_UNAVAILABLE",
        category: "TRANSPORT_COLD_CHAIN",
        message: `No transport route available from ${donorFacility.code} to ${recipient.facility.code}.`,
        metrics: {
          donorFacilityId: donorFacility.id,
          recipientFacilityId: recipient.facility.id,
        },
      });
    } else {
      rejections.push({
        code: "TRANSPORT_ETA_UNAVAILABLE",
        category: "DELIVERY_DEADLINE",
        message: `Travel duration estimate is missing for route ${donorFacility.code} -> ${recipient.facility.code}.`,
        metrics: {
          donorFacilityId: donorFacility.id,
          recipientFacilityId: recipient.facility.id,
        },
      });
    }

    return {
      route: routeDto,
      transport: {
        preparationMinutes,
        handlingMinutes,
        travelMinutes: 0,
        receivingMinutes,
        totalEtaMinutes: null,
        expectedArrivalAt: null,
        deliveryDeadlineAt,
        deadlineMarginMinutes: null,
        feasibility: "UNKNOWN",
      },
      stockoutRescueMode: alreadyStockedOut,
      rejections,
      explanations,
    };
  }

  const travelMinutes = route.travelDurationMinutes!;
  const totalEtaMinutes = round4(
    preparationMinutes + handlingMinutes + travelMinutes + receivingMinutes,
  );
  const expectedArrivalMs = departureMs + totalEtaMinutes * MS_PER_MINUTE;
  const expectedArrivalAt = new Date(expectedArrivalMs).toISOString();

  // Hard constraint: Cold-chain maximum transit duration limit.
  const requiresColdChain = medicineRequiresColdChain(recipient.medicine);
  if (requiresColdChain) {
    const profileMax = transportProfile?.maxColdChainTransitMinutes ?? null;
    const medicineMax = recipient.medicine.maxColdChainTransitMinutes ?? null;
    const effectiveMaxColdChainMinutes =
      profileMax !== null && medicineMax !== null
        ? Math.min(profileMax, medicineMax)
        : (profileMax ?? medicineMax);

    if (
      effectiveMaxColdChainMinutes !== null &&
      travelMinutes > effectiveMaxColdChainMinutes
    ) {
      rejections.push({
        code: "COLD_CHAIN_MAX_TRANSIT_EXCEEDED",
        category: "TRANSPORT_COLD_CHAIN",
        message: `Transit duration (${travelMinutes} min) exceeds maximum cold-chain transit limit (${effectiveMaxColdChainMinutes} min).`,
        metrics: {
          travelMinutes,
          maxColdChainTransitMinutes: effectiveMaxColdChainMinutes,
        },
      });
    }
  }

  const deadlineMarginMinutes =
    deliveryDeadlineMs !== null
      ? round4((deliveryDeadlineMs - expectedArrivalMs) / MS_PER_MINUTE)
      : null;

  let feasibility: TransportEstimateDTO["feasibility"];

  if (alreadyStockedOut) {
    // Per IMPLEMENTATION_CONTRACT.md §6: do not reject every donor as LATE when already stocked out;
    // rank feasible donors by minimum ETA in rescue mode.
    feasibility = "ON_TIME";
    explanations.push({
      code: "STOCKOUT_RESCUE_ETA_RANKING",
      category: "DELIVERY_DEADLINE",
      severity: "CRITICAL",
      message: `Recipient ${recipient.facility.code} is already stocked out; rescue mode active (feasible donors ranked by minimum ETA).`,
      metrics: { totalEtaMinutes, deadlineMarginMinutes },
    });
  } else if (deliveryDeadlineMs === null) {
    // Null stockout date is not an invented deadline; ON_TIME when all required ETA inputs exist.
    feasibility = "ON_TIME";
  } else if (deadlineMarginMinutes !== null && deadlineMarginMinutes >= 0) {
    feasibility = "ON_TIME";
  } else {
    feasibility = "LATE";
    if (deadlineMandatory) {
      rejections.push({
        code: "DELIVERY_DEADLINE_MISSED",
        category: "DELIVERY_DEADLINE",
        message: `Expected arrival (${expectedArrivalAt}) misses delivery deadline (${deliveryDeadlineAt}) by ${Math.abs(deadlineMarginMinutes ?? 0)} minutes.`,
        metrics: {
          totalEtaMinutes,
          deadlineMarginMinutes,
          expectedArrivalAt,
          deliveryDeadlineAt,
        },
      });
    }
  }

  return {
    route: routeDto,
    transport: {
      preparationMinutes,
      handlingMinutes,
      travelMinutes,
      receivingMinutes,
      totalEtaMinutes,
      expectedArrivalAt,
      deliveryDeadlineAt,
      deadlineMarginMinutes,
      feasibility,
    },
    stockoutRescueMode: alreadyStockedOut,
    rejections,
    explanations,
  };
}

/**
 * Calculates integer-minor-unit transport cost.
 * Cold-chain surcharge is derived from medicine storage requirements, never client-submitted.
 * Missing road distance, pricing profile, or currency yields INCOMPLETE with null totals (never 0).
 */
export function calculateTransportCost(params: {
  readonly medicine: MedicineSpecification;
  readonly route: RouteDTO;
  readonly transportProfile: TransportPricingProfileInput | null;
  readonly transferQuantity: Quantity;
}): {
  readonly cost: CostEstimateDTO;
  readonly explanations: readonly StructuredExplanation[];
} {
  const { medicine, route, transportProfile, transferQuantity } = params;
  const explanations: StructuredExplanation[] = [];

  const missingCostInputs =
    !transportProfile ||
    !transportProfile.currency ||
    transportProfile.currency.trim().length === 0 ||
    route.roadDistanceKm === null ||
    !Number.isFinite(route.roadDistanceKm) ||
    route.roadDistanceKm < 0;

  if (missingCostInputs) {
    explanations.push({
      code: "TRANSPORT_COST_INCOMPLETE",
      category: "COST",
      severity: "MEDIUM",
      message: `Transport cost is incomplete due to missing ${!transportProfile ? "pricing profile" : route.roadDistanceKm === null ? "road distance" : "currency"}.`,
      metrics: {
        hasProfile: Boolean(transportProfile),
        roadDistanceKm: route.roadDistanceKm,
      },
    });
    return {
      cost: {
        currency: transportProfile?.currency ?? "INR",
        fixedVehicleMinor: 0,
        distanceCostMinor: 0,
        handlingCostMinor: 0,
        specialHandlingMinor: 0,
        coldChainCostMinor: 0,
        totalCostMinor: null,
        costPerUnitMinor: null,
        source: "INCOMPLETE",
      },
      explanations,
    };
  }

  const requiresColdChain = medicineRequiresColdChain(medicine);
  const hasSpecialHandling = (medicine.handlingRestrictions ?? []).some(
    (r) => r.trim().toUpperCase() !== "NONE",
  );

  const fixedVehicleMinor = Math.round(transportProfile.fixedVehicleMinor);
  const distanceCostMinor = Math.round(
    route.roadDistanceKm! * transportProfile.ratePerKmMinor,
  );
  const handlingCostMinor = Math.round(transportProfile.handlingCostMinor);
  const specialHandlingMinor = hasSpecialHandling
    ? Math.round(transportProfile.specialHandlingMinor)
    : 0;
  const coldChainCostMinor = requiresColdChain
    ? Math.round(transportProfile.coldChainCostMinor)
    : 0;

  const totalCostMinor =
    fixedVehicleMinor +
    distanceCostMinor +
    handlingCostMinor +
    specialHandlingMinor +
    coldChainCostMinor;

  const costPerUnitMinor =
    transferQuantity > 0 ? Math.round(totalCostMinor / transferQuantity) : null;

  return {
    cost: {
      currency: transportProfile.currency,
      fixedVehicleMinor,
      distanceCostMinor,
      handlingCostMinor,
      specialHandlingMinor,
      coldChainCostMinor,
      totalCostMinor,
      costPerUnitMinor,
      source: transportProfile.source,
    },
    explanations,
  };
}
