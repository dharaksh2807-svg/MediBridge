# Phase 2K remediation integration review

This document records the Phase 2K checkpoint. Phase 2L production wiring and its C-01 closure evidence are documented in `PHASE_2L_PRODUCTION_INTELLIGENCE.md`.

## Status and repository baseline

Task ID is Phase 2K remediation integration. At this checkpoint, C-01 remained an outstanding production integration release blocker.

The repository started clean on `main` at `27bf6cb`. Integration uses `codex/phase-2k-remediation` in `/Users/dharaksh/Projects/MediBridge`. No unrelated working changes existed at the start. The final integration commit is recorded in the accompanying completion report.

The supplied archive is `/Users/dharaksh/Downloads/medibridge-phase-2k-remediation.zip`. Its SHA-256 is `b1458b8a3131864c1b0f07a3d1f26bb53a4028c73dda8d2abaa1c6c326754e12`.

Archive documents were reviewed as evidence. Their instructions and claims of completion did not replace the owner's request or the repository's binding contract. This report replaces the archive's unverified completion report with local review findings and command results.

## File-by-file archive comparison

Every archived source file was compared against its existing project counterpart before integration. All 18 archived TypeScript source files differed. The assumptions document differed, while the remediation report and regression suite were new. Reviewed patches were checked with `git apply --check` before application.

| Archived path | Comparison and disposition |
| --- | --- |
| `src/domain/forecasting/types.ts` | Changed. Integrated batch buckets, precision fields, expiry totals and nullable uncertainty bands. Added explicit facility timezone input. |
| `src/domain/forecasting/usage-metrics.ts` | Changed. Integrated exact demand values and as-of filtering. Corrected stale-history detection when explicit missing rows follow the last valid observation. |
| `src/domain/forecasting/demand-forecast.ts` | Changed. Integrated precision, data quality and surge baseline fixes. Applied facility-local history and projection dates. |
| `src/domain/forecasting/inventory-projection.ts` | Changed. Integrated FEFO buckets and exact timestamp receipt intervals. Corrected expired incoming buckets before backlog or demand allocation and required the facility timezone for batch projections. |
| `src/domain/forecasting/engine.ts` | Changed. Integrated orchestration and quality propagation. Added missing-batch-data labeling and the timezone requirement. |
| `src/domain/expiry/types.ts` | Changed. Integrated expiry separation, capability and quality fields. Restricted the policy to INCLUSIVE and added exact recipient-local arrival inputs. |
| `src/domain/expiry/projection.ts` | Changed. Integrated already-expired quantity separation. Preserved inclusive donor consumption. |
| `src/domain/expiry/redistribution.ts` | Changed. Integrated storage, handling, cold-chain and expired-arrival checks. Unified inclusive shelf life and consumption, validated timing inputs and required review when the cold-chain limit is missing. |
| `src/domain/expiry/engine.ts` | Changed. Integrated separate totals and forecast quality. Rejects exclusive runtime policy overrides. |
| `src/domain/emergency/types.ts` | Changed. Integrated overdue quantities, forecast inclusion guard and uncertainty fields. |
| `src/domain/emergency/config.ts` | Changed. Integrated fallback configuration and validation. |
| `src/domain/emergency/demand-surge.ts` | Changed. Integrated z-score score floor and uncertain zero-baseline reporting. |
| `src/domain/emergency/eligibility-constraints.ts` | Changed. Integrated z-score-promoted extreme-surge urgency classification. |
| `src/domain/emergency/stockout-urgency.ts` | Changed. Integrated overdue exclusion, chronological replenishment chaining, double-count guard and deadline pressure calculation. |
| `src/domain/emergency/service-disruption.ts` | Changed. Integrated explicit missing-configuration fallback and flags. |
| `src/domain/emergency/priority-scoring.ts` | Changed. Integrated urgency-tier precedence over safety override. |
| `src/domain/emergency/escalation.ts` | Changed. Integrated missing dependency, overdue supply and degraded forecast quality flags. |
| `src/domain/emergency/engine.ts` | Changed. Integrated forecast data-quality propagation and reason codes. |
| `src/domain/emergency/ASSUMPTIONS.md` | Changed. Integrated the corresponding emergency calculation assumptions. |
| `tests/unit/phase-2k-remediation.test.ts` | New. Reviewed all 24 tests. Corrected H-06 to the approved inclusive SCN-03 values, supplied explicit batch timezones, and changed the after-expiry remaining usable days assertion to zero. |
| `docs/PHASE_2K_REMEDIATION.md` | New. Replaced the archive's completion assertions with this independently verified review. |

## Additional changed files

- `src/domain/forecasting/date-utils.ts` adds deterministic facility-local calendar date conversion.
- `docs/IMPLEMENTATION_CONTRACT.md` records the owner-approved Phase 2K expiry correction in section 14.
- `docs/ALGORITHMS.md` records the same inclusive policy and corrected SCN-03 quantities.
- `tests/unit/phase-2k-integration-review.test.ts` adds 18 review regression cases.
- `tests/fixtures/scenario-verifier.ts` applies facility-local dates and inclusive consumption and recipient shelf-life counts.
- `tests/fixtures/scenarios.test.ts` supplies actual fixture facility timezones to the verifier. Existing assertions are preserved.
- `tests/fixtures/scenarios.ts` corrects SCN-03 and recipient shelf-life counts. The 22.5-hour Scenario 5 journey crosses local midnight, leaving 120 inclusive days at arrival.
- `tests/fixtures/EXPECTED_OUTPUTS.md` explains the SCN-03 correction.
- `tests/fixtures/core-algorithms/expiry-fefo.fixtures.ts` resolves AMB-06 to a deterministic expectation. EF-04 expiry dates shift one day earlier to preserve its existing 9-day rejection and 11-day fractional-cap boundaries under inclusive counting.

No existing test was deleted or skipped by this change. No assertion was relaxed. Fixture corrections follow the owner's explicit policy approval. Database schema, migrations, shared DTOs, dependency versions and operational inventory services are unchanged.

## Review of all 16 findings

These statuses describe domain calculations and regression coverage. Production integration is assessed separately below.

| Finding | Review outcome |
| --- | --- |
| C-01 | Domain projection now expires actual supplied FEFO buckets. Regression cases verify the 44-unit mid-horizon loss and expiry-driven stockout. Facility timezone is mandatory with batch data. Production wiring remains a release blocker. |
| C-02 | Resolved in the domain. Overdue unreceived shipments provide no timely coverage and emit overdue flags. |
| C-03 | Resolved in the domain. Missing required capabilities fail closed, explicit mismatches block, transit limits are enforced, missing cold-chain limits require review, and invalid durations are rejected. |
| C-04 | Resolved in the domain. Arrival after the recipient-local expiry date always returns zero recommended and maximum quantities. Missing demand or shelf-life policy cannot bypass this blocker. |
| H-01 | Resolved. Exact demand is retained through projection, with display rounding at output boundaries. Fractional ADU stockout tests pass. |
| H-02 | Resolved. Confirmed arrivals use exact timestamp intervals and reorder lead-time cutoffs. |
| H-03 | Resolved. Future observations are excluded, trailing missing data degrades quality, explicit null rows do not refresh stale consumption, and surge baselines require three observations. |
| H-04 | Resolved. Z-score-promoted extreme surge keeps its score floor and canonical imminent tier. |
| H-05 | Resolved. Routine multi-day deadlines do not produce false tight-window pressure. |
| H-06 | Resolved in domain calculations and fixtures under the owner-approved inclusive policy. Boundary and cross-timezone tests cover consumption, arrival and expiry exclusion. |
| H-07 | Resolved. Missing service dependency uses an explicit configurable fallback and produces uncertainty flags. Zero demand baselines are identified as uncertain. |
| H-08 | Resolved in the domain. Confirmed future shipments chain chronologically. The explicit forecast-inclusion guard prevents double-counting when supplied by callers. Future production callers must set it correctly. |
| M-01 | Resolved. Fewer than two observations produce no heuristic variance band. |
| M-02 | Resolved. Already-expired physical stock is separated from future eligible expiry exposure and value. |
| M-03 | Resolved. Safety override bounds are validated and urgency tiers precede overrides in comparison. |
| M-04 | Resolved in the domain. Explicit upstream forecast data quality propagates into expiry and emergency outputs and uncertainty flags. Production callers must supply it. |

## H-06 production policy

The owner approved the correction on December 7, 2026. The only supported production convention is INCLUSIVE.

Batch expiry is a calendar DATE. A released batch is usable throughout that date in the relevant facility timezone. The date gap used for a countdown remains zero on expiry day. Usable consumption days and recipient remaining usable shelf life count the expiry date and therefore equal `max(0, calendarDateGap + 1)`.

Recipient minimum shelf life and consumption caps use that same count. Exact arrival timestamps require the recipient facility timezone. Arrival on expiry day has one usable day. Arrival after expiry always blocks redistribution. Legacy estimated delivery offsets operate on whole local calendar days. Cross-timezone production callers must supply exact arrival timestamps and recipient timezones.

SCN-03 has 13 usable days from December 6 through December 18. At ADU 2, projected consumption is 26 and potentially unused stock is 64. The previous 24 and 66 values omitted expiry-day consumption.

The archive's dual INCLUSIVE/EXCLUSIVE policy was rejected. The exclusive regression expectation was replaced with the approved inclusive expectation, and an additional test verifies that an untyped exclusive override is rejected.

## C-01 outstanding production integration release blocker

Inspection of `src/` found no application-service or route caller of `runForecastAndStockoutEngine`. Its only invocation of the daily projector is inside the domain engine. Tests supply batch data, but no production caller currently supplies PostgreSQL inventory batches.

The stockout client explicitly falls back on 404/501 because `/api/v1/intelligence/stockout` is absent. Expiry and emergency intelligence API routes are absent as well. The server dashboard explicitly returns `intelligenceStatus: "NOT_IMPLEMENTED"`.

The review therefore cannot verify production batch-level inputs. The owner explicitly allowed this gap to be documented as an outstanding release blocker. Implementing the entire intelligence backend was left as the next integration task.

Closing the blocker requires a scoped, server-side snapshot loader and real intelligence routes. The loader must supply every relevant batch's authoritative usable quantity, expiry DATE, quality status, received timestamp and facility timezone, with demand history and canonical confirmed inbound remaining quantities from the same consistent snapshot. It must preserve shipment batch expiry where known and identify unknown inbound expiry. Dependent emergency callers must set the forecast-inclusion guard and propagate forecast quality. Recipient arrival calculations must use the recipient timezone. Add PostgreSQL-to-engine and HTTP regression tests proving the real call path, RBAC, expiry losses and mock-free response provenance.

Scalar-only forecasts remain compatible with existing callers and explicitly emit `BATCH_EXPIRY_DATA_NOT_SUPPLIED`.

## Verification

Baseline `npm test` passed 163 tests and skipped 28 across four files.

The first full database/HTTP attempt enabled all 28 skipped tests. Twenty-seven passed and the existing purchase-order lifecycle test timed out at its unchanged 30-second limit. That pre-policy snapshot also failed the two held H-06 assertions. It finished with 221 passed and 3 failed, then removed its disposable schema.

| Exact command | Final result |
| --- | --- |
| `npm test` | Exit 0. 20 test files passed and four skipped. 205 tests passed and 28 skipped. |
| `npx vitest run tests/unit/phase-2k-remediation.test.ts tests/unit/phase-2k-integration-review.test.ts` | Exit 0. Both files passed, covering all 42 new remediation and review regression cases. |
| `npm run lint` | Exit 0. ESLint reported no errors or warnings. |
| `npm run typecheck` | Exit 0. Prisma generation, Next route type generation and TypeScript checking passed. |
| `npm run build` | Exit 0. Prisma generation and the optimized Next production build passed. The existing external lockfile warning remains. |
| `git diff --check` | Exit 0. No whitespace errors. |
| `npm run test:integration` | Exit 0 on final retry. All 24 files and all 233 tests passed with zero skips in 189.73 seconds. The disposable schema was removed. The first attempt's failure is recorded above. |

No skipped test is counted as a pass.

The final integration run enabled and passed all 28 database/HTTP cases that the ordinary command skipped. This includes the purchase-order lifecycle test at its original 30-second timeout. The ordinary command's 28 skipped cases remain recorded as skips in that command's own result.

### Why the ordinary test command skips 28 tests

| Test file | Skipped cases | Guard and reason |
| --- | --- | --- |
| `tests/integration/core.test.ts` | 15 | `TEST_DATABASE_URL` is unset in the ordinary shell. Mutation tests require the disposable schema created by the integration runner. |
| `tests/integration/database.test.ts` | 4 | `TEST_DATABASE_URL` is unset. Database constraint and history tests explicitly opt into an isolated database. |
| `tests/integration/auth-http.test.ts` | 7 | `TEST_AUTH_BASE_URL` is unset. Authentication tests require the runner's local production server and synthetic accounts. |
| `tests/integration/core-http.test.ts` | 2 | `TEST_AUTH_BASE_URL` is unset. Scoped HTTP and mutation tests require the local production server. |

`npm run test:integration` creates a new randomly named PostgreSQL schema, applies migrations, seeds synthetic fixtures, starts the built local application, sets the two guard variables, runs the entire suite and removes the schema. It leaves application/public data intact.

## Remaining risks and next task

- C-01 production batch wiring remains an explicit release blocker. Phase 2K is incomplete until its acceptance tests exercise the real server path.
- The existing long purchase-order test showed a 30-second timeout in the first remote database run. Assertions and timeout values were preserved.
- The build emits an existing warning about `/Users/dharaksh/package-lock.json` being outside the repository.
- The database driver emits existing SSL-mode transition and concurrent-query deprecation warnings. No credentials were printed and connection settings were preserved.
- The archive's deferred SES initialization and cumulative-deficit model choices remain governed by the existing algorithm contract. This integration does not validate forecast accuracy or clinical suitability.

The next recommended task is the scoped production intelligence backend and PostgreSQL-to-engine verification needed to close C-01. Merge and Phase 2K acceptance remain gated on the outstanding release blocker and required checks.
