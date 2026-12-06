# MediBridge — Test Plan

> Phase 0D: `IMPLEMENTATION_CONTRACT.md` is binding where earlier draft text conflicts. Phase 0C.3 verification was skipped by owner choice; see `PHASE_1_READINESS.md`.

## 1. Testing objectives

Verify deterministic calculations, inventory integrity, permission enforcement, valid workflow transitions, API contracts and browser usability. All test data must be synthetic.

## 2. Test layers

### Unit tests
Pure domain functions:
- usable inventory calculation;
- rolling average/exponential smoothing;
- projected stockout and safety-stock breach;
- FEFO and expiry exposure;
- emergency scoring;
- Haversine distance;
- route provenance/fallback;
- ETA and deadline;
- transport cost;
- donor eligibility and ranking;
- procurement quantity;
- simulation isolation.

### Integration tests
- Prisma repositories and API routes.
- Inventory receipt/consumption/adjustment.
- Reservation/release.
- Transfer approval/dispatch/partial receipt.
- Purchase order receipt.
- Audit event creation.
- RBAC and facility scoping.
- Idempotency and concurrency.

### Browser tests
- Login/logout.
- Navigation and filters.
- Dashboard and facility pages.
- Inventory and batch detail.
- Intelligence screens.
- Map and donor comparison.
- Approval and transfer timeline.
- Procurement and simulation.
- Responsive layout and error states.

## 3. Critical scenario matrix

| ID | Scenario | Expected |
|---|---|---|
| INV-01 | Receipt of valid batch | Physical quantity and ledger increase atomically |
| INV-02 | Consumption exceeds usable stock | Rejected; no balance or ledger mutation |
| INV-03 | Duplicate idempotency key | Same result or conflict; never double apply |
| INV-04 | Quarantine batch | Quarantined quantity excluded from usable stock |
| INV-05 | Expired batch | Excluded from usable stock and donor allocation |
| FC-01 | Positive stable consumption | Forecast and days of supply deterministic |
| FC-02 | Zero consumption history | No fabricated stockout date |
| FC-03 | Confirmed inbound arrives before stockout | Projection includes it on arrival date, not earlier |
| FC-04 | Safety-stock breach without stockout | Breach and stockout reported separately |
| EXP-01 | Two eligible batches | FEFO orders earliest expiry first |
| EXP-02 | Quarantined/expired batch | Not allocated |
| EM-01 | Critical medicine and imminent shortage | Higher configured priority with reason codes |
| LOG-01 | Valid coordinates | Haversine result within tolerance |
| LOG-02 | Routing provider unavailable | Simulated fallback labelled as simulated |
| LOG-03 | Missing road distance | ETA/cost feasibility unknown, not zero |
| RED-01 | Donor at safety stock | Transferable quantity zero |
| RED-02 | Multiple donors | Hard constraints applied before ranking |
| RED-03 | Cheaper donor arrives late | Rejected if deadline is mandatory |
| RED-04 | Shelf life too short at arrival | Candidate rejected |
| TR-01 | Approval by requester | Rejected when separation-of-duties policy applies |
| TR-02 | Approval | Reservation and state transition atomic |
| TR-03 | Duplicate dispatch | No second stock deduction |
| TR-04 | Partial receipt | Received quantity added; remainder stays in transit |
| TR-05 | Cancel before dispatch | Reservation released |
| PO-01 | Draft PO | Not counted as confirmed inbound |
| PO-02 | Purchase receipt | Batch and ledger receipt created |
| SIM-01 | Demand shock simulation | Outputs change; operational ledger unchanged |
| AUTH-01 | Out-of-scope facility access | 403/404 according to disclosure policy |
| AUTH-02 | Read-only auditor mutation | Forbidden |
| AUD-01 | Stock mutation | Actor, action, reason and reference audited |

## 4. Concurrency and integrity tests

- Two simultaneous transfer approvals compete for same batch; total reservation cannot exceed usable available.
- Two simultaneous dispatch attempts for same transfer; only one succeeds.
- Duplicate receipt request with same idempotency key does not duplicate recipient stock.
- Stale version update returns conflict.
- Ledger totals reconcile with batch balances after each scenario.

## 5. Acceptance gates

### Gate 1 — Foundation
- App boots.
- Prisma schema validates.
- Migration and seed succeed.
- Auth works.
- Typecheck and production build pass.

### Gate 2 — Core
- Inventory positions reconcile.
- Forecasting and expiry unit tests pass.
- RBAC blocks out-of-scope requests.

### Gate 3 — Logistics
- Route provenance is explicit.
- ETA/deadline and cost calculations pass deterministic tests.
- Donor hard constraints pass.

### Gate 4 — Operations
- Approval, reservation, dispatch, receipt and partial receipt pass.
- Audit trail exists.
- Idempotency and concurrency tests pass.

### Gate 5 — Release
- Full browser path works.
- No critical console/network errors.
- Production smoke test passes.
- Demo outputs match expected values.

## 6. Quality commands

Use actual package scripts defined by the scaffold. Expected categories:
- `npm run lint`
- `npm run typecheck`
- `npm run test`
- `npm run test:e2e` (if configured)
- `npm run build`
- `npx prisma validate`
- migration status command appropriate to configured Prisma version.

Do not report a command as passed unless it was executed and exited successfully.


## 8. Phase 0C.2 mandatory acceptance tests
Add these cases to the existing suite. They are required acceptance criteria; no tests are claimed to have run during this documentation-only phase.

- **AUTH:** Multi-role permission union remains facility-membership constrained; PLATFORM_ADMIN global; donor summaries do not expose raw batch/ledger/quarantine/audit details; out-of-scope authenticated = 403; unauthenticated = 401; PO creator cannot self-approve; PO receipt requires facility inventory authority.
- **LEDGER:** batchId required; four signed deltas; reject negative resulting buckets and reserved + quarantined + expired > physical; expiry releases reservations and clears quarantine before expiring; WRITE_OFF only from expired/quarantined; consumption + ConsumptionRecord atomic.
- **IDEMPOTENCY:** one multi-batch request can write multiple ledger rows with one request key; exact retry has no duplicate effects; same key/different request hash returns 409.
- **TRANSFER:** concurrent approvals cannot oversubscribe; stable lock order; approval immediately reserves; dispatch uses reserved allocations only; fixed scenarioAsOf controls reservation expiry; expired dispatch returns 422; cancellation releases reservation once and is blocked after dispatch.
- **RECEIPT:** partial good/damaged receipt; damaged units increase physical and quarantined equally; batch expiry mismatch returns 409; close-exception records discrepancy and removes it from confirmed inbound; good + damaged + discrepancy never exceeds dispatched.
- **REDISTRIBUTION:** donor insufficient-data fallback reason; arrival-time recipient need; already-stocked-out rescue; ADU <= 0 skips shelf-life demand cap; missing shelf-life policy requires review; cold-chain hard constraints; vehicle capacity cap; urgency tier precedes weighted score.
- **CONFIG:** UUID schema; pooled runtime/direct migration URLs; INR minor-unit calculations; fixed scenarioAsOf deterministic seeds.
