# Phase 4A — Backend transfer implementation contract

## Authority and decisions

On December 7, 2026 the owner explicitly resolved the Phase 4A state-list conflict
in favor of the existing binding lifecycle. Approval enters RESERVED atomically;
full verified receipt enters COMPLETED; EXCEPTION remains. No APPROVED or RECEIVED
transfer states are introduced. `IMPLEMENTATION_CONTRACT.md` is unchanged.

Before implementation, the Codex lead approves these additive schemas and API
details under the requested Phase 4A scope. All quantities are integer base units;
dates use the injected scenario clock. These APIs expose synthetic operations.

## Requests and transitions

All routes use `/api/v1`, Auth.js, strict Zod validation, existing success/error
envelopes and `Cache-Control: no-store`. All mutations require a body
`idempotencyKey`. Optional `note` fields are supported; `reason` is required for
proposal, reject, cancel, extension and exception closure. Other actions record a
server action description if no note/reason is supplied. Optional nonnegative
`expectedVersion` rejects stale mutations with `409 CONCURRENT_MODIFICATION`;
exact idempotent retries return the current entity.

| Route | Body beyond idempotency/version | Result / authority |
| --- | --- | --- |
| POST /transfers | Existing proposal schema including reason | PROPOSED; donor/recipient manager or inventory officer, or admin |
| POST /transfers/:id/submit | Optional note/reason | PROPOSED -> PENDING_APPROVAL; proposal roles |
| POST /transfers/:id/approve | approvedQuantity, optional note/reason | PENDING_APPROVAL -> RESERVED; different donor manager or admin |
| POST /transfers/:id/reject | reason | PENDING_APPROVAL -> REJECTED; same separation as approve |
| POST /transfers/:id/cancel | reason | Pre-dispatch -> CANCELLED; binding cancellation authority |
| POST /transfers/:id/dispatch | Optional note/reason | RESERVED -> DISPATCHED; donor dispatch roles; no client allocations, quantities or timestamps |
| POST /transfers/:id/in-transit | Optional note/reason | DISPATCHED -> IN_TRANSIT; donor dispatch roles |
| POST /transfers/:id/extend-reservation | reservationExpiresAt, reason | RESERVED -> RESERVED; donor manager/admin; strictly later than current expiry and now |
| POST /transfers/:id/receive | receiptReference, verified: true, batchReceipts: [{ transferLineBatchId, goodQuantity, damagedQuantity }], optional note/reason | Dispatched states -> PARTIALLY_RECEIVED or COMPLETED; recipient receipt roles |
| POST /transfers/:id/close-exception | reason, discrepancies: [{ transferLineBatchId, quantity }] | Dispatched states -> EXCEPTION; manager/logistics of either facility or admin |

Extension explicitly overrides the initial expiry deadline; it neither creates
stock nor extends batch shelf life. Dispatch rechecks expiry, quality, storage and
allocation balances. No implicit renewal. Receipt/exception sources are DISPATCHED,
IN_TRANSIT and PARTIALLY_RECEIVED; partial delivery is optional for full shipments.

Receipt requires a nonempty, per-transfer unique delivery reference (1–128
characters) and the recipient operator's explicit verification attestation.
Add nullable `TransferEvent.receiptReference` and unique `(transferId,
receiptReference)` to enforce delivery identity independently of request keys.
A reference submitted under a new key returns `409 DUPLICATE_RECEIPT`.
Duplicate line IDs, zero-total lines and quantities exceeding outstanding units
are rejected. Good and damaged units enter physical stock; damaged units also
enter quarantine. Expired arrivals cannot be accepted as usable receipts.

Exception closure requires submitted discrepancy lines to match *all* current
outstanding dispatched quantities exactly. The server derives actual deltas;
missing units never enter recipient stock. The terminal state is EXCEPTION.

## Reads, accounting and safety

GET /transfers supports facilityId, status, page and pageSize. GET /transfers/:id
returns the baseline TransferDTO plus version, actors, reservation/approval dates,
shipment lines, good/damaged/discrepancy and in-transit totals, and events.
Only donor/recipient members or admin can read a transfer. Foreign raw batch IDs
are redacted; shipment snapshots and receipt line IDs are visible to both parties.
Internal ledger/audit stays scoped.

Proposal quantity is validated against fresh server-derived eligibility. Approval
re-evaluates FEFO, safety stock projections, recipient need, shelf life, storage
and transport from persisted inputs under locks. Missing required policy/evidence
fails closed. Donor insufficient-demand fallback remains per the binding contract;
missing recipient shelf-life policy requires review. Allocation decisions for the
same medicine are serialized to prevent concurrent recipient-need double counting.
Donor batches are locked in stable UUID order and balances re-read after locks.

Dispatch consumes the entire stored reservation exactly once. Receipt locks the
transfer and recipient batch identities/rows before updating shipment counters,
inventory, ledger and events. Every action has a TransferEvent and an AuditEvent
for each participating facility in the same transaction. Reject has no reservation
to release; RESERVED cancellation releases all linked reservations atomically.

## Verification and completion

- **Branch / Base / WIP Checkpoint:** `codex/phase-4a-transfer-lifecycle` atop `a5c43d6598295184bbcb05e0b22b496b16266c9f` (resumed from WIP checkpoint `cd539782240dc204d7faa08933b1c2dfbc8af786`; completion commit recorded at branch HEAD).
- **Schema & Migration Status:** `prisma validate` passes; all three migrations (`20261206000000_foundation`, `20261207000000_catalogue_identity`, `20261207010000_transfer_receipt_reference`) apply cleanly in disposable `medibridge_test_*` PostgreSQL schemas and clean up via `DROP SCHEMA ... CASCADE`. Shared/production databases were not mutated.
- **Resolved Integration & Seeding Defects:**
  - `scripts/seed/run.ts`: Added `createManyChunked` (`SEED_CREATE_CHUNK_SIZE = 2000`) for both `consumptionRecords` and `inventoryLedgerEntries` (initial and additive paths) with `maxWait: 10000`, keeping each query under PostgreSQL/Prisma bind-parameter limits, eliminating `pg` concurrent `client.query()` warnings, and reducing disposable seeding to ~7s. Updated `tests/fixtures/scenarios.test.ts` to assert exact chunk counts and total inserted rows across all 24 tables.
  - `src/server/services/intelligence.ts` & `src/server/services/transfers.ts`: Scoped `evaluate()` intelligence and route reads to `[donorFacilityId, recipientFacilityId]` via `internal.facilityIds`, and replaced the 3-query `load()` pre-check in `transitionTransfer` with a 1-query facility-scope read.
  - `scripts/test-integration.ts`, `tests/integration/transfers.test.ts`, & `tests/integration/transfers-http.test.ts`: Disconnected `seedDb` immediately after seeding, added Vitest file/filter forwarding, raised integration timeouts (`--testTimeout=120000`, `--hookTimeout=60000`, `240000ms` for `transfers-http.test.ts` test 2, `360000ms` for `transfers.test.ts` test 26), added `maxWait: 10000` to `fixture()`, parallelized `reconcile`/`noEffects` read queries, and added an explicit delayed-dispatch ETA shift and post-arrival shelf-life rejection (`422 BATCH_INELIGIBLE`) test.
- **Verification Results (after final `src/` edits, 0 unintended integration skips):**
  - `npm run db:validate`, `npm run typecheck`, `npm run lint`, and `npm run build` pass cleanly.
  - `npm run test`: **31 passed | 8 gated-skipped (39 files)**; **412 passed | 69 gated-skipped (481 tests)** (only the 8 DB/HTTP integration files gated on `TEST_DATABASE_URL` / `TEST_AUTH_BASE_URL` are skipped outside `test:integration`).
  - Disposable PostgreSQL + HTTP integration suites (across targeted runs without resetting `src/`):
    - Full runner diagnostic (`task-254`, prior to raising `transfers-http` test 2 timeout and fixing the `transfers.test.ts` delayed-dispatch fixture): **38/39 files / 455 tests passed**, including `tests/fixtures/scenarios.test.ts` (17/17), all 30 unit files (395/395), `tests/integration/auth-http.test.ts` (7/7), `tests/integration/core-http.test.ts` (2/2), `tests/integration/core.test.ts` (15/15), `tests/integration/database.test.ts` (4/4), `tests/integration/intelligence.test.ts` (9/9), and `tests/integration/redistribution.test.ts` (4/4).
    - Affected transfer suites (`task-296`): `tests/unit/transfers.test.ts` (**22/22 passed**, 12ms) and `tests/integration/transfers.test.ts` (**26/26 passed**, 1,647.5s).
    - HTTP transfer endpoints (`task-320`, after updating test 2 timeout to `240000ms`): `tests/integration/transfers-http.test.ts` (**2/2 passed**, 208.3s).
- **Remaining Limitations:**
  - `scripts/test-integration.ts` requires `DIRECT_URL` (unpooled) so startup `options=-c search_path=<schema>` isolates raw `$queryRaw` queries cleanly (Neon's PgBouncer pooler rejects startup `options`). Over remote WAN latency (~211–269ms/query on `DIRECT_URL`), sequential multi-step tests take ~25–30 minutes for the full 39-file integration run.
  - Live-environment migration deployment (`npm run db:migrate`) and Phase 4B–4F UI wiring remain outside Phase 4A scope.
  - `lockMedicineStock` serializes transfer mutations per `medicineId` across facilities, prioritizing strict recipient-need consistency over cross-corridor concurrency on the same medicine.
