# Phase 4A — Transfer lifecycle contract proposal

**Status:** Resolved by owner approval on December 7, 2026: retain the binding
lifecycle, including atomic RESERVED approval, COMPLETED full receipt and EXCEPTION.
Implementation, additive APIs, verification, commit and push are authorized.
The historical proposal below does not amend the binding lifecycle. Approved
additive implementation decisions are recorded in `PHASE_4A_BACKEND.md`.
**Task:** PHASE-4A — Transfer workflow and inventory transactions.
**Branch:** `codex/phase-4a-transfer-lifecycle`.
**Baseline:** `a5c43d6598295184bbcb05e0b22b496b16266c9f`.

## Decision required before implementation

The Phase 4A request lists `APPROVED` and `RECEIVED` as states. The approved
`IMPLEMENTATION_CONTRACT.md` section 4 explicitly prohibits a separate `APPROVED`
state: approval must reserve inventory atomically and enter `RESERVED`. Section
4.4 completes a transfer when all dispatched units are accounted for as good or
damaged receipts. It also requires an exception workflow for missing units.

The current Prisma enum and `src/contracts/transfers.ts` match the binding
contract: neither includes `APPROVED` or `RECEIVED`; both include `EXCEPTION`.
`AGENTS.md` requires stopping and proposing a correction when an inconsistency
is found. No implementation or shared-contract changes have been made.

## Recommended resolution

Retain the binding lifecycle:

`PROPOSED -> PENDING_APPROVAL -> RESERVED -> DISPATCHED -> IN_TRANSIT -> PARTIALLY_RECEIVED -> COMPLETED`

- Approval and reservation are one atomic transaction, with approval identity,
  timestamp and audit evidence; there is no separately persisted `APPROVED` state.
- A verified full receipt completes the transfer directly. Partial deliveries
  remain `PARTIALLY_RECEIVED` until fully accounted for. There is no separately
  persisted `RECEIVED` state.
- Rejection is from `PENDING_APPROVAL`; cancellation is restricted to the
  pre-dispatch states and releases any reservations atomically.
- Preserve `EXCEPTION` and the close-exception operation for missing dispatched
  units. Missing units never become recipient physical stock.

The alternative is an explicit owner amendment adding persisted `APPROVED` and
`RECEIVED` states. Their transaction boundaries, transition permissions and
effects on inbound accounting must be specified and approved before changing
the enum, shared DTOs or binding documents.

## Additive API work to document before shared-contract edits

Once the lifecycle decision is resolved, the Codex lead will record approval of
concrete request/response schemas and permissions before editing shared contracts:

- Implement the existing proposal, submit, approve, reject, dispatch, receive,
  cancel, close-exception, list and detail contracts.
- Add a dedicated action for `DISPATCHED -> IN_TRANSIT`; the current API catalogue
  does not provide one. Proposed authority: the donor dispatch roles.
- Add a reservation-extension action implementing section 4.2. Proposed authority:
  donor facility manager or platform admin, with a mandatory reason, future expiry
  and idempotency key; retain the state as `RESERVED`.
- Dispatch derives quantities exclusively from persisted reserved allocations.
  Receipt validates per-line good/damaged quantities against locked outstanding
  shipment balances. All mutation schemas reject client authority/stock overrides.

## Implementation and verification scope after resolution

Use the existing transaction/idempotency helpers, PostgreSQL row locks and injected
clock. Enforce facility scope and separation of duties; recheck stock, FEFO,
safety policy and eligibility inside approval transactions. Write ledger, transfer
events and audit events atomically. Test all allowed and rejected transitions,
partial and damaged receipts, cancellation releases, insufficient/stale stock,
concurrent reservations, duplicate dispatch/receipt, expiry mismatch, reservation
expiry, exception closure, rollback and authorization.

Run lint, typecheck, build and the full backend suite using the existing disposable
PostgreSQL integration runner. No UI changes are in scope. Tests have not been run
at this proposal checkpoint; implementation is awaiting the lifecycle decision.
