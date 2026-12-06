# MediBridge — Architecture Decision Record

## ADR-001: Modular monolith
**Decision:** One Next.js application and one PostgreSQL database with modular domain boundaries.  
**Reason:** Five-day hackathon timeline; lower operational complexity and easier integration.  
**Consequence:** Enforce module ownership and avoid circular dependencies.

## ADR-002: PostgreSQL is the source of truth
**Decision:** Neon PostgreSQL stores master data, inventory, ledger, workflow and audit.  
**Reason:** Relational consistency and transactional stock operations.  
**Consequence:** All authoritative mutations pass through server-side services and transactions.

## ADR-003: Append-only inventory ledger
**Decision:** Every stock movement is recorded as an immutable ledger event.  
**Reason:** Traceability, reconciliation and prevention of silent balance edits.  
**Consequence:** Corrections require compensating events; balance convention must be consistent.

## ADR-004: Deterministic baseline forecasting
**Decision:** Start with rolling average and optional exponential smoothing.  
**Reason:** Explainable, testable and achievable without training data.  
**Consequence:** Forecasts are estimates; display data quality and assumptions.

## ADR-005: AI is explanatory, not authoritative
**Decision:** LLM may explain structured results; it cannot calculate authoritative quantities, approve transfers or mutate stock.  
**Reason:** Reproducibility, safety and auditability.  
**Consequence:** Template explanations are mandatory fallback.

## ADR-006: Routing provider adapter with simulated fallback
**Decision:** Isolate OSRM-compatible routing behind an interface; use deterministic fixtures when unavailable.  
**Reason:** Demo reliability and provider independence.  
**Consequence:** Every route carries provenance; straight-line and road distance remain distinct.

## ADR-007: Human approval for operational actions
**Decision:** Transfers and purchase orders require authorised human approval.  
**Reason:** Prototype is decision support, not autonomous supply-chain execution.  
**Consequence:** Implement role scope, separation of duties and audit trail.

## ADR-008: Synthetic data only
**Decision:** No patient data or real facility inventory is used.  
**Reason:** Hackathon scope and privacy.  
**Consequence:** All demo data and logistics pricing must be labelled synthetic/simulated.

## ADR-009: Shared contracts have a single owner
**Decision:** Codex lead owns Prisma schema, migrations, DTOs and API contracts.  
**Reason:** Prevent parallel agents from creating incompatible models.  
**Consequence:** Other agents work against approved contracts and submit change proposals.

## 10. Open decisions to resolve before implementation
1. Choose UUID or CUID2 consistently.
2. Confirm Prisma major version and exact Neon adapter/connection configuration.
3. Confirm Auth.js provider and password strategy for seeded demo users.
4. Decide whether inventory ledger stores signed deltas, bucket movements, or both; ensure reconciliation.
5. Define facility timezone policy for expiry date boundaries.
6. Define minimum remaining shelf life per recipient/medicine; no universal default should be presented as clinical policy.
7. Choose currency and synthetic pricing profile for demo.
8. Decide if OSRM public endpoint is used or only simulated route fixtures; do not depend on public service availability.
9. Confirm whether map tiles are available without an API key and comply with provider usage policy.
10. Confirm exact transfer state transitions for post-dispatch cancellation/loss/damage.
11. Define how partial receipt discrepancies are resolved.
12. Confirm which user roles can approve transfers and purchase orders in demo.
13. Decide whether to include optional Gemini API integration or template-only explanations.
14. Define forecast window, alpha and data sufficiency threshold in configuration.
15. Confirm demo clock and seed reset approach.
