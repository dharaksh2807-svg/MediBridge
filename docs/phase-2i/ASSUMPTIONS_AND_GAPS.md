# Phase 2I — Assumptions, Known Limitations & Unresolved Ambiguities

## 1. Documented Assumptions

1. **Fixed deterministic clock:** All time-sensitive fixtures use `FIXED_TEST_AS_OF = "2026-12-06T00:00:00.000Z"` and `FIXED_TEST_TIMEZONE = "Asia/Kolkata"` (`FIXED_TEST_LOCAL_DATE = "2026-12-06"`), matching `SCENARIO_AS_OF` in Phase 1 `tests/fixtures/EXPECTED_OUTPUTS.md`.
2. **Exclusive calendar-day difference in `EF-04`:** `EF-04-SHELF-LIFE-DEMAND-CAP` (`floor(11 * 2.5) = 27`) uses the exclusive calendar-day difference convention currently implemented in `tests/fixtures/scenario-verifier.ts`, and cross-references `AMB-06` in its boundary conditions so it is updated if inclusive day counting is ratified.
3. **Synthetic data only:** All UUIDs, batch numbers, quantities, and consumption series are 100% synthetic with zero patient data.

## 2. Unresolved Business-Rule Ambiguities (Expected Results Withheld)

| ID | Fixture | Gap Summary |
|---|---|---|
| `AMB-01` | `SF-03` | Stockout zero-crossing (`<= 0` vs `< 0`) and timestamp convention (UTC midnight vs facility-local end-of-day). |
| `AMB-02` | `SF-02` | Exponential smoothing initial window size `k`, default `alpha`, default rolling window `n`, and `SUFFICIENT`/`LIMITED`/`INSUFFICIENT` coverage cutoffs. |
| `AMB-03` | `SF-04` | Fractional ADU rounding (float with epsilon vs integer) and post-stockout zero-clamping vs negative backlog carry. |
| `AMB-04` | `SS-03` | Day-0 (`asOf`) vs Day-1 breach timestamp when `initialUsable < safetyStockQuantity`, and `safetyStockQuantity === 0` behavior. |
| `AMB-06` | `EF-06` | Inclusive (`expiryDate - date + 1`) vs exclusive (`expiryDate - date`) calendar-day count for `daysUntilExpiry` and `remainingShelfLifeDaysAtArrival`, plus cross-timezone arrival rule. |
| `AMB-07` | `DS-04` | Default demand-surge recent/baseline windows, surge threshold (`1.5x` vs `2.0x`), `[0, 1]` normalization curve, and `baselineAdu === 0` (`recent > 0`) fallback. |
| `AMB-08` | `EP-04` | Authoritative `UrgencyTier` cutoffs, default weights `(w1..w4)`, criticality-to-`[0,1]` mapping, and missing-factor score rule (re-normalize vs `null`). |
| `AMB-09` / `AMB-10` | `IN-05` | Scheduling of `null`/overdue confirmed inbound ETAs in daily projection (`AMB-09`) and whether inbound transfer `batchExpirySnapshot` participates in mid-horizon expiry (`AMB-10`). |
| `AMB-11` | `MD-02` | `ForecastDTO.averageDailyUsage` is non-nullable `number` in `src/contracts/dto.ts`, while `0 / 0` valid observations is undefined. |

## 3. Known Limitations

- `vitest`, `tsc`, `eslint`, and `next build` could not be executed in the offline delivery sandbox (missing `node_modules`).
- Phase 2 pure domain modules (`2F`, `2G`, `2H`) are not yet merged on `main`, so core algorithm fixtures cannot yet assert against production `2F`/`2G`/`2H` implementations.
- Proposed contract change (not applied): Codex Lead should decide under `AMB-11` whether `ForecastDTO.averageDailyUsage` stays `number` (returning `0` with `dataQuality: "INSUFFICIENT"`) or widens to `number | null`.
