# Emergency Prioritisation Engine — Scoring Assumptions & Design Boundaries

This document records every deterministic scoring assumption, threshold, weight, and safety boundary in `src/domain/emergency/`. It is aligned with `docs/IMPLEMENTATION_CONTRACT.md` (§5, §6, §9), `docs/ALGORITHMS.md` (§6, §12 #8–#9), `prisma/schema.prisma`, and `tests/fixtures/scenario-verifier.ts`.

All values are explicit synthetic defaults in `config.ts` and may be overridden via `createEmergencyPrioritisationConfig`.

## 1. Safety, Clock & Scope Boundaries

1. **No LLM Clinical Inference**: Medicine criticality (`CRITICAL`, `HIGH`, `NORMAL`, `LOW`) is strictly sourced from explicit configuration (`Medicine.configuredCriticality` / `StockPolicy.criticalityOverride`). The engine never infers clinical criticality from text or an LLM.
2. **Operational Scope Only**: Service disruption risk carries `scope: "FACILITY_SERVICE_CONTINUITY"` and measures facility-level operational continuity only. It never claims to predict individual patient outcomes.
3. **Injected Clock (`asOf`)**: All timestamp deltas (`predictedStockoutAt`, `requiredDeliveryDeadlineAt`, `expectedArrivalAt`) are evaluated against the caller-injected `asOf` timestamp (e.g. fixed `SCENARIO_AS_OF = "2026-12-06T00:00:00.000Z"`). The engine never calls `Date.now()` or `new Date()` without arguments.
4. **Data Provenance**: Every input specifies `VERIFIED`, `ESTIMATED`, or `SIMULATED`. Whenever any input is not `VERIFIED`, the engine emits `SIMULATED_OR_ESTIMATED_INPUTS` and `PROVENANCE_CONTAINS_SIMULATED_OR_ESTIMATED_DATA`.

## 2. Two-Stage Separation: Hard Constraints vs. Weighted Tie-Break Ranking

Per `docs/IMPLEMENTATION_CONTRACT.md` §6 and `docs/ALGORITHMS.md` §12 #8:
> *"Emergency ordering is lexicographic by urgency tier (`CRITICAL_IMMINENT`, `HIGH`, `MODERATE`, `LOW`) then clamped weighted score `[0,1]` as tie-breaker."*

1. **Stage 1 — Hard Eligibility & Safety Gate (`eligibility-constraints.ts`)**:
   - `INELIGIBLE_COVERED_BY_CONFIRMED_SUPPLY`: Confirmed inbound supply arrives before the safe stockout cutoff and extends effective cover to at least `coverageHorizonDays` (default `7d`) and past `requiredDeliveryDeadlineAt`.
   - `INELIGIBLE_NO_SHORTAGE`: Effective stockout is `null` or exceeds `lowDays` (default `14d`).
   - `ELIGIBLE_REQUIRES_MANUAL_REVIEW`: Shortage exists, but criticality is unconfigured.
   - `ELIGIBLE`: Shortage exists and criticality is configured.
   - **Canonical `UrgencyTier`** (matches `tests/fixtures/scenario-verifier.ts`):
     - `CRITICAL_IMMINENT`: `effectiveDaysOfSupply <= 2`, OR (`criticality === "CRITICAL"` and `<= 3`), OR (`demandSurgeRatio >= 2.0` and `<= 3`).
     - `HIGH`: `effectiveDaysOfSupply <= 5`.
     - `MODERATE`: `effectiveDaysOfSupply <= 10`.
     - `LOW`: `effectiveDaysOfSupply > 10`, `null`, or ineligible.
   - **Hard Safety Override (`SAFETY_OVERRIDE_IMMEDIATE`)**: Activated when an eligible `CRITICAL` medicine has `effectiveStockoutHours <= safetyOverrideImmediateHours` (default `48h`).
2. **Stage 2 — Clamped `[0, 1]` Weighted Score & Comparator (`priority-scoring.ts`)**:
   - Comparator order:
     1. Eligible items before ineligible/covered items
     2. `SAFETY_OVERRIDE_IMMEDIATE` first
     3. `UrgencyTier` lexicographic (`CRITICAL_IMMINENT` > `HIGH` > `MODERATE` > `LOW`)
     4. Clamped weighted `totalScore` in `[0, 1]` descending (tie-breaker within tier)
     5. Earlier `effectiveStockoutHours` ascending
     6. Configured criticality rank (`CRITICAL` > `HIGH` > `UNCONFIGURED` > `NORMAL` > `LOW`)
     7. Lexicographic `itemId` ascending

## 3. Stockout Urgency & Confirmed Inbound Supply (`stockout-urgency.ts`)

1. **Zero-Stock Rescue Guard**: If `projectedAvailableStock <= 0`, `rawStockoutHours = 0`, `effectiveBand = "ALREADY_STOCKED_OUT"`, score = `1.0`, and reason `ALREADY_STOCKED_OUT` is emitted.
2. **Confirmed Inbound Rules (`IMPLEMENTATION_CONTRACT.md` §5)**:
   - Confirmed transfers: `RESERVED`, `DISPATCHED`, `IN_TRANSIT`, `PARTIALLY_RECEIVED`.
   - Confirmed purchase orders: `APPROVED`, `ORDERED`.
   - Excluded unconfirmed statuses: `DRAFT`, `SUBMITTED`, `PROPOSED`, `PENDING_APPROVAL`, `REJECTED`, `CANCELLED`, `EXCEPTION`, `COMPLETED`, `RECEIVED`. Excluded quantities never reduce urgency and trigger `UNCONFIRMED_REPLENISHMENT_EXCLUDED`.
3. **Timely Cutoff**: A confirmed shipment is timely only when `expectedArrivalAt` is non-null and `etaHours <= max(0, rawStockoutHours - deliverySafetyBufferMinutes / 60)` (default buffer: `180 min` / `3h`). Late confirmed supply triggers `REPLENISHMENT_ARRIVES_TOO_LATE`.
4. **Runway Extension**: Timely confirmed quantity adds `confirmedTimelyQuantity / hourlyConsumption`, where `hourlyConsumption` prefers `recentDailyUsage / 24`, falling back to `projectedAvailableStock / rawStockoutHours`, then `baselineDailyUsage / 24`.
5. **Piecewise-Linear Urgency Score (`[0, 1]`)**:
   - `<= 0h`: `1.00`
   - `(0d, 2d]`: `0.99 -> 0.85`
   - `(2d, 5d]`: `0.84 -> 0.65`
   - `(5d, 10d]`: `0.64 -> 0.40`
   - `(10d, 14d]`: `0.39 -> 0.15`
   - `> 14d` or `null`: `0.00`
6. **Delivery Deadline Pressure**: If `effectiveBand !== "STABLE"` and `(effectiveStockoutHours - deliveryDeadlineHours) * 60 <= tightDeadlineMarginMinutes` (default `360 min`), add `+0.05` (clamped to `1.0`). If stockout occurs before the required deadline (or deadline `<= 0`), `isDeliveryDeadlineBreached = true` and `SAFETY_DEADLINE_BREACHED` is triggered.

## 4. Demand Surge Detection (`demand-surge.ts`)

1. **Ratio**: `surgeRatio = recentDailyUsage / baselineDailyUsage`.
2. **Thresholds**:
   - `MODERATE_SURGE`: `>= 1.25` (score `0.30–0.59`)
   - `HIGH_SURGE`: `>= 1.60` or (`zScore >= 2.0` and `ratio >= 1.25`) (score `0.60–0.84`)
   - `EXTREME_SURGE`: `>= 2.00` or (`zScore >= 3.0` and `ratio >= 1.60`) (score `0.85–1.00`)
   - `NONE`: `< 1.25` (score `0.00–0.20` for `1.0 < ratio < 1.25`, else `0.00`)
3. **Zero Baseline**: `baselineDailyUsage <= 0` returns `INSUFFICIENT_BASELINE` with score `0.50` if `recentDailyUsage > 0`, else `0.00`.
4. **Persistence Bonus**: `+0.05` (clamped to `1.0`) when `level !== "NONE"` and `consecutiveElevatedDays >= 3`.

## 5. Criticality Classification (`criticality.ts`)

- Explicit `[0, 1]` scores: `CRITICAL = 1.00`, `HIGH = 0.75`, `NORMAL = 0.45`, `LOW = 0.20`.
- Missing criticality (`null`/`undefined`): assigned `criticality = "UNCONFIGURED"`, conservative fallback score `0.60` (never silently `0`), `requiresManualConfiguration = true`, `SAFETY_MANUAL_REVIEW_MISSING_CRITICALITY`, and `MISSING_CRITICALITY_CONFIGURATION`.

## 6. Service Disruption Risk (`service-disruption.ts`)

- Accepts `StockPolicy.serviceDependencyScore` (`[0, 1]`) and/or `dependentUnits` (weights: `EMERGENCY_DEPARTMENT`/`INTENSIVE_CARE = 1.00`, `SURGICAL_THEATRE`/`MATERNITY = 0.90`, `DIALYSIS = 0.85`, `COLD_CHAIN_IMMUNIZATION = 0.70`, `INPATIENT_WARD = 0.65`, `OUTPATIENT_CLINIC = 0.35`, plus `+0.04` per extra unit up to `+0.12`).
- Takes `max(policyScore, unitBasedExposure)`, adds `+0.10` if `isSingleSourceFacility` (capped at `1.0`), multiplies by `substituteMitigationFactor = 0.70` when `hasTherapeuticSubstitute === true`, and scales by urgency multiplier (`0.15` when `STABLE`, else `0.40 + 0.60 * stockoutUrgency.score`).
- Risk bands: `CRITICAL >= 0.80`, `HIGH >= 0.60`, `MODERATE >= 0.40`, `LOW >= 0.20`, `MINIMAL < 0.20`.

## 7. Weighted Priority Score (`priority-scoring.ts`)

- Default weights (validated to sum to `1.0 ± 1e-6`):
  - `stockoutUrgency`: `0.35`
  - `medicineCriticality`: `0.30`
  - `serviceDependency`: `0.20`
  - `demandSurge`: `0.15`
- Final `totalScore` is clamped to `[0, 1]`.
