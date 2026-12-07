# Phase 2I — Integration Guide

## 1. Integrating Into MediBridge `main`

1. Extract `MediBridge_Phase2_2I_Regression_Fixtures_v1.zip` into a temporary staging folder (never directly on top of `~/Projects/MediBridge`).
2. Create branch `gemini/phase-2i-tests` from the latest `origin/main` (or your Phase 2 integration base).
3. Copy `tests/fixtures/core-algorithms/` into `~/Projects/MediBridge/tests/fixtures/core-algorithms/` (100% new files; zero conflicts).
4. Copy the Phase 2I handoff docs (`IMPLEMENTATION.md`, `ARCHITECTURE.md`, `DEPENDENCIES.md`, `FILE_MANIFEST.md`, `TEST_REPORT.md`, `INTEGRATION_GUIDE.md`, `ASSUMPTIONS_AND_GAPS.md`, `TERMINAL_COMMANDS.md`) into `~/Projects/MediBridge/docs/phase-2i/` so existing root `docs/ARCHITECTURE.md` and root `README.md` are **never** overwritten.
5. Deliberately review `diff -u docs/TEST_PLAN.md <staged>/docs/TEST_PLAN.md` before updating `docs/TEST_PLAN.md` (Section 9 is append-only; Sections 1–8 are unchanged).
6. Run `npm run typecheck`, `npm run test`, `npm run lint`, and `npm run build` locally.

## 2. Wiring Parallel Phase 2 Modules to Phase 2I Fixtures

Once `2F`, `2G`, `2H`, and `2A` merge, each workstream should import from `tests/fixtures/core-algorithms/index.ts` in its own `tests/unit/<module>/*.test.ts`:

- **2F (Forecasting):** Iterate over `STOCKOUT_FORECASTING_FIXTURES`, `SAFETY_STOCK_BREACH_FIXTURES`, `DEMAND_SURGE_FIXTURES`, `INCOMING_SUPPLY_FIXTURES`, and `MISSING_INCOMPLETE_DATA_FIXTURES` where `fixture.status === "DETERMINISTIC"`.
- **2G (FEFO):** Iterate over `EXPIRY_FEFO_FIXTURES` where `fixture.status === "DETERMINISTIC"`.
- **2H (Emergency Prioritisation):** Iterate over `EMERGENCY_PRIORITY_FIXTURES` where `fixture.status === "DETERMINISTIC"`.
- **2A (Backend APIs):** Wire `OP-01`..`OP-05` into `tests/integration/` against Neon test database / Prisma transactions.

## 3. Converting Ambiguous Fixtures (`AMB-01`–`AMB-11`)

After Project Owner / Codex Lead ratifies any ambiguity in `docs/IMPLEMENTATION_CONTRACT.md`, flip the corresponding fixture's `status` from `"AMBIGUOUS_BUSINESS_RULE"` to `"DETERMINISTIC"`, populate `expected`, remove `ambiguity`, and re-run `npm run test`.
