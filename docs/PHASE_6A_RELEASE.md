# Phase 6A deployment and release

## Release identity

- Task PHASE-6A.
- Branch `codex/phase-6a-release` in `/Users/dharaksh/Projects/MediBridge`.
- Canonical deployment [MediBridge](https://medibridge-theta-eight.vercel.app).
- Vercel project `medibridge` in `dharaksh2807-svgs-projects`.
- Deployment `dpl_58TLYtSenWxUXVjmhrK4ptKPGKJk`, built using authenticated `vercel deploy --prod --yes`.
- Release date December 8, 2026 in Asia/Kolkata.

## Files created or modified

- `.env.example` documents required runtime, migration, provisioning and optional provider variables.
- `.gitignore` excludes the local Vercel project link.
- `.vercelignore` excludes local credentials and generated build artifacts from uploads.
- `vercel.json` records framework, installation, build and function duration settings.
- `prisma.config.ts` aligns Prisma seeding with the current synthetic dataset runner.
- `src/app/api/health/route.ts` provides liveness.
- `src/app/api/health/ready/route.ts` provides database readiness.
- `tests/unit/health.test.ts` covers liveness, readiness and sanitized failure responses.
- `docs/PHASE_6A_RELEASE.md` records the deployment procedure and verification evidence.

## Deployment configuration

`vercel.json` selects Next.js, installs with `npm ci`, builds with `npm run build` and allows 60 seconds for server functions. The project uses Node 22.x, matching local verification. Prisma generation runs before every build. Database and authentication code use the Node runtime. All 53 business API route files use the centralized authenticated endpoint wrapper. The dashboard layout requires a fresh server principal and redirects unauthenticated visitors to `/login`.

The Codex lead approves two public infrastructure endpoints under `/api/health`. Their responses contain service status only. Operational API contracts, role permissions and transfer lifecycle continue to use the approved binding contract.

## Environment variables

The complete variable inventory and optional provider defaults are in `.env.example`. Vercel production has these five runtime variables.

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | Matching Neon pooled endpoint with TLS, stored as a Vercel Secret |
| `AUTH_SECRET` | Fresh production session-signing secret, stored as a Vercel Secret |
| `NEXTAUTH_URL` | `https://medibridge-theta-eight.vercel.app` |
| `APP_ENV` | `demo` |
| `SCENARIO_AS_OF` | `2026-12-06T00:00:00.000Z` |

`DIRECT_URL` belongs to the controlled migration runner. Seed authorization, target acknowledgements, seed passwords and test database URLs belong to local provisioning or isolated test environments. Configure separate database targets and authentication secrets before enabling preview deployments. The hosted demo reuses the existing configured synthetic Neon database, so local operational changes against that database are visible in the deployment.

`.gitignore` excludes environment files and `.vercel`. `.vercelignore` also excludes environment files from deployment uploads while allowing the empty example. The generated client assets were scanned against the configured database URLs, authentication secret and seed password with zero matches. All values remain server-side.

## Database migrations

Run migrations from a trusted release environment with the matching direct Neon URL supplied securely.

```sh
npm ci
npm run db:validate
npm run db:migrate
npm exec prisma migrate status
```

`prisma.config.ts` reads `DIRECT_URL` for Prisma CLI operations. Runtime `getDb()` reads only pooled `DATABASE_URL`, reuses its client per process and caps its connection pool at five connections. Migrations execute as a controlled step before deployment. They are separate from build and startup.

Validation passed. The foundation migration was already applied. This release applied `20261207000000_catalogue_identity` and `20261207010000_transfer_receipt_reference`. The subsequent migration status exited zero and reported all three migrations up to date.

All three applied migration checksums match their repository SQL files. Both release indexes are present. The schema retains six UPDATE/DELETE trigger entries protecting append-only history tables.

## Seed strategy

`npm run db:seed` and Prisma's configured seed entry now both use `scripts/seed/run.ts`. The existing database contains the foundation and additive synthetic seed markers. A repeat seed exited zero and returned `ALREADY_APPLIED`, preserving existing records. Repeat seeding does not rotate account passwords or reset operational history.

Provision a fresh designated demo database locally before deploying it. Supply the explicit seed target acknowledgements, a private seed password and the fixed scenario clock from `.env.example`. The guard rejects `NODE_ENV=production` and `VERCEL_ENV=production`. There is no deployment-time seed or operational reset.

## Authentication callbacks

Credentials use `/api/auth/callback/credentials`. Successful login returns to the canonical `/dashboard` URL. This application passes `AUTH_SECRET` explicitly to NextAuth v4. HTTPS sessions use Secure, HttpOnly, SameSite=Lax cookies. Each protected request reloads active status, roles and memberships from PostgreSQL.

Use the canonical production URL for interactive operation. Additional Vercel deployment aliases can be subject to Vercel Authentication and can differ from the configured mutation origin. A temporary custom alias was removed after this distinction was verified. The generated production domain is publicly reachable through the application's login flow.

## Startup and health checks

For a Node server deployment, build first and start with the existing production script.

```sh
npm run build
npm run start
```

Vercel starts the generated Next.js functions. No long-lived background process is required.

- `GET /api/health` returns HTTP 200 with `{"status":"ok"}` for application liveness.
- `GET /api/health/ready` probes PostgreSQL through the pooled runtime client. It returns HTTP 200 with `{"status":"ready"}` or HTTP 503 with `{"status":"unavailable"}`.
- Both endpoints use `Cache-Control: no-store`. Readiness measures connectivity. Migration status remains a separate release check.

## Verification results

| Command or check | Actual result |
| --- | --- |
| `npm run lint` | Exit 0 |
| `npm run typecheck` | Exit 0 |
| `npm test` | Exit 0, 537 passed and 81 explicitly skipped |
| `npm run build` | Exit 0, Prisma generation and complete Next.js production build |
| `npm run db:validate` | Exit 0 |
| `npm run db:migrate` | Exit 0, two pending migrations applied |
| `npm exec prisma migrate status` | Exit 0, three migrations up to date |
| `npm run db:seed` | Exit 0, existing synthetic seed preserved |
| `vercel deploy --prod --yes` | Exit 0, remote production build READY |
| Health unit regressions | Three tests passed after first confirming the endpoints were missing |
| `git diff --check` | Exit 0 |

The first `npm run test:integration` run created and seeded a disposable schema, then encountered local Neon connectivity failures. It ended with 565 passed, 42 failed and 8 skipped. Cleanup also encountered `EHOSTUNREACH`. The original build was rebuilt while that first run was active.

A second run against the stable final build stalled on IPv6 database sockets. It was stopped with exit 143. Its identified disposable schema was removed explicitly. DNS returned IPv6 addresses ahead of IPv4 on the local machine.

`NODE_OPTIONS=--dns-result-order=ipv4first npm run test:integration` completed all 618 tests with 617 passed and one failed in 1326.50 seconds. The failing case was `Defect 4: accepts canonical AMBIENT and COLD_CHAIN storageStatus across full lifecycle while rejecting unsafe storage mismatches` in `tests/integration/phase-5-bugfixes.test.ts`. Prisma could not start the cold-chain dispatch transaction within the configured acquisition interval. The runner removed its disposable schema. The full suite result remains a failure, independently of the deployed smoke results.

## Deployed smoke tests

The deployment root and login page were opened in the in-app browser. Invalid credentials displayed the expected sign-in error. Authenticated checks exercise the deployed HTTPS application through its normal Auth.js and business HTTP endpoints, including server-rendered pages. These checks are separate from visual interaction with every authenticated screen.

All requested deployed smoke checks passed. The temporary HTTP smoke runner read credentials directly from the ignored local environment and emitted sanitized results only.

| Check | Observed result |
| --- | --- |
| Deployment opened | Root and login rendered in the in-app browser |
| Invalid login | Browser displayed the expected credential rejection |
| Valid login | All six canonical role accounts authenticated through deployed Auth.js callbacks |
| Session protection | Secure, HttpOnly and SameSite=Lax cookie attributes verified |
| Protected routes | Five dashboard pages redirected unauthenticated visitors to login and business APIs returned 401 |
| Dashboard | Authenticated page and scoped executive aggregation API returned 200 |
| Inventory | Authenticated page and scoped persisted inventory API returned 200 |
| Stockout prediction | Authenticated page and batch-aware forecast detail API returned 200 |
| Redistribution | Authenticated page and recommendation generation returned three feasible donors with cached routing and simulated costs |
| RBAC | Foreign inventory access and auditor mutation returned 403 |
| Transfer receipt | Two-unit proposal, independent approval, reservation, dispatch, transit and full receipt completed |
| Retry protection | Exact dispatch and receipt retries succeeded, while a duplicate delivery under a new key returned 409 |
| Persistence | A fresh login read COMPLETED status, and direct PostgreSQL reads confirmed the two-unit recipient increase and RESERVE, DISPATCH and TRANSFER_RECEIPT ledger events |
| Sign out | Session was cleared |

The retained smoke transfer is `c3310ccb-7ced-4d00-9dba-fc3ef5cf58af`. It moved two synthetic units from DEMO-B to DEMO-A and remains in the operational audit history. A local HTTP connection timed out after dispatch. The same persisted transfer was resumed to completion using IPv4-first DNS ordering. The smoke checks did not reset the dataset.

The isolated command `NODE_OPTIONS=--dns-result-order=ipv4first npm run test:integration -- tests/integration/phase-5-bugfixes.test.ts -t 'Defect 4:'` exited 1 with one failed and seven skipped. It logged `ECONNRESET` and the selected test reached its 120-second timeout. This remains an unresolved verification blocker. The release changes received an independent read-only review with no findings.

## Limitations and next task

This deployment is a synthetic-data demonstration with a frozen scenario clock. Routing and transport costs use the deterministic simulated fallback. AI explanations use deterministic templates because no external provider credentials were deployed. The health probe checks database connectivity and does not certify every business invariant.

The existing local synthetic database is shared with the hosted demo. Preview environments require separate provisioning. The public login uses the prototype's credentials flow. Operational authentication hardening and environment isolation require a subsequent release task.

The full local integration suite has one unresolved cold-chain transaction-acquisition failure. A focused rerun encountered a database connection reset and timed out. Earlier failed runs did not all finish disposable-schema cleanup. Two residual disposable test schemas were counted and require ownership reconciliation. The completed deployed smoke transfer is retained in append-only operational history.

The local build reports an ignored parent-directory lockfile. The database driver warns about future TLS-mode semantics. Vercel installation reports an unsupported ESLint release and package install-script notices, while its dependency audit reports zero vulnerabilities. These warnings remain visible in verification output.

Next recommended task is verification hardening. Resolve the cold-chain integration connection/acquisition timeouts and reconcile residual test schemas, then proceed with Phase 6B demo acceptance and environment isolation.
