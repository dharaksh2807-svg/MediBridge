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

Database integration tests require `TEST_DATABASE_URL` pointing to an isolated database with the migration applied. Tests create synthetic records inside rolled-back transactions. Without this variable they are explicitly skipped. A successful build is not evidence of a successful migration or login.

Foundation routes: Auth.js `/api/auth/*`, authenticated `GET /api/v1/facilities`, and facility-scoped `GET /api/v1/facilities/:facilityId/ledger`. The facility list currently provides active directory metadata and pagination; advanced filters and mutation endpoints are later tasks. Login and dashboard are minimal foundation screens. Business modules, transfer mutations and forecasting are not implemented.

See [Phase 1A implementation notes](docs/PHASE_1A_FOUNDATION.md) and [progress](docs/PROGRESS.md) for results and developer assignments.
