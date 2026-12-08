# MediBridge

Medicine supply intelligence for the **Hack2Skill Last-Mile Healthcare Crisis — Preventing Essential Medicine Stockouts Before They Happen** challenge. The chosen vertical is healthcare operations and essential-medicine supply coordination.

MediBridge helps authorized teams anticipate shortages, identify avoidable expiry, compare safe redistribution options and plan procurement. It is a synthetic-data hackathon prototype with deterministic decision engines and optional AI explanations.

## Live demonstration

Open [MediBridge](https://medibridge-theta-eight.vercel.app). Request the private demo password from the project owner through the event's private access channel. Passwords and database credentials belong in private environment configuration.

The six seeded role accounts use `<lowercase_role_code>@demo.medibridge.invalid`. The inventory officer works at Facility A. The facility manager and logistics coordinator work at B. The platform administrator has global scope. Use the inventory officer to request a transfer into A, then a different authorized donor approver to approve it. The auditor provides read-only access.

The hosted demonstration uses the accepted Phase 6A release. This optimization branch has separate local verification and requires owner approval for deployment.

## Problem-to-feature mapping

| Challenge requirement | Implemented workflow |
| --- | --- |
| Predictive Stockout Intelligence | Rolling-average and exponential-smoothing demand estimates, batch-aware daily stock projections, separate safety-stock breach and stockout dates, confirmed-inbound accounting and data-quality disclosures |
| Medicine Expiry Intelligence | Facility-local inclusive expiry dates, FEFO ordering, estimated potentially unused units and explicit shelf-life policy gaps |
| Smart Resource Redistribution | Donor safety-stock protection, recipient need at arrival, eligibility before ranking, route/ETA/cost comparison and a human-approved transfer lifecycle |
| Intelligent Procurement Planning | Lead-time demand, safety stock, confirmed supply, supplier compatibility, pack sizes and MOQ, followed by independent approval and controlled receipt |
| AI Decision Intelligence | Server-built structured facts, optional Gemini narration, fact verification, visibility redaction and deterministic template fallback |

Emergency triage, the logistics map, inventory ledger and isolated what-if simulator support these five workflows. Status text and provenance accompany color indicators.

## Architecture and decision logic

The application is a modular monolith using Next.js App Router, TypeScript, PostgreSQL, Prisma, Auth.js/NextAuth, Tailwind CSS, shadcn/ui, Recharts and Leaflet. Neon provides hosted PostgreSQL and Vercel hosts the accepted demonstration. Domain engines are independently testable. The server owns authorization and operational calculations.

1. Load scoped batches, consumption, policies and confirmed inbound supply in a consistent database snapshot.
2. Calculate eligible usable stock and demand quality. Forecast daily demand and deplete FEFO expiry buckets.
3. Evaluate urgency from configured criticality, stockout timing, demand surge and service dependencies.
4. Reject unsuitable donors before ranking feasible options by deadline, ETA, cost and stock safety.
5. Revalidate an operational proposal on the server. Approval atomically locks and reserves batches. Dispatch consumes reserved allocations. Receipt distinguishes good, damaged and missing units.
6. Explain the resulting structured facts. Human approvals govern inventory movement and procurement.

Inventory mutations use PostgreSQL transactions, row locks, idempotency records, append-only ledger/audit events and separation of duties. JWT sessions expire after eight hours. Every protected operation reloads active roles and facility memberships. Mutation endpoints validate JSON, scope and origin. Process-local login and expensive-operation throttles complement bounded body reads and security headers.

The binding implementation contract governs draft specification conflicts. See [implementation contract](docs/IMPLEMENTATION_CONTRACT.md), [architecture](docs/ARCHITECTURE.md), [algorithms](docs/ALGORITHMS.md), [database schema](docs/DATABASE_SCHEMA.md) and [API contracts](docs/API_CONTRACTS.md).

### Reproducible flagship

At `2026-12-06T00:00:00.000Z`, Facility A holds 20 usable Medicine X units and consumes an estimated five per day. Its target is 45 units. The arrival-time projection floors remaining stock to 19, producing a **26-unit** need. Donor B can supply 26 with an **84-minute** ETA and simulated **₹281.00** total cost, or **₹10.81/unit**. Donor C can supply 13 with an **88-minute** ETA. The December 16 expiry gives 11 inclusive usable calendar days at the December 6 local arrival.

These are fresh-seed runtime results. Historical fixture snapshots retain their original illustrative inputs. Existing hosted operational history can produce different recommendations. See [demo scenario](docs/DEMO_SCENARIO.md) and [expected outputs](tests/fixtures/EXPECTED_OUTPUTS.md).

## Installation and environment

Use Node.js 22.12+ on the 22.x line, or Node.js 24, and PostgreSQL. Install the locked dependency graph.

```sh
npm ci
cp .env.example .env
npm run db:generate
```

Configure the ignored `.env` using the variable descriptions in [.env.example](.env.example).

| Variable | Configuration |
| --- | --- |
| `DATABASE_URL` | Private runtime database URL. Hosted Neon uses its TLS-enabled pooled endpoint |
| `DIRECT_URL` | Matching direct URL for controlled migrations |
| `AUTH_SECRET` | Unique cryptographically random secret of at least 32 bytes |
| `NEXTAUTH_URL` | Exact canonical origin, locally `http://localhost:3000` |
| `APP_ENV` | `development` locally, `demo` for the frozen scenario |
| `SCENARIO_AS_OF` | `2026-12-06T00:00:00.000Z` for the reproducible seed |

Provision a fresh private development/demo database, then run the following against that designated target.

```sh
npm run db:validate
npm run db:migrate
npm run db:seed
npm run dev
```

Seeding requires `APP_ENV=development` or `demo`, `ALLOW_DEMO_SEED=true`, matching `SEED_DATABASE_HOST` and `SEED_DATABASE_NAME`, and a private `DEMO_SEED_PASSWORD` of 16–128 characters. It rejects production targets and nonempty databases lacking its marker. Repeated seeding preserves data and passwords. A clean demonstration starts with a fresh isolated database. Generate the private seed password locally and share it only through a private channel.

### Optional providers

Core workflows run with deterministic fallbacks. `OSRM_BASE_URL` enables an OSRM-compatible routing provider. Cached routes preserve their original provenance. Straight-line distance, simulated road distance and provider-derived road distance remain distinguishable.

To enable Gemini, set these server-only variables in the private local or approved hosting environment, then restart the server.

```dotenv
MEDIBRIDGE_AI_EXPLANATIONS_ENABLED=true
GEMINI_API_KEY=<private provider key>
GEMINI_EXPLANATION_MODEL=<model enabled for your Gemini account>
GEMINI_EXPLANATION_TIMEOUT_MS=4000
```

The current configurable default is `gemini-3.5-flash-lite`. No authorized Gemini credential was available during optimization, so model availability and live generation require a credentialed check. Select a model available to the account that supports the provider's JSON response contract. Generate an explanation from a permitted recommendation and inspect `provider`, `modelId`, `fallbackUsed` and `fallbackReason`. The server verifies narrative facts and falls back on provider failure, timeout or verification failure. Keep API keys in server-only configuration.

## Verification

```sh
npm run lint
npm run typecheck
npm run db:validate
npm run build
npm run test:integration -- --coverage
```

For the complete suite, set `TEST_DATABASE_URL` to an isolated **local PostgreSQL** instance before invoking the integration command. The runner creates a uniquely named `medibridge_test_*` schema, applies migrations, seeds synthetic fixtures, starts the production application on port 3187, runs Vitest and removes the schema. The role needs create-schema permission. The runner also accepts `DIRECT_URL` as a fallback, so explicitly set the isolated local test URL.

For database-independent development checks use `npm test` or `npm run test:coverage`. Database/HTTP tests explicitly skip when their opt-in environment is absent. Coverage includes all TypeScript/TSX in `src`, excluding generated Prisma files and declarations. Reports are generated in ignored `coverage/` as HTML and JSON. V8 measures code loaded by Vitest. HTTP-only execution in the separate production server contributes functional assertions separately from in-process coverage.

The complete isolated local run passed **634 tests across 60 files, with zero failures and zero skips**. V8 measured **63.88% statements, 58.10% branches, 52.82% functions and 65.59% lines**. Domain-only coverage was 89.71% statements, 82.09% branches, 93.93% functions and 90.35% lines. Lint, typecheck, Prisma validation and the production build passed. Browser checks found zero axe violations on simulator, emergency, inventory and logistics-map pages at 390 px and 1440 px. Exact commands, coverage scope, timings and limitations are recorded in the [optimization report](docs/FINAL_OPTIMIZATION.md).

## Assumptions and limitations

- All facilities, coordinates, stock, consumption, supplier prices and operations are synthetic. The scenario clock is fixed.
- Forecasts are deterministic estimates. There is no trained or clinically validated forecasting model. Clinical criticality comes from explicit policy.
- Route ETAs are estimates, and synthetic INR costs are simulations. Neither is a guaranteed delivery time or live carrier quote.
- The simulator persists hypothetical results while operational stock and ledger history stay isolated.
- Per-process throttles allow 30 login attempts per normalized account per minute, 200 login attempts per worker per minute, and 20 requests per user/expensive endpoint per minute. Worker restarts and multiple Vercel instances create separate windows. Distributed deployment-wide abuse protection remains an infrastructure follow-up.
- Automated accessibility checks cover representative routes and viewport states. They complement keyboard and visual checks and do not establish comprehensive WCAG conformance.
- External integrations, operational forecasting validation, production-grade environment isolation and deployment-wide abuse controls require further engineering.

The [submission artifact manifest](docs/SUBMISSION_ARTIFACT_MANIFEST.md) identifies historical material eligible for omission during future repository preparation and records dependencies that must remain.
