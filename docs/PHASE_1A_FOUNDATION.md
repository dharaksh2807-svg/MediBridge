# Phase 1A foundation implementation

Task: PHASE-1A. Branch: `codex/phase-1a`. Worktree: `/Users/dharaksh/Projects/MediBridge-phase1a`. Based on frozen main commit `b2ff3bbb76000147971f45a4eb632fcae939be28`. Original checkout changes are preserved.

## Implementation decisions (Codex lead)

The binding contract is unchanged. UUID entity IDs and PostgreSQL relations implement the logical schema; `IdempotencyRecord.key` remains the request-key primary key as explicitly required by §3. Actor relationships use scalar names such as `requestedById` and `approvedById`. Shared DTOs do not expose persistence models. Four signed ledger deltas, batch subset constraints, cross-batch identity consistency, self-approval checks and immutable history triggers are included in the migration. Request services must still perform all approved transaction/locking/state rules: schema constraints alone do not implement the workflows.

Prisma 7.10.1 uses `@prisma/adapter-pg` with the pooled runtime URL; Prisma config uses only `DIRECT_URL` for migrations. Initial SQL was generated from an empty schema offline, then augmented with checks and immutable-history triggers. It has not yet been applied to Neon. This is one initial migration, not an automatically executed destructive reset.

INV-02 implementation: stable Auth.js/NextAuth 4.24.15 Credentials provider on Node runtime, salted scrypt password hashes, eight-hour JWT sessions, and database reloading of permissions on every protected request. Version 5 remains beta in the registry; this follows the user's stable-version requirement. Positive seeded login and database-backed account disable/revocation remain unverified until Neon is configured. Public deployments also require appropriate abuse/rate controls; this is a demonstration foundation.

Selected stable compatible versions are exact in package.json and package-lock.json. TypeScript 6.0.3 satisfies Next.js's `<6.1` peer requirement. ESLint 9.39.5 is deprecated upstream but is the latest compatible 9.x version for Next.js's installed React/import/accessibility plugins; ESLint 10 causes invalid peer dependencies. Prisma 8 is a release candidate and was not selected. The Prisma config dependency on Effect is overridden to patched 3.22.6 in the same major to address [GHSA-7589-6fvf-x4pw](https://github.com/advisories/GHSA-7589-6fvf-x4pw). Prisma validation/generation are rerun with that override. Sources: [Prisma 7 configuration](https://www.prisma.io/docs/orm/v7/reference/prisma-config-reference), [Auth.js App Router integration](https://next-auth.js.org/configuration/nextjs).

shadcn CLI generated the Button source; its imports use the shared `cn` helper and Radix Slot. Tailwind 4/PostCSS and CSS tokens are configured. Foundation pages use system fonts without a build-time font download. Full UI typography and application shell remain the assigned UI workstream.

## Foundation boundaries

Database schema includes future operational entities, but there are no stock-changing HTTP endpoints or transfer services yet. Do not infer complete business modules from generated Prisma types. Authoritative stock must be recomputed inside future mutation transactions; frontend quantities remain requests. Shared validation accepts positive integer quantities, valid identifiers/dates, unique receipt lines and mandatory reason/idempotency metadata. API errors do not serialize database errors, submitted secrets or stack traces.

Seed initializes three synthetic facilities, Medicine X, six accounts, six ledger-backed batches, thirty consumption observations, stock policies and synthetic supplier/transport profiles in one transaction. Seeded reservations/in-transit quantities are zero; future transfer fixtures must create matching allocations and ledger events. B's 20 blocked units are explicitly quarantine. Missing shelf-life policy remains null, as approved. Dates derive from the injected seed clock. Password hashes use random salt and are intentionally not byte-identical across fresh seeds. Repeat seed never overwrites history or balances.

## Remaining dependency and limitations

The supplied Neon connection pair was configured in a local ignored `.env` with mode 0600 after no existing file was found. Auth secret and demo password were generated locally without printing them. Resume diagnostics confirmed both supplied hostnames resolve through public DNS, and both supplied connections authenticate with TLS when DNS is resolved through a diagnostic-only public resolver. Each connection reports zero public tables. The configured local resolver still returns ENOTFOUND/EREFUSED; normal Prisma migration status fails before connecting. Do not reconstruct or change connection strings to work around this: correct the local DNS path and confirm the endpoint belongs to the intended Neon project/branch in the console. The project/branch association cannot be established from a connection string alone. The credential previously shared in chat should be rotated. No database writes occurred. Database integration tests are prepared but skipped without `TEST_DATABASE_URL`.

Reservation extension remains a known future workflow/interface gap from Phase 0D; no endpoint was invented. Forecasting, routing, redistribution, procurement, simulation and inventory transaction services are future tasks. Independent Phase 0C.3 verification remains explicitly SKIPPED.

## Exact next assignments

1. **Codex lead — PHASE-1A-DB-VERIFY:** configure Neon development environment securely; run `npm run db:validate`, `npm run db:migrate`, `npm run db:seed` twice, confirm ledger/balance reconciliation and same counts on retry, run database integration tests, verify each seeded account's positive sign-in and out-of-scope denial. Then approve the foundation for integration. Own schema/migrations/contracts/server only.
2. **Antigravity — PHASE-1B-SHELL:** after foundation branch integration, own assigned application layout, navigation and shared display components. Consume `src/contracts`; label synthetic data. No authoritative quantity/RBAC logic; no schema changes.
3. **Gemini Hydrogen — PHASE-2A-FORECAST:** after Codex freezes input/output contracts, own `src/domain/forecasting/**`, `src/domain/expiry/**` and corresponding unit tests. Implement rolling average/coverage and expiry-aware FEFO projection against the injected clock; escalate unresolved end-of-day convention through Codex rather than inventing it.
4. **Gemini Neon — PHASE-1A-REVIEW:** read-only review of schema/migration, permissions, validation and test evidence. No edits without a separate fix assignment. Review ledger invariants, request-key uniqueness and seeded fixture reconciliation after DB verification.
5. **Codex lead — PHASE-2B-INVENTORY:** after DB verification and review, implement transactional inventory services, idempotency and consumption ledger atomicity with database integration tests before transfer workflows.

One writer per file. No parallel changes to shared contracts, schema or package manifests. No main merge or deployment is part of this task.

## Created files

- `.env.example`
- `.gitignore`
- `components.json`
- `docs/PHASE_1A_FOUNDATION.md`
- `eslint.config.mjs`
- `next-env.d.ts`
- `next.config.ts`
- `package-lock.json`
- `package.json`
- `postcss.config.mjs`
- `prisma.config.ts`
- `prisma/migrations/20261206000000_foundation/migration.sql`
- `prisma/migrations/migration_lock.toml`
- `prisma/schema.prisma`
- `scripts/seed-guard.ts`
- `scripts/seed/run.ts` (current replacement for the retired foundation-only runner)
- `src/app/api/auth/[...nextauth]/route.ts`
- `src/app/api/v1/facilities/[facilityId]/ledger/route.ts`
- `src/app/api/v1/facilities/route.ts`
- `src/app/dashboard/page.tsx`
- `src/app/error.tsx`
- `src/app/globals.css`
- `src/app/layout.tsx`
- `src/app/login/page.tsx`
- `src/app/page.tsx`
- `src/components/sign-out-button.tsx`
- `src/components/ui/button.tsx`
- `src/contracts/auth.ts`
- `src/contracts/common.ts`
- `src/contracts/dto.ts`
- `src/contracts/inventory.ts`
- `src/contracts/next-auth.d.ts`
- `src/contracts/transfers.ts`
- `src/domain/inventory/quantities.ts`
- `src/lib/utils.ts`
- `src/server/api/errors.ts`
- `src/server/auth/options.ts`
- `src/server/auth/password.ts`
- `src/server/auth/session.ts`
- `src/server/clock.ts`
- `src/server/db/client.ts`
- `src/server/permissions/policy.ts`
- `tests/integration/database.test.ts`
- `tests/unit/foundation.test.ts`
- `tests/unit/routes.test.ts`
- `tsconfig.json`
- `vitest.config.ts`

Modified existing files: `README.md`, `docs/PROGRESS.md`. Generated Prisma client and `.next` outputs are ignored. Local `.env` is ignored and excluded from commits.
