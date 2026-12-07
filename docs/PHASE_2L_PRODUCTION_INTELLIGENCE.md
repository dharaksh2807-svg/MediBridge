# Phase 2L production intelligence wiring

## Scope and checkpoint

Phase 2L resolves C-01's production data-path gap from checkpoint `3f88e45a02351f7e97533d1c653cad26b5372ca0` on `codex/phase-2k-remediation`.

The corrected forecasting, expiry and emergency algorithms are reused without modification. This implementation adds application-service loading, read models, protected APIs and frontend connections. The database schema and migrations are unchanged. Phase 3A–3F implementation and Phase 4 work are outside this change.

## Production pipeline

`getIntelligenceSnapshot` performs facility-scope checks before database access and reads facilities, medicines, batches, stock policies, consumption and inbound commitments through the existing repeatable-read transaction helper. A single injected clock value applies throughout each response.

The forecast input contains actual persisted batch IDs, expiry DATE values, quality status, received timestamps and authoritative usable quantities from the existing `batchDTO` and inventory bucket validator. Physical, reserved, quarantined and expired buckets are returned separately. Every batch-aware engine call receives the persisted facility timezone. No scalar-only forecast path is used by these production services.

Historical observations come from PostgreSQL consumption records over a 90-day local-date window. The forecasting module retains responsibility for aggregation, missing dates, future-date exclusion, coverage, smoothing and projection. Missing history is identified explicitly and is never zero-filled as observed consumption.

Safety stock, forecast horizon, delivery buffer, service dependency and medicine criticality come from persisted policy and catalogue records. A facility-specific criticality override takes precedence over the medicine configuration. Missing stock policies and inactive targets return explicit unavailable records. Detail requests for such pairs return `422 INTELLIGENCE_UNAVAILABLE`.

The expiry engine receives the same batches, facility-local as-of date and forecast demand, quality and assumptions. The emergency engine consumes the calculated forecast and receives `predictedStockoutIncludesConfirmedReplenishment: true`. The domain comparator supplies canonical emergency queue order, which the frontend preserves using the server rank.

## Shared inbound source

`getConfirmedInboundRemaining` is the common loader for forecasting, the incoming-supply schedule and emergency coverage.

- RESERVED transfer lines contribute allocated units. Dispatched/in-transit/partially received lines contribute dispatched units less good receipts, damaged receipts and discrepancies.
- APPROVED/ORDERED purchase-order lines contribute ordered units less received units.
- Proposed/pending transfers and draft/submitted orders are displayed separately and are excluded from confirmed supply.
- A confirmed receipt with an ETA is passed to forecasting exactly once. Overdue unreceived supply is passed with its original ETA so the corrected domain engine excludes it. Undated commitments remain visible with a null ETA and an explicit uncertainty flag.
- Transfer batch expiry comes from the shipment snapshot. Purchase-order batch expiry is unknown before receipt and remains explicitly unknown.
- Inbound supply never increases physical on-hand. The separately reported in-transit quantity includes dispatched transfer units, and excludes reservations and purchase orders.
- Missing transfer allocations produce an explicit data-quality flag and provide no invented coverage.

## API contract and permissions

The Codex lead approves the additive intelligence read-model contract in `src/contracts/intelligence.ts` for this owner-authorized integration. Existing frontend type paths re-export that contract. Existing canonical `ForecastDTO` fields remain present in stockout list responses and within detail responses.

| Endpoint | Response and behavior |
| --- | --- |
| `GET /api/v1/intelligence/stockout` | `{ data, asOf, unavailable }`. Each row includes the canonical forecast and the existing stockout presentation model. |
| `GET /api/v1/intelligence/stockout/:facilityId/:medicineId` | Standard success envelope containing charts, both forecast-method variants and the exact loaded inputs and domain outputs in `calculation`. |
| `GET /api/v1/intelligence/expiry` | Standard success envelope containing calculated batch/FEFO rows, horizon summaries and explicit unavailable pairs. |
| `GET /api/v1/intelligence/emergency` | Standard success envelope containing the domain-ranked emergency queue, exact score contributions and uncertainty flags. |
| `POST /api/v1/intelligence/recalculate` | Synchronous recomputation from a fresh consistent snapshot. Returns completion time, calculated count and unavailable pairs. Operational tables are not mutated. |

List queries accept an optional UUID facility and medicine. Stockout and emergency queries accept a bounded integer `horizonDays` from 1 to 90, with the persisted policy horizon used when omitted. Their priority enums match their respective stockout/emergency presentation tiers. Expiry accepts integer `withinDays` from 0 to 365. Unknown fields, invalid UUIDs, invalid ranges and duplicate query parameters are rejected server-side.

All routes use the existing Auth.js endpoint wrapper. Unauthenticated access returns 401. Explicit foreign-facility requests return 403 before inventory loading. Omitted facility filters cover active membership IDs, or platform-wide scope for PLATFORM_ADMIN. Empty membership sets fail closed. Scoped authenticated roles may read intelligence. Recalculation requires FACILITY_MANAGER or PLATFORM_ADMIN and preserves facility scope. The endpoint wrapper enforces same-origin JSON for POST and no-store response headers.

## Frontend integration and preview boundaries

Stockout, expiry and emergency production screens use these database-backed APIs. The stockout page no longer constructs initial mock intelligence from facility catalogue IDs. Production clients disable fixture fallback and reject unavailable endpoints, network failures and malformed responses. An outage produces an error state instead of substituting preview inventory or forecasts.

The existing screen layouts, filters, tables and charts are preserved. Batch valuation and arrival need can be null and display as unavailable. The incoming schedule preserves null ETAs. Database-backed classifications are labeled estimates derived from persisted synthetic records. Facility criticality overrides are displayed explicitly, and expiry-driven stockout timing uses the engine's predicted day count. Batches beyond the 60-day window carry a separate `BEYOND_60D` label.

The isolated mock modules remain for existing fixture/rendering tests and explicit preview compatibility. Their tests and assertions are preserved. The executive dashboard's older fixture-based overview is retained outside the three production intelligence screens and now has an explicit fixture-preview banner. Its transfer/procurement overview is not promoted to a calculated production result by this change. Broader executive/facility preview conversion remains separate integration work.

## Explicit missing-data assumptions

- No batch unit-cost field exists in the current schema. Wastage valuation is unavailable, with null cost fields and INCOMPLETE provenance. Supplier prices are not substituted for batch acquisition values.
- Recipient matching, arrival need, donor transport feasibility and cost estimates are unavailable in these intelligence responses. Recipient/donor candidate lists are empty and arrival need is null. The response requests human review and does not invent a transfer quantity or route.
- The schema has a service dependency score but no therapeutic-substitute availability field. Emergency calculation conservatively applies no substitute mitigation and emits `THERAPEUTIC_SUBSTITUTE_UNRECORDED_NO_MITIGATION`. This is an explicit calculation assumption, not a verified clinical availability claim.
- Unknown PO batch expiry and missing inbound ETAs are flagged. Unknown expiry is not invented or treated as a verified long shelf life.
- Local expiry follows the approved inclusive policy. A batch remains usable on its facility-local expiry date and is excluded after that date. The production adapters do not change those domain rules.

## C-01 resolution evidence

The new PostgreSQL regression fixture has an expiring batch with physical 80, reserved 10 and quarantined 20, giving 50 usable units. Separate fully quarantined, expired and unreleased batches contribute no usable stock. Fourteen persisted daily observations give demand 2 per day. The facility is persisted with `Asia/Kolkata` timezone.

Through `getIntelligenceCalculation`, the corrected projector consumes 6 units during Days 1–3, expires the remaining 44 on Day 4 and predicts Day 4 stockout. The authenticated production detail API returns the same loaded input and exact authoritative engine result, including the 44-unit expiry loss. Stockout, expiry and emergency list responses are checked against their corresponding engine outputs.

The suite also covers partial inbound accounting, overdue and undated replenishment, inbound exclusion from on-hand, missing history, missing policy, scoped access, unauthenticated requests, query validation, local expiry-day midnight and read-only recalculation.

## Verification results

Existing tests, assertions and timeouts are preserved. No skipped test is counted as passed.

The first integration attempt failed the new fixture setup because five test medicines shared one normalized medicine identity. It reported 244 passed and nine skipped. Each fixture medicine now has a unique identity.

The second attempt reported 250 passed and three failed. The new recalculation test used the DEMO-B manager for a DEMO-A request and correctly received 403. It now uses the seeded A/F manager and retains its foreign-facility denial assertion. The existing seed-integrity test also exposed raw fixture rows that remained after the intelligence suite. The suite now removes only its own UUIDs before later tests. No ledger or audit rows are deleted by this cleanup. The third failure was the existing platform-admin HTTP test exceeding its original 60-second limit. Its timeout and assertions were preserved.

The following full run passed all 253 tests with zero skips, including seed integrity and platform-admin authentication, in 271.38 seconds. Final verification also covers the last additive beyond-60-day response label.

| Exact command | Result |
| --- | --- |
| `npm test` | 216 passed and 37 skipped. The ordinary shell does not opt into disposable PostgreSQL or the test HTTP server. |
| `npm run test:integration` | Exit 0. All 26 files and all 253 tests passed with zero skips in 223.71 seconds. The disposable schema was removed. |
| `npm run typecheck` | Passed Prisma generation, Next route type generation and TypeScript checking. |
| `npm run lint` | Passed with no reported errors or warnings. |
| `npm run build` | Passed the optimized production build with all five intelligence routes. |
| `git diff --check` | Passed. |

The 37 ordinary-run skips comprise 19 existing database cases, nine existing HTTP cases and the nine new intelligence database/HTTP cases. The integration command enables them with an isolated `TEST_DATABASE_URL` and local `TEST_AUTH_BASE_URL`.

The integration runner creates and migrates a disposable schema, seeds synthetic data, starts the optimized production application, enables the database/HTTP suites and removes the schema after the run. Application/public inventory is not used for mutation tests.

## Readiness

The PostgreSQL-to-engine and authenticated production HTTP evidence closes C-01. The scoped production intelligence paths are ready for Phase 2 integration review with all required checks passing. Wider Phase 2 acceptance remains qualified by the explicitly retained executive/facility previews and unavailable transport, recipient matching and valuation fields. The legacy dashboard aggregation status describes that overview and does not represent availability of the new intelligence APIs.

Therapeutic-substitute availability remains an explicit conservative calculation assumption because the current schema does not record it. The build retains the pre-existing external lockfile warning, and the database driver retains its SSL-mode and concurrent-query deprecation warnings.

The branch is not merged into main. The completion report records the verified commit and push result.

## Changed-file manifest

### Created

- `docs/PHASE_2L_PRODUCTION_INTELLIGENCE.md`
- `src/app/api/v1/intelligence/emergency/route.ts`
- `src/app/api/v1/intelligence/expiry/route.ts`
- `src/app/api/v1/intelligence/recalculate/route.ts`
- `src/app/api/v1/intelligence/stockout/[facilityId]/[medicineId]/route.ts`
- `src/app/api/v1/intelligence/stockout/route.ts`
- `src/contracts/intelligence.ts`
- `src/server/services/inbound.ts`
- `src/server/services/intelligence-views.ts`
- `src/server/services/intelligence.ts`
- `tests/integration/intelligence.test.ts`
- `tests/unit/production-intelligence.test.ts`

### Modified

- `docs/API_CONTRACTS.md`
- `docs/PHASE_2K_REMEDIATION.md`
- `src/app/(dashboard)/intelligence/emergency/page.tsx`
- `src/app/(dashboard)/intelligence/expiry/page.tsx`
- `src/app/(dashboard)/intelligence/stockout/page.tsx`
- `src/components/dashboard/executive-dashboard.tsx`
- `src/components/intelligence/api-client.ts`
- `src/components/intelligence/emergency-workspace.tsx`
- `src/components/intelligence/expiry-workspace.tsx`
- `src/components/intelligence/stockout/api-client.ts`
- `src/components/intelligence/stockout/stockout-dashboard.tsx`
- `src/components/intelligence/stockout/stockout-prediction-detail.tsx`
- `src/components/intelligence/stockout/stockout-risk-table.tsx`
- `src/components/intelligence/stockout/types.ts`
- `src/components/intelligence/types.ts`
