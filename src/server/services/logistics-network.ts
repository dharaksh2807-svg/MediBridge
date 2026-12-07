import "server-only";
import type { LogisticsNetworkPayload, ActiveTransferCorridor, MapFacilityNode } from "@/contracts/logistics-views";
import { logisticsRequestSchema } from "@/contracts/phase-three";
import { facilityDTO } from "./dto";
import { exists, fail, readSnapshot, type ServiceContext } from "./context";
import { loadRedistribution } from "./redistribution";
import { resolveLogisticsRoute } from "./logistics";
import { requireScope } from "@/server/permissions/policy";

export async function logisticsEstimate(ctx: ServiceContext, body: unknown, kind: "route" | "transport" | "cost") {
  const input = logisticsRequestSchema.parse(body);
  requireScope(ctx.actor, input.destinationFacilityId);
  if (input.departureAt && input.departureAt !== ctx.clock.now().toISOString())
    fail(422, "DEPARTURE_UNAVAILABLE", "Future departure simulation requires Phase 4 scenario support.");
  if (kind === "route") {
    const facilities = await ctx.db.facility.findMany({ where: { status: "ACTIVE" } });
    const cached = await ctx.db.routeCache.findMany();
    const resolved = await resolveLogisticsRoute(facilities, input.originFacilityId, input.destinationFacilityId, ctx.clock.now().toISOString(), cached);
    return { ...resolved.route, waypoints: resolved.waypoints, sourceMetadata: resolved.result.sourceMetadata, failure: resolved.result.failure, alternatives: resolved.result.alternatives };
  }
  if (!input.medicineId) fail(422, "VALIDATION_ERROR", "Medicine is required to derive safety and pricing.");
  const list = await loadRedistribution(ctx, {}, { recipientFacilityId: input.destinationFacilityId, medicineId: input.medicineId, pricingProfileId: input.pricingProfileId });
  const record = exists(list.recommendations[0] ?? null);
  const candidate = exists(record.recommendation.candidates.find(c => c.donorFacility.id === input.originFacilityId) ?? null);
  return { ...(kind === "cost" ? candidate.cost : candidate.transport), feasible: candidate.feasible, rejectionCodes: candidate.rejectionCodes, quantity: candidate.transferableQuantity, safety: record.safety };
}

export async function logisticsNetwork(ctx: ServiceContext): Promise<LogisticsNetworkPayload> {
  return readSnapshot(ctx, async tx => {
    const list = await loadRedistribution(ctx, {}, undefined, tx);
    const [facilities, transfers, medicines] = await Promise.all([
      tx.facility.findMany({ where: { status: "ACTIVE" }, orderBy: { code: "asc" } }),
      tx.transfer.findMany({ where: {
        status: { in: ["RESERVED", "DISPATCHED", "IN_TRANSIT", "PARTIALLY_RECEIVED"] },
        ...(ctx.actor.roles.includes("PLATFORM_ADMIN") ? {} : { OR: [{ donorFacilityId: { in: ctx.actor.facilityIds } }, { recipientFacilityId: { in: ctx.actor.facilityIds } }] }),
      }, orderBy: { id: "asc" } }),
      tx.medicine.findMany(),
    ]);
    const nodes: MapFacilityNode[] = facilities.map(f => {
      const shortages = list.recommendations.filter(r => r.recipientFacility.id === f.id);
      const surplus = list.recommendations.flatMap(r => r.recommendation.candidates.filter(c => c.donorFacility.id === f.id && c.feasible).map(c => ({ medicineId: r.medicine.id, canonicalCode: r.medicine.canonicalCode, displayName: r.medicine.displayName, availableSurplus: c.transferableQuantity, unitOfMeasure: r.medicine.unitOfMeasure })));
      return {
        facility: facilityDTO(f), region: f.address ?? "Unrecorded region", timezone: f.timezone,
        worstSeverity: shortages[0]?.recommendation.priority ?? "NONE", shortageCount: shortages.length,
        surplusMedicineCount: new Set(surplus.map(s => s.medicineId)).size, surplusTotalUnits: surplus.reduce((s, i) => s + i.availableSurplus, 0),
        pendingInboundCount: transfers.filter(t => t.recipientFacilityId === f.id).length,
        pendingOutboundCount: transfers.filter(t => t.donorFacilityId === f.id).length,
        hasColdChain: f.storageCapabilities.includes("COLD_CHAIN"),
        isInUserScope: ctx.actor.roles.includes("PLATFORM_ADMIN") || ctx.actor.facilityIds.includes(f.id),
        isMetroCluster: f.code === "DEMO-A" || f.code === "DEMO-B" || f.code === "DEMO-C",
        coordinatesValid: f.latitude !== null && f.longitude !== null && Math.abs(f.latitude) <= 90 && Math.abs(f.longitude) <= 180,
        markerShape: f.type.includes("HOSPITAL") ? "hospital" : f.type.includes("DEPOT") ? "depot" : "clinic",
        activeShortageIds: shortages.map(r => r.recommendation.id), surplusHighlights: surplus,
      };
    });
    const shortages = list.recommendations.map(record => ({
      dataSource: "api" as const, recommendation: record.recommendation, scenarioCode: record.code,
      recipientCode: record.recipientFacility.code, recipientName: record.recipientFacility.name,
      recipientRegion: record.recipientFacility.address ?? "Unrecorded region", medicine: record.medicine,
      ...record.recipientContext, averageDailyUsage: record.recipientContext.averageDailyUsage ?? 0,
      summaryNote: record.explanation.text, provenance: "ESTIMATED" as const,
      candidates: record.recommendation.candidates.map(candidate => {
        const details = record.candidateDetails[candidate.donorFacility.id];
        return {
          candidate, donorCode: candidate.donorFacility.code, donorName: candidate.donorFacility.name,
          donorRegion: candidate.donorFacility.address ?? "Unrecorded region",
          donorPostTransferUsable: details.donorPostTransferUsable, donorSafetyStock: details.donorSafetyStockQuantity,
          donorDaysOfSupplyAfter: details.donorDaysOfSupplyAfter, coldChainCompatible: details.coldChainCompatible,
          capacityCapped: details.cappedByVehicleCapacity, maxUnitsPerTrip: details.maxUnitsPerTrip,
          transportProfileKey: details.transportProfileKey, transportProfileName: details.transportProfileName,
          waypoints: [] as Array<[number, number]>, batchNumbers: Object.fromEntries(details.batchDetails.map(b => [b.batchId, b.batchNumber])),
          reasonSummary: details.rejectionExplanations.join(" ") || "Eligible under configured safety policies.",
          provenance: "ESTIMATED" as const,
        };
      }),
    }));
    const activeTransfers: ActiveTransferCorridor[] = transfers.map(t => {
      const donor = facilities.find(f => f.id === t.donorFacilityId);
      const recipient = facilities.find(f => f.id === t.recipientFacilityId);
      const medicine = medicines.find(m => m.id === t.medicineId);
      return {
        transfer: { id: t.id, code: t.code, donorFacilityId: t.donorFacilityId, recipientFacilityId: t.recipientFacilityId, medicineId: t.medicineId, status: t.status, proposedQuantity: t.proposedQuantity, approvedQuantity: t.approvedQuantity, dispatchedQuantity: t.dispatchedQuantity, receivedQuantity: t.receivedQuantity, requiredBy: t.requiredBy?.toISOString() ?? null, estimatedArrivalAt: t.estimatedArrivalAt?.toISOString() ?? null },
        donorCode: donor?.code ?? t.donorFacilityId, donorName: donor?.name ?? "Inactive facility",
        recipientCode: recipient?.code ?? t.recipientFacilityId, recipientName: recipient?.name ?? "Inactive facility",
        medicineCode: medicine?.canonicalCode ?? t.medicineId, medicineName: medicine?.displayName ?? "Unavailable medicine", unitOfMeasure: medicine?.unitOfMeasure ?? "UNIT",
        priority: t.priority, roadDistanceKm: null, straightLineDistanceKm: null, etaMinutes: null, routeSource: "UNAVAILABLE", waypoints: [], provenance: "SIMULATED",
      };
    });
    return { asOf: list.asOf, currency: list.currency, facilities: nodes, shortages, activeTransfers,
      corridors: [], transportProfiles: [], routingHealth: list.routingHealth, dataSource: "api", unavailable: list.unavailable,
      endpointStatusNote: list.endpointStatusNote,
    };
  });
}
