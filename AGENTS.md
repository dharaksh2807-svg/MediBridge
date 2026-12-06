# AGENTS.md — MediBridge Engineering Instructions

## Project context
MediBridge is a synthetic-data, AI-assisted medicine supply intelligence prototype. Read `docs/PROJECT_SPEC.md`, `docs/ARCHITECTURE.md`, `docs/DATABASE_SCHEMA.md`, `docs/API_CONTRACTS.md` and `docs/ALGORITHMS.md` before implementing related work.

## Approved stack
- Next.js App Router
- TypeScript
- PostgreSQL on Neon
- Prisma
- Auth.js
- Tailwind CSS and shadcn/ui
- Recharts
- Leaflet
- OSRM-compatible routing adapter with deterministic simulated fallback
- Vercel

Do not change the stack without explicit approval.

## Architecture constraints
- Modular monolith; no microservices.
- PostgreSQL is authoritative.
- Inventory mutations are transactional and ledger-backed.
- Domain calculations are deterministic and independently testable.
- AI explains structured results; it does not invent facts, calculate authoritative stock or approve operations.
- Synthetic data only; never introduce patient data.
- Clearly label estimated, simulated, provider-derived and verified data.
- External routing/LLM services must be optional; core demo must work without them.

## Ownership and collaboration
- Codex lead owns Prisma schema/migrations, shared DTOs, API contracts, backend services and final integration.
- Antigravity owns assigned UI routes/components.
- Gemini Hydrogen owns assigned pure domain functions and tests.
- Gemini Neon is read-only reviewer unless explicitly assigned a separate fix branch.
- Never edit files outside assigned ownership.
- Never have two agents write the same file concurrently.
- Shared contract/schema changes require Codex lead approval and a documented decision.
- Keep `main` stable; use feature branches/worktrees for parallel coding.

## Security and correctness
- Validate all input server-side (Zod or approved equivalent).
- Enforce role and facility scope on server for every protected operation.
- Do not expose secrets in client code, prompts, logs or commits.
- Use idempotency for stock-changing operations.
- Check stock inside database transaction.
- Prevent duplicate dispatch and receipt.
- Preserve ledger and audit events; use compensating events instead of editing history.
- Simulation must not mutate operational inventory.
- Do not represent straight-line distance as road distance.
- Do not represent estimated ETA or synthetic cost as verified/live.
- Do not infer clinical criticality with an LLM.

## Quality requirements
- Add unit tests for pure domain logic.
- Add integration tests for database transactions, RBAC and state transitions.
- Run lint, typecheck, tests and build relevant to the change.
- Do not suppress errors merely to pass a build.
- Report exact commands and actual outcomes.
- Preserve working functionality and inspect diffs before merge.

## Required completion report
Report task ID, branch/worktree, files created/modified, tests and exact results, typecheck/lint/build results, assumptions, known limitations, blockers, commit SHA and next recommended task.

## Documentation source of truth
The approved documents in `docs/` are authoritative. If an inconsistency is found, stop and propose a correction rather than silently inventing a new rule.


## Phase 0C.2 approved contract (binding)
Read `docs/IMPLEMENTATION_CONTRACT.md` before any implementation. It is the binding resolution of approved Phase 0A/0B conflicts. Canonical roles are PLATFORM_ADMIN, FACILITY_MANAGER, INVENTORY_OFFICER, LOGISTICS_COORDINATOR, PROCUREMENT_OFFICER and AUDITOR. Use UUID IDs; Neon pooled URL for runtime and direct URL for migrations; INR simulated costs; fixed injected `scenarioAsOf` clock. Follow the contract's inventory bucket deltas, IdempotencyRecord, transaction locking, transfer lifecycle, receipt/discrepancy, permissions, redistribution and error rules. Do not revive the removed InboundSupply model or single-column unique ledger idempotency key. Phase 0C.3 independent verification was explicitly skipped by the owner; Phase 0D freeze authorizes Phase 1 under the binding contract.
