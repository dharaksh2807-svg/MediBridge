# Phase 2I — Dependencies & Conflict Report

## 1. Runtime & Package Dependencies

- **New npm dependencies added:** **None** (`package.json` and `package-lock.json` are untouched).
- **Existing repo devDependencies used:** `vitest` (`5.1.2`), `typescript` (`6.0.3`), `zod` (`4.6.7`, transitive via `src/domain/inventory/quantities.ts`).

## 2. Internal Repository Dependencies

| Phase 2I File | Internal Import | Type / Runtime | Risk if Upstream Changes |
|---|---|---|---|
| `tests/fixtures/core-algorithms/types.ts` | `../../../src/contracts/dto` | Type-only | Breaks `tsc` if `ForecastDTO`, `MedicineDTO`, `RecommendationDTO`, `RouteDTO`, `TransportEstimateDTO`, or `CostEstimateDTO` union types are renamed. |
| `tests/fixtures/core-algorithms/types.ts` | `../../../src/contracts/transfers` | Type-only | Breaks `tsc` if `TransferStatus` enum values change. |
| `tests/fixtures/core-algorithms/core-algorithm-fixtures.test.ts` | `../../../src/domain/inventory/quantities` | Runtime | Fails test if Phase 1 `usableQuantity()` or `inTransitQuantity()` signature or behavior regresses. |

## 3. Parallel Phase 2 Conflict Analysis

| Other Phase 2 Task | Overlap / Potential Conflict | Mitigation |
|---|---|---|
| `2A` (Backend APIs) | None on `tests/fixtures/core-algorithms/**`. Potential conflict on `docs/TEST_PLAN.md` if `2A` also appends sections. | Append-only Section 9 in `docs/TEST_PLAN.md`; inspect `git diff` before committing. |
| `2B`–`2E` (UI tasks) | Zero file overlap. | None required. |
| `2F` (Forecasting) | No file overlap. Interface alignment required on `AMB-01`, `AMB-02`, `AMB-03`, `AMB-04`, `AMB-07`, `AMB-11`. | Ratify ambiguities before `2F` wires deterministic assertions to `AMBIGUOUS_CORE_FIXTURES`. |
| `2G` (FEFO) | No file overlap. Interface alignment required on `AMB-06` (inclusive vs exclusive day count). | Ratify `AMB-06` in `docs/IMPLEMENTATION_CONTRACT.md`. |
| `2H` (Emergency) | No file overlap. Interface alignment required on `AMB-08` (tier cutoffs, weights, missing-factor scoring). | Ratify `AMB-08` in `docs/IMPLEMENTATION_CONTRACT.md`. |

## 4. Shared Files That Must NOT Be Overwritten

- `docs/ARCHITECTURE.md` (existing Phase 0A/1 architecture doc — place Phase 2I handoff doc at `docs/phase-2i/ARCHITECTURE.md`).
- `docs/ALGORITHMS.md`, `docs/IMPLEMENTATION_CONTRACT.md`, `prisma/schema.prisma`, `src/contracts/**`, `package.json`.
- Existing Phase 1 fixtures under `tests/fixtures/` (`scenarios.ts`, `scenario-verifier.ts`, `scenarios.test.ts`, `synthetic-dataset.ts`, `EXPECTED_OUTPUTS.md`).
