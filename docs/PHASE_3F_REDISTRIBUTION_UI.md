# Phase 3F — MediBridge Redistribution Centre UI

**Status:** Implemented on branch `antigravity/redistribution-ui` using typed synthetic `RecommendationDTO` fixtures pending parallel backend logistics tasks 3A–3D.

**Assigned Routes:** `/redistribution`, `/redistribution/[id]`

**Assigned Component Directory:** `src/components/redistribution/**`

---

## 1. Scope Implemented

- **`/redistribution`** (`src/app/(dashboard)/redistribution/page.tsx` + `src/components/redistribution/redistribution-centre-client.tsx`):
  - Server-side `requirePrincipal()` session gate (401 -> `/login`) and fail-closed facility lookup via Prisma.
  - Supports cross-screen URL filters (`facilityId`, `recipientFacilityId`, `medicineId`, `donorBatchId`, `priority`, `q`, `selected`).
  - Critical recipient queue preserving backend priority order (`CRITICAL_IMMINENT`, `HIGH`, `MODERATE`, `LOW`), KPI summary cards, search/filter bar, and split-pane `RecommendationInspector`.
- **`/redistribution/[id]`** (`src/app/(dashboard)/redistribution/[id]/page.tsx` + `src/components/redistribution/redistribution-detail-client.tsx`):
  - Server-side `requirePrincipal()` gate + `uuidSchema` validation (`404` on invalid UUID, `403` on out-of-scope facility).
  - Full-width `RecommendationInspector` displaying all 15 required dimensions, full candidate donor comparison table, rejection rationale panel, Recharts before/after days-of-cover & ETA-vs-deadline charts (with accessible data-table toggles), `AiAdvisoryCard` explanation, and operator review actions.

---

## 2. Consumed Phase 0 Contracts

Zero shared contracts (`src/contracts/*`), Prisma models (`prisma/schema.prisma`), auth helpers (`src/server/auth/*`), or backend domain engines (`src/domain/*`) were modified or invented.

The Redistribution UI consumes existing approved contracts directly:
- `RecommendationDTO`, `DonorCandidateDTO`, `FacilityDTO`, `MedicineDTO`, `RouteDTO`, `TransportEstimateDTO`, `CostEstimateDTO`, `TransferDTO` from `@/contracts/dto`.
- `transferProposalSchema`, `TransferStatus` from `@/contracts/transfers`.
- `uuidSchema`, `ApiSuccess<T>`, `ApiError` from `@/contracts/common`.

---

## 3. Backend Integration Dependencies (Tasks 3A–3D & Phase 4)

The API client (`src/components/redistribution/api-client.ts`) targets the exact documented `/api/v1` endpoints from `docs/API_CONTRACTS.md` and `docs/IMPLEMENTATION_CONTRACT.md`:

| Capability | Documented Endpoint | Current Fallback While 3A–3D Unmounted |
|---|---|---|
| List recommendations | `GET /api/v1/redistribution/recommendations?facilityId=&status=` | On unmounted `404`/`405`/`501`, serves `buildScopedRedistributionFallback` (7 seeded scenario fixtures). Never falls back on `401`/`403`/`500`. |
| Inspect recommendation | `GET /api/v1/redistribution/recommendations/:id` | On unmounted `404`/`405`/`501`, serves `buildScopedRedistributionDetailFallback` with fail-closed `403`/`404` scope enforcement. |
| Refresh recommendation | `POST /api/v1/redistribution/recommendations/:id/refresh` (`{}`) | Retains fixture snapshot and notifies operator that live refresh awaits backend mount. |
| Grounded explanation | `POST /api/v1/explanations` (`{ recommendationId }`) | Falls back to `DETERMINISTIC_TEMPLATE` explanation grounded in structured facts (`ADR-005`). |
| Submit for approval | `POST /api/v1/transfers` -> `POST /api/v1/transfers/:id/submit` | Validates with `transferProposalSchema`; on unmounted `404`/`405`/`501`, records `PENDING_APPROVAL` preview card labelled `SIMULATED`. |
| Reject pending transfer | `POST /api/v1/transfers/:id/reject` (`{ reason, idempotencyKey }`) | Called when a real `PENDING_APPROVAL` transfer exists and actor is donor-scoped `FACILITY_MANAGER`/`PLATFORM_ADMIN` (`actorId !== requestedById`). |

### API Integration Expectations for Backend Lead (Codex)

1. **`RecommendationDTO` Enrichment / Sibling Lookups:** `RecommendationDTO` contains `recipientFacilityId`, `medicineId`, and `candidates: DonorCandidateDTO[]`. To render full operational context without inventing fields on `RecommendationDTO`, `normalizeApiRecommendation` accepts either `ApiSuccess<RecommendationDTO>` (resolving facility/medicine names from catalogue lookups) or an enriched payload carrying optional `recipientContext`, `candidateDetails` (sourced from `Recommendation.inputSnapshot` and `RecommendationCandidate.calculationSnapshot` in `prisma/schema.prisma`), and `explanation`.
2. **Batch Numbers in `DonorCandidateDTO.batchAllocations`:** The current `DonorCandidateDTO.batchAllocations` contract provides `{ batchId, quantity, expiryDate }`. Until backend includes batch numbers in `calculationSnapshot` or an expanded snapshot, `normalizeApiRecommendation` falls back cleanly to a truncated UUID display (`batchId.slice(0, 8)`).
3. **Recommendation-Level Rejection Prior to Transfer Creation:** `docs/API_CONTRACTS.md` defines `POST /api/v1/transfers/:id/reject` (for `PENDING_APPROVAL` transfers), and `prisma/schema.prisma` stores `Recommendation.status`, but no standalone `POST /api/v1/redistribution/recommendations/:id/reject` route exists in Phase 0 contracts. To avoid inventing an undocumented API contract, rejecting an unsubmitted recommendation updates local operator review state with a mandatory category + reason and explicitly notes this pending backend decision.

---

## 4. Explicit Assumptions & Non-Negotiable Guardrails

- **No Frontend Ranking Calculations:** Candidates are displayed strictly in backend-supplied array order. Optional visual column sorting (distance, ETA, cost) displays a banner clarifying that backend ranking (`#1 Recommended`) is unchanged.
- **Quantity Modification Bounds:** Operators may adjust `proposedQuantity` only within `[1, min(candidate.transferableQuantity, maxUnitsPerTrip)]`. Client unit-cost preview (`totalCostMinor / proposedQuantity`) is explicitly labelled as a display preview subject to server recalculation.
- **Distance, ETA, Cost & Expiry Provenance:** Straight-line Haversine distance (`km`) is always shown separately from road distance (`km`), alongside `RouteSourceBadge`, itemized ETA components, INR integer minor units (`CONFIGURED_SIMULATION` / `SIMULATED`), and `SHELF_LIFE_POLICY_MISSING` human review warnings when `minRemainingShelfLifeDays === null`.
- **RBAC Consistency:** UI action controls mirror `src/server/permissions/policy.ts` (`PLATFORM_ADMIN` or `FACILITY_MANAGER` / `INVENTORY_OFFICER` scoped to donor or recipient facility). `AUDITOR`, `LOGISTICS_COORDINATOR`, `PROCUREMENT_OFFICER`, and out-of-scope users receive read-only inspection views.
