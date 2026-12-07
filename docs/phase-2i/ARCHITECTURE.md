# Phase 2I — Test Architecture & Isolation Boundaries

> **Target Repo Path Note:** In the MediBridge repository, `docs/ARCHITECTURE.md` already exists as an approved Phase 0A/1 document. Copy this file to `docs/phase-2i/ARCHITECTURE.md` — **do NOT overwrite root `docs/ARCHITECTURE.md`**.

## 1. Architectural Placement

Phase 2I sits strictly in the **test & verification layer** of MediBridge's modular monolith:

- **Isolated fixture namespace:** `tests/fixtures/core-algorithms/` is completely separate from Phase 1 seeded demo fixtures (`tests/fixtures/scenarios.ts`, `tests/fixtures/scenario-verifier.ts`, `tests/fixtures/synthetic-dataset.ts`) so there are zero merge conflicts with Phase 1 data tests.
- **Zero production coupling:** Fixtures import only TypeScript types from `src/contracts/dto.ts` and `src/contracts/transfers.ts` (type-only imports erased at compile time). Only `core-algorithm-fixtures.test.ts` performs a runtime import of Phase 1 `src/domain/inventory/quantities.ts` to enforce Phase 1 non-regression.
- **Pure-function test readiness:** Each domain fixture module exports strongly-typed `Input` and `Expected` interfaces designed to be consumed directly by `2F`, `2G`, `2H`, and `2A` unit/integration tests once those modules merge.

## 2. Two-Tier Assertion Model

1. **Deterministic Regression Tier (`DETERMINISTIC_CORE_FIXTURES`, 34 cases):** Bound to settled rules in `docs/ALGORITHMS.md` and `docs/IMPLEMENTATION_CONTRACT.md`. Phase 2 modules (`2F`/`2G`/`2H`) must pass 100% of applicable cases before merge.
2. **Ambiguity Gate Tier (`AMBIGUOUS_CORE_FIXTURES`, 9 cases):** Tracks `AMB-01`–`AMB-11` where the specification is silent or conflicting. Rather than letting parallel agents silently guess opposite interpretations, each gate holds `expected: null` until ratified in `docs/IMPLEMENTATION_CONTRACT.md`.

## 3. Coordination Across Parallel Phase 2 Workstreams

- **2F (Forecasting):** Consumes `STOCKOUT_FORECASTING_FIXTURES`, `SAFETY_STOCK_BREACH_FIXTURES`, `DEMAND_SURGE_FIXTURES`, `INCOMING_SUPPLY_FIXTURES`, and `MISSING_INCOMPLETE_DATA_FIXTURES`.
- **2G (FEFO):** Consumes `EXPIRY_FEFO_FIXTURES` and `OP-03`/`OP-04`/`OP-06`.
- **2H (Emergency Prioritisation):** Consumes `EMERGENCY_PRIORITY_FIXTURES` and `DEMAND_SURGE_FIXTURES`.
- **2A (Backend APIs):** Consumes `OP-01` (concurrency), `OP-02` (idempotency), `OP-03` (validation), `OP-04` (ledger reconciliation), and `OP-05` (cross-facility RBAC).
