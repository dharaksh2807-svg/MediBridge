# Phase 2I — Test Report

## 1. Executed Checks in Delivery Sandbox

| Check | Command / Tool | Status | Actual Result |
|---|---|---|---|
| Fixture structural & arithmetic verification | Custom Python verifier over `tests/fixtures/core-algorithms/*.fixtures.ts` | **PASSED** | 43 unique fixture IDs across 8 categories (34 `DETERMINISTIC`, 9 `AMBIGUOUS_BUSINESS_RULE`); 1-to-1 `ambiguity` metadata on all 9 ambiguous cases with `expected: null`; all deterministic arithmetic assertions passed. |
| ZIP integrity & manifest audit | Python `zipfile` verification | **PASSED** | Verified all 21 packaged files open cleanly, match `FILE_MANIFEST.md` 1-to-1, and contain zero secrets, `.env` files, or `node_modules`. |

## 2. Commands NOT Executed in Sandbox (Must Run Locally)

Because the uploaded GitHub archive omits `node_modules` and outbound package installation is disabled in this sandbox, the following project commands were **not** executed here and **must** be executed locally on macOS after integration (see `TERMINAL_COMMANDS.md` §F):

- `npm run test -- tests/fixtures/core-algorithms/core-algorithm-fixtures.test.ts`
- `npm run test` (full unit & fixture regression suite)
- `npm run typecheck` (`prisma generate && next typegen && tsc --noEmit`)
- `npm run lint` (`eslint .`)
- `npm run build` (`prisma generate && next build`)

No claim is made that Vitest, TypeScript, ESLint, or Next.js build have passed until executed in the local environment.

## 3. Production Domain Coverage Status

- **Tested directly on local `npm run test`:** Structural integrity of all 43 fixtures + runtime non-regression of Phase 1 `src/domain/inventory/quantities.ts` (`usableQuantity`, `inTransitQuantity`) via `OP-06` and `OP-03`.
- **Untested against Phase 2 production code (pending `2F`, `2G`, `2H`, `2A` merges):** All 37 core algorithm fixtures (`SF-*`, `SS-*`, `EF-*`, `DS-*`, `EP-*`, `IN-*`, `MD-*`) and operational integration fixtures (`OP-01`..`OP-05`).
