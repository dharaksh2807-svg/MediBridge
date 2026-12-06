# Phase 0C — Proposed implementation contract

**Status: proposed, not approved or implementation-ready.** This document indexes existing Phase 0A contracts and reconciles UI claims where supported; it does not add endpoints, DTOs, entities, role grants or state transitions. Conflicts and decisions are in `PHASE_0C_AUDIT.md`. Owner approval and updates to source contracts are required before implementing affected behavior. Paths below are relative to `/api/v1`; database names are logical entities, not implemented tables. Display labels are not API enum values.

## Proposed canonical RBAC model

Use the six roles in `PROJECT_SPEC.md` §3: platform admin (A), facility manager (M), inventory officer (I), logistics coordinator (L), procurement officer (P), read-only auditor (R). Users may hold multiple roles and active facility memberships. There is no approved automatic mapping for Phase 0B's regional coordinator or facility pharmacist. All grants below describe the existing stated role purpose; `?` means the sources do not specify an enforceable grant. This is a decision matrix, not authorization to implement undefined permissions. No blanket network access follows from a UI screen.

| Operation | A | M | I | L | P | R |
|---|---|---|---|---|---|---|
| Facility/catalogue create or edit | Yes | No stated grant | No stated grant | No stated grant | No stated grant | No |
| Scoped facility inventory and intelligence read | Yes | Scoped | Scoped | Scoped logistics | ? | Permitted scoped records |
| Inventory receipt, consumption, adjustment, quarantine | ? | ? | Scoped | ? | ? | No |
| Request transfer | ? | Scoped | ? | ? | ? | No |
| Approve transfer, excluding own request | ? | Delegated scope | No stated grant | ? | ? | No |
| Dispatch / record receipt | ? | ? | ? | Scoped operations | ? | No |
| Procurement proposal / submit | ? | ? | ? | ? | Stated purpose | No |
| Purchase order approval | ? | ? | ? | ? | ? | No |
| Audit events read | Yes | ? | ? | ? | ? | Scoped |
| User/configuration management | Stated purpose | No stated grant | No stated grant | No stated grant | No stated grant | No |
| Run simulation / recalculate / explanations | ? | ? | ? | ? | ? | No mutation grant |

A question mark covers missing scope, endpoint permission or separation-of-duties policy. Admin access is not an exemption from self-approval restrictions. Authenticated identity and facility scope must be checked server-side on every protected operation. The exact policy for read access, global roles, both sides of a transfer, rejection, cancellation, procurement approval, recalculation and audit export remains open (C01).

## Screen, entity and API alignment

The following lists documented building blocks, not guarantees that their response contains every UI field. Items marked **gap** need approved design or deferral. `GET`/`POST` paths are as specified in `API_CONTRACTS.md`; no endpoint is implied for a gap.

| Screen | Existing logical entities | Documented API or boundary | Gaps |
|---|---|---|---|
| S-00A login | User, Role, UserRole, FacilityMembership | Auth.js session; provider unspecified | Provider, credentials and account lifecycle. |
| S-00B onboarding | User, FacilityMembership | No profile/preferences API | Acknowledgement and default scope persistence. |
| S-01 dashboard | Facility, MedicineBatch, Recommendation, Transfer, AuditEvent | GET `/intelligence/stockout`, GET `/intelligence/expiry`, GET `/transfers`, GET `/audit-events` | Aggregation, dashboard KPI definitions, audit scope and trend series. |
| S-02 emergency | Recommendation, RecommendationCandidate, Facility, Medicine | GET `/intelligence/emergency`; POST `/redistribution/recommendations`; POST `/explanations` | Emergency response shape, score factors, escalation, explanation by emergency context. |
| S-03 facilities | Facility | GET/POST `/facilities`; GET/PATCH `/facilities/:id` | Organization entity/CRUD, health summaries, deletion. |
| S-04 facility detail | Facility, MedicineBatch, ConsumptionRecord, Transfer | GET `/facilities/:id`; GET `/facilities/:facilityId/inventory`; GET `/facilities/:facilityId/medicines/:medicineId/batches`; GET `/facilities/:facilityId/medicines/:medicineId/consumption`; GET `/transfers` | Facility-wide batch list, ledger history and forecast series response. |
| S-05 medicines | Medicine | GET/POST `/medicines`; GET/PATCH `/medicines/:id` | Network distribution summary, delete. |
| S-06 inventory | MedicineBatch, InventoryLedgerEntry | GET `/facilities/:facilityId/inventory`; POST `/inventory/receipts`, `/inventory/consumption`, `/inventory/adjustments` | Ledger query, facility-wide batch list, ledger display. |
| S-07 batch | MedicineBatch, InventoryLedgerEntry | GET `/batches/:batchId`; POST `/batches/:batchId/quarantine`, `/batches/:batchId/release-quarantine`, `/inventory/adjustments` | Batch ledger history and genealogy. |
| S-08 stockout | ConsumptionRecord, StockPolicy | GET `/intelligence/stockout`; GET `/intelligence/stockout/:facilityId/:medicineId`; POST `/intelligence/recalculate` | Forecast series and explanation context are not fully specified. |
| S-09 expiry | MedicineBatch, StockPolicy | GET `/intelligence/expiry`; POST `/batches/:batchId/quarantine` | Response shape, exposure allocation and timezone policy. |
| S-10 redistribution | Recommendation, RecommendationCandidate, MedicineBatch | POST/GET `/redistribution/recommendations`; GET `/redistribution/recommendations/:id`; POST `/redistribution/recommendations/:id/refresh`; POST `/explanations`; POST `/transfers` | Objective selector, network optimization, quantity override policy, complete score/weights and chart data. |
| S-11 map | Facility, RouteCache, Transfer, RecommendationCandidate | GET `/facilities`; GET `/transfers`; GET `/redistribution/recommendations`; POST `/logistics/route-estimates` | Network snapshot, geometry in RouteDTO, route layers, tile provider. |
| S-12 transport | Facility, RecommendationCandidate, RouteCache | POST `/logistics/route-estimates`, `/logistics/transport-estimates`, `/logistics/cost-estimates` | Multi-option orchestration, vehicle profile shape, geometry and selected-route persistence. |
| S-13 transfer list | Transfer, TransferEvent | GET `/transfers`; POST `/transfers/:id/approve`, `/transfers/:id/reject` | Counts, exact filters, action authorization. |
| S-13B transfer creation | Transfer, TransferLineBatch, MedicineBatch | GET `/facilities/:facilityId/medicines/:medicineId/batches`; POST `/logistics/route-estimates`, `/logistics/transport-estimates`, `/logistics/cost-estimates`, `/transfers`, `/transfers/:id/submit` | Allocation at approval, route/cost snapshot and proposal priority inputs. |
| S-14 transfer detail | Transfer, TransferLineBatch, TransferEvent, InventoryLedgerEntry | GET `/transfers/:id`; POST `/transfers/:id/approve`, `/reject`, `/dispatch`, `/receive`, `/cancel` | Transit action, state mapping, exception settlement, batch receipt conditions and permissions. |
| S-15 procurement | Supplier, PurchaseOrder, PurchaseOrderLine, InboundSupply | GET `/procurement/recommendations`; POST `/procurement/recommendations/generate`; POST `/purchase-orders`, `/purchase-orders/:id/submit`, `/approve`, `/receive`; GET `/purchase-orders/:id` | Requisition entity/status, list, bulk consolidation, supplier lookup and roles. |
| S-16 assistant | DecisionExplanation, Recommendation, Transfer | POST `/explanations` with recommendationId or transferId | Streaming, chat/session history, other contexts and citation contract. |
| S-17 simulator | SimulationRun | POST `/simulations`; GET `/simulations/:id` | Input/output schemas, list/delete saved runs, presets and metric definitions. |
| S-18 analytics/audit | AuditEvent, Transfer, ConsumptionRecord | GET `/audit-events` | Analytics aggregations, CSV/export, forecast accuracy and counterfactual metric definitions. |
| S-19 admin | User, Role, UserRole, FacilityMembership, StockPolicy | Facility/medicine writes as above | User/role/config CRUD, provider health, seed reset API and associated permissions. |
| S-20 notifications | No notification entity specified | None | Notification storage, querying, read state, actions and permissions. |
| S-ERR error pages | None required | Shared API error shape | Disclosure policy for 403 vs 404. |

## Safe baseline pending decisions

- Preserve physical and blocked bucket definitions and append-only ledger; no unapproved stock mutation or arbitrary state change. Approval checks requester separation, stock and reservations transactionally. Dedicated API operations are listed in `API_CONTRACTS.md`, but their complete transition table is not yet established.
- ETA is preparation + loading/handling + travel + receiving; deadline is predicted stockout minus safety buffer. Missing required values yield UNKNOWN. Cost is configured fixed + road-distance + handling + special handling + cold-chain, with currency-safe arithmetic. Haversine is straight-line only; routing data and fallbacks carry provenance.
- Emergency scores use configured factors, not AI-derived criticality. Forecast and expiry are estimates with coverage, clock and assumptions. Recommendation quantities are server-calculated and subject to hard constraints. AI only explains structured facts; simulation cannot mutate inventory.
- UI details without supporting contracts are design proposals, not implemented features. Existing DTOs are incomplete in places; use no invented fields to make screens appear complete.

## Phase 1 readiness checklist

- [ ] Owner approves C01–C06 and C16–C18: permission matrix, state machine, reservation allocation, ledger and idempotency, receipt/discrepancy and cancellation.
- [ ] Owner approves forecast boundary, inbound eligibility, facility timezone, expiry and shelf-life policies; cost, priority and ranking configuration and null handling (C07–C14, C19, C22).
- [ ] Codex lead documents approved shared schema, DTOs, endpoint payloads, role/scope policy and acceptance criteria; all affected 0A/0B claims are reconciled.
- [ ] Agree five-day vertical slice, deferrals, staff, credentials and environment; decide ID format, Auth.js provider, clock and reset policy.
- [ ] Define reproducible synthetic fixtures and expected values; add tests in the appropriate implementation phase for the audit coverage gaps.
- [ ] Provision Neon and deployment configuration securely; select versions and migration approach.
- [ ] Review and approve the reconciled documentation before starting dependent implementation.

**Phase 1 readiness: blocked.** Critical contradictions and approval decisions remain; no application behavior has been tested.
