# Phase 3G-R logistics audit remediation

## Scope and integration

Task ID is PHASE 3G-R. The branch is `codex/phase-3-remediation` in `/Users/dharaksh/Projects/MediBridge-3G`. The clean starting baseline was `3f88e45`, including the verified Phase 2K domain corrections. All work and dependency installation occurred in this isolated worktree.

The following fetched commits were inspected and cherry-picked. Their diffs added isolated domain modules and unit tests.

| Remote branch | Source commit | Integration commit |
| --- | --- | --- |
| `origin/gemini/logistics-distance` | `00256e7` | `78d672c` |
| `origin/gemini/logistics-time` | `933f73c` | `db9ea33` |
| `origin/gemini/logistics-cost` | `46980e1` | `e8083c0` |
| `origin/gemini/redistribution-engine` | `738154e` | `b45c52c` |

The final remediation commit is available through `git log -1` and the completion report. No changes were made to the Phase 2L worktree, frontend files, Prisma schema, migrations, dependency versions or `main`.

## Confirmed findings and corrections

| Finding | Source verification and correction |
| --- | --- |
| Incorrect demo corridors | Primary DEMO-B to DEMO-A now uses 4.5 km and 14 minutes. DEMO-C to DEMO-A uses 5.6 km and 18 minutes. Fixture tests use the approved demo coordinates. The independent great-circle test retains its original coordinates and assertions. The cold-chain failing fixture threshold changed from 20 to 10 minutes because the corrected primary journey takes 14 minutes. |
| Three strict-null errors | Reproduced all three errors in `transport-time/deadline.ts`. An explicit null guard provides TypeScript narrowing. No suppression or non-null assertion was added to bypass the errors. |
| Cold-chain duration inconsistency | 3D now delegates ETA to 3B and passes complete preparation, loading, travel and receiving duration to 3C. Medicine and vehicle limits use the stricter configured value. Equality remains allowed. Missing duration or limit requires review and yields incomplete cost. Invalid duration blocks cost eligibility. 3A can reject excessive travel immediately and requires supplied non-travel duration before confirming the complete exposure. |
| OSRM alternatives | The URL now uses `alternatives=true`, avoiding reliance on OSRM versions accepting an integer count. The adapter still caps returned alternatives locally. Tests inspect the generated URL. |
| Geographic lower bound | Non-simulated provider routes and cached provider routes are validated against independently computed great-circle distance, with one meter of rounding tolerance. Invalid provider results trigger the existing labelled fallback or unavailable result. 3D reuses the 3A geographic validator for externally supplied provider-route summaries. |
| Cached provenance | Added optional `RouteDTO.originalSource` and documented it in the API contract. 3A preserves it through DTO conversion. 3B retains simulated uncertainty and confidence for cached simulation. Legacy cache entries with unknown original provenance use conservative confidence while retaining their unknown/cached label. Cache keys distinguish alternative counts, nested geometry is copied and rewound clocks cannot read future entries. |
| Duplicate calculations in 3D | Replaced independent Haversine, ETA, deadline and cost formulas with adapters to 3A, 3B and 3C. Explicit deadlines are supported by 3B using the earliest configured deadline. 3D retains its structured rejection codes and rescue-mode ranking. |
| Incomplete source verification | Completed the 3B, 3C and 3D file-level review described below. Additional confirmed defects have regressions through their public entry points. |

Further source-review corrections include facility-local inclusive arrival shelf life, unconditional exclusion after expiry, shared consumption capacity across FEFO allocations, chronological recipient inbound, exclusion of overdue unreceived supply, missing-capability review, batch facility/medicine identity checks, route endpoint checks, duplicate snapshot rejection, safety-input validation, clamped urgency tie-breakers, date-overflow handling, safe computed money and prevention of synthetic additional charges inheriting a verified quote label.

Existing valid assertions were retained. The 3D test factory now generates distinct batch UUIDs for distinct donors. Its former default repeated one batch UUID across unrelated facilities, which the new snapshot validator correctly rejects.

## Source-level verification

The completed 3A audit was restricted to its named findings, relevant adapter boundaries and regression execution. Its coordinate and Haversine implementation was reused.

| Module | Files inspected | Verified behavior |
| --- | --- | --- |
| 3B transport time | `types.ts`, `config.ts`, `time-utils.ts`, `components.ts`, `deadline.ts`, `confidence.ts`, `engine.ts`, `index.ts` | Injected timestamps, strict parsing, component overrides, uncertainty ranges, dispatch delays, deadline equality, late and rescue classification, alternative selection, provenance, invalid input and timestamp overflow. |
| 3C transport cost | `types.ts`, `config.ts`, `money.ts`, `validation.ts`, `components.ts`, `breakdown.ts`, `data-quality.ts`, `variance.ts`, `engine.ts`, `index.ts`, `ASSUMPTIONS.md` | INR simulation labels, currency matching, integer rates, minor-unit rounding, complete trip costs, capacity caps, cold-chain feasibility, null unit cost, additional charges, estimated/actual variance, provenance and arithmetic overflow. |
| 3D redistribution | `types.ts`, `config.ts`, `compatibility.ts`, `inventory-surplus.ts`, `transport.ts`, `ranking.ts`, `engine.ts`, `index.ts` | Facility and medicine identity, storage/handling evidence, disjoint buckets, reservations, FEFO ordering, donor projection safety, insufficient-demand fallback, confirmed inbound, arrival need, inclusive recipient shelf life, capacity caps, hard constraints before ranking, urgency order, contention and simulation immutability. |

`tests/unit/phase-3g-remediation.test.ts` contains 50 cases under G01 through G38, including parameterized cases. These reconstruct the supplied audit findings and adversarial boundaries. The four imported branch suites supply another 81 existing cases. A separate original Phase 3G audit artifact or executable scenario script was not present in the worktree, so exact parity with any unpublished scenarios cannot be certified.

## Lead integration decisions and assumptions

- The Codex integration lead approved the additive optional `RouteDTO.originalSource` field to preserve provenance through existing adapters. Existing callers may omit it. Unknown original provenance receives conservative confidence.
- Complete delivery duration is the conservative cold-chain exposure for logistics integration. It includes preparation, loading, travel and receiving. 3A accepts `nonTravelMinutes` for the full check. Its unknown result requires downstream evaluation when handling time is absent.
- Explicit deadlines are additive 3B domain inputs. Rescue mode retains measured lateness while 3D continues ranking feasible rescue donors by minimum ETA.
- Exact recipient arrival timestamps and facility timezones govern shelf life. The public legacy allocation helper retains whole-calendar-day offsets when no exact arrival is supplied. 3D's normal entry point always supplies exact arrival. Donor date overrides cannot replace the facility-local date derived from the injected clock.
- Pricing and capability inputs are trusted server-domain snapshots. Phase 3H must derive medicine requirements and authoritative pricing server-side. Missing evidence is represented in the result and must remain visible to approval callers.

## Verification

The first dependency-free attempt could not locate Prisma or Vitest. `npm ci` then installed the locked dependencies successfully and reported zero vulnerabilities. No lockfile change resulted.

The post-import baseline reproduced the three strict-null errors and passed 286 tests with 28 skips. During remediation, tests exposed outdated route coordinates/thresholds and repeated donor batch identities in the imported fixture factories. These were corrected as described above.

| Exact command | Final result |
| --- | --- |
| `npm run typecheck` | Exit 0. Prisma generation, Next route types and TypeScript checking pass. |
| `npm run lint` | Exit 0. No lint errors or warnings. |
| `npm test` | Exit 0. 25 files passed and four skipped. 336 tests passed and 28 skipped. |
| `npx vitest run tests/unit/phase-3g-remediation.test.ts tests/unit/phase-2k-remediation.test.ts tests/unit/phase-2k-integration-review.test.ts` | Exit 0. Three files and all 92 cases passed, comprising 50 logistics remediation cases and all 42 Phase 2K remediation/review cases. |
| `npm run build` | Exit 0. Prisma generation and optimized Next production build pass. |
| `git diff --check` | Exit 0. |
| `git diff --exit-code 3f88e45 -- src/domain/forecasting src/domain/expiry src/domain/emergency tests/unit/phase-2k-remediation.test.ts tests/unit/phase-2k-integration-review.test.ts` | Exit 0. Phase 2K domain implementation and its remediation suites are unchanged. |
| `npm run test:integration` | Exit 1 before database access. This isolated worktree has neither `TEST_DATABASE_URL` nor `DIRECT_URL`. No disposable schema or server was created. |

The 28 ordinary-command skips are the existing guarded integration cases. `core.test.ts` has 15 and `database.test.ts` has four requiring `TEST_DATABASE_URL`. `auth-http.test.ts` has seven and `core-http.test.ts` has two requiring `TEST_AUTH_BASE_URL`. They are recorded as skipped. The prior Phase 2K database results do not verify this branch.

## Remaining Phase 3H dependencies

1. Integrate with the independently running Phase 2L production wiring and its verified PostgreSQL snapshots. Supply facility timezones, real usable buckets, quality, expiry dates, exact arrival timestamps, confirmed inbound remaining quantities and forecast quality. The 3D recipient input is still scalar and cannot model loss from existing recipient batches expiring before arrival. Its donor inbound representation lacks expiry buckets. Phase 3H must integrate the Phase 2K batch-aware projector for those production paths and identify unknown inbound expiry.
2. Implement logistics and redistribution HTTP services with server-side Zod validation, canonical roles, facility scope and network-summary disclosure rules. Resolve routes and authoritative medicine/pricing requirements on the server and preserve provenance in responses. No logistics HTTP endpoint was added here.
3. Keep recommendation evaluation advisory. Transfer approval must re-read and lock PostgreSQL stock, revalidate safety and shelf life and preserve idempotency, ledger and audit behavior. Existing reservation snapshots must distinguish additional commitments from amounts already represented in reserved buckets.
4. Configure optional OSRM provider access and deterministic offline fixtures. Provider tests here use injected responses. No live provider connection was required or claimed.
5. Connect and independently verify the separately owned 3E/3F interfaces, including human-review gates, rescue ordering, incomplete costs and simulation/cache labels.
6. Supply disposable-database configuration in the integration environment and pass all 28 database/HTTP regressions plus new logistics/redistribution server-path tests. Complete the integration-level Phase 3H acceptance review before approving production use.

The next recommended task is Phase 3H server integration and PostgreSQL-to-redistribution verification against the completed Phase 2L snapshot contract.

## File manifest

The following paths are additions or modifications relative to `3f88e45`. They include the imported modules and subsequent remediation.
- `M` `docs/API_CONTRACTS.md`
- `M` `src/contracts/dto.ts`
- `A` `src/domain/logistics/distance/cache.ts`
- `A` `src/domain/logistics/distance/engine.ts`
- `A` `src/domain/logistics/distance/haversine.ts`
- `A` `src/domain/logistics/distance/index.ts`
- `A` `src/domain/logistics/distance/osrm-provider.ts`
- `A` `src/domain/logistics/distance/simulated-provider.ts`
- `A` `src/domain/logistics/distance/suitability.ts`
- `A` `src/domain/logistics/distance/types.ts`
- `A` `src/domain/logistics/distance/validation.ts`
- `A` `src/domain/logistics/transport-cost/ASSUMPTIONS.md`
- `A` `src/domain/logistics/transport-cost/breakdown.ts`
- `A` `src/domain/logistics/transport-cost/components.ts`
- `A` `src/domain/logistics/transport-cost/config.ts`
- `A` `src/domain/logistics/transport-cost/data-quality.ts`
- `A` `src/domain/logistics/transport-cost/engine.ts`
- `A` `src/domain/logistics/transport-cost/index.ts`
- `A` `src/domain/logistics/transport-cost/money.ts`
- `A` `src/domain/logistics/transport-cost/types.ts`
- `A` `src/domain/logistics/transport-cost/validation.ts`
- `A` `src/domain/logistics/transport-cost/variance.ts`
- `A` `src/domain/logistics/transport-time/components.ts`
- `A` `src/domain/logistics/transport-time/confidence.ts`
- `A` `src/domain/logistics/transport-time/config.ts`
- `A` `src/domain/logistics/transport-time/deadline.ts`
- `A` `src/domain/logistics/transport-time/engine.ts`
- `A` `src/domain/logistics/transport-time/index.ts`
- `A` `src/domain/logistics/transport-time/time-utils.ts`
- `A` `src/domain/logistics/transport-time/types.ts`
- `A` `src/domain/redistribution/compatibility.ts`
- `A` `src/domain/redistribution/config.ts`
- `A` `src/domain/redistribution/engine.ts`
- `A` `src/domain/redistribution/index.ts`
- `A` `src/domain/redistribution/inventory-surplus.ts`
- `A` `src/domain/redistribution/ranking.ts`
- `A` `src/domain/redistribution/transport.ts`
- `A` `src/domain/redistribution/types.ts`
- `A` `tests/unit/logistics/distance-route.test.ts`
- `A` `tests/unit/logistics/transport-cost.test.ts`
- `A` `tests/unit/logistics/transport-time/transport-time.test.ts`
- `A` `tests/unit/redistribution/redistribution-engine.test.ts`
- `A` `tests/unit/phase-3g-remediation.test.ts`
- `A` `docs/PHASE_3G_REMEDIATION.md`
