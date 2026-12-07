# MediBridge

Synthetic medicine supply intelligence prototype. The binding specification is [docs/IMPLEMENTATION_CONTRACT.md](docs/IMPLEMENTATION_CONTRACT.md).

## Foundation setup

Use Node 22.12+ (22.x) or Node 24, then `npm ci` and `npm run db:generate`. All direct dependencies are pinned; the lockfile pins transitive dependencies. Prisma 7.10.1, Next.js 16.5.0, React 19.3.1 and stable Auth.js/NextAuth 4.24.15 are used. No beta authentication dependency is required.

Copy `.env.example` to `.env` locally. Configure `DATABASE_URL` with the Neon pooled runtime URL and `DIRECT_URL` with the direct migration URL. Configure `AUTH_SECRET` and `NEXTAUTH_URL`; no credentials belong in client components or source control. Auth.js Credentials uses Node scrypt and JWT sessions; protected server operations reload active membership and roles from PostgreSQL on every request. Use a private development/demo database, not production.

```sh
npm run db:validate
npm run db:migrate
npm run db:generate
npm run db:seed
npm run dev
```

Seed requires `APP_ENV=development` or `demo`, `ALLOW_DEMO_SEED=true`, a matching `SEED_DATABASE_HOST` and `SEED_DATABASE_NAME`, a private `DEMO_SEED_PASSWORD` of 16–128 characters, and fixed `SCENARIO_AS_OF`. It refuses production and nonempty databases without its seed marker. A repeat invocation preserves existing data; it is not a reset or password rotation command. Never disable history triggers to reset operational data. Use a fresh isolated demo database if a fresh seed is needed.

Six accounts use `<lowercase_role_code>@demo.medibridge.invalid`; for example `inventory_officer@demo.medibridge.invalid`. Their password comes exclusively from the local seed environment. Manager/logistics accounts have Facility B membership; other non-admin accounts have Facility A membership. No patient data or real inventory is seeded. Synthetic supplier rates are INR minor units. The fixture clock is fixed; set `APP_ENV=demo` when exercising time-dependent demo services.

## Checks

```sh
npm run lint
npm run typecheck
npm test
npm run build
```

Run `npm run test:integration` after the build for the full database and Auth.js suite. It uses `TEST_DATABASE_URL` or `DIRECT_URL` to create a new disposable `medibridge_test_*` PostgreSQL schema, applies migrations and synthetic seed only there, starts the production app on local port 3187, runs all tests, and removes the test schema. The database role needs create-schema permission. This does not migrate or reset operational/public data. `npm test` explicitly skips database/HTTP cases without their opt-in environment; a successful build alone is not integration evidence.

Phase 2A exposes facility, medicine and supplier catalogues, scoped batches/inventory/ledger/consumption, transactional inventory mutations, purchase-order workflow and dashboard aggregation. See [backend API handoff](docs/PHASE_2A_BACKEND.md) for every endpoint, shared TypeScript/Zod contract, permission and request example. Apply the additive catalogue identity migration during integration with `npm run db:migrate`. Existing UI screens still need API binding. Transfer mutations, forecasting and redistribution optimisation remain later phases.

See [Phase 1A implementation notes](docs/PHASE_1A_FOUNDATION.md) and [progress](docs/PROGRESS.md) for results and developer assignments.
