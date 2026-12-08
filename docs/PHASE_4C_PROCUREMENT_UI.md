# Phase 4C — MediBridge Procurement Intelligence Centre UI

**Status:** Implemented on branch `antigravity/procurement-ui` (worktree `/Users/dharaksh/Projects/MediBridge-procurement-ui`) starting from Phase 3H verified baseline `a5c43d6`.

**Assigned Routes:** `/procurement`, `/procurement/[id]`

**Assigned Component Directory:** `src/components/procurement/**`

---

## 1. Scope Implemented

- **`/procurement`** (`src/app/(dashboard)/procurement/page.tsx` + `src/components/procurement/procurement-centre-client.tsx`):
  - Server-side `requirePrincipal()` session gate (`401` -> `/login`) and fail-closed `Facility` lookup via Prisma.
  - Supports cross-screen URL filters (`facilityId`, `medicineId`, `status`, `tab`, `q`, `selected`) synced with `ShellSyncBridge`.
  - **KPI Summary Row:** Medicines needing replenishment, estimated replenishment spend (`SYNTHETIC` INR), live Purchase Order pipeline counts across all 4 lifecycle stages, and excluded unconfirmed transfer/PO units.
  - **Replenishment Recommendations Workspace:** Displays medicine requiring replenishment, current usable stock (`VERIFIED`), projected stock (`ESTIMATED`), average daily usage + `DataQualityBadge`, supplier lead time, confirmed incoming orders, approved incoming transfers, explicitly segregated excluded unapproved transfers/POs, safety stock floor, suggested order quantity, estimated purchase cost, and suggested procurement date.
  - **Inline Calculation Inspector & Order Builder:** Inspect deterministic calculation breakdown, compare and select suppliers (`GET /api/v1/suppliers`), modify proposed quantity strictly within supplier MOQ/pack rules and `PROCUREMENT_OFFICER` / `PLATFORM_ADMIN` permissions, save draft PO (`POST /api/v1/purchase-orders`), submit purchase request (`POST /api/v1/purchase-orders/:id/submit`), or dismiss recommendations with mandatory operational reason.
  - **Live Purchase Orders & Status Tracking Tab:** Queries live `GET /api/v1/purchase-orders` and distinguishes **Proposed** (`DRAFT`, `SUBMITTED` — unconfirmed), **Approved** (`APPROVED` — confirmed inbound), **Dispatched / Ordered** (`ORDERED` — confirmed inbound with partial-receipt progress), and **Received** (`RECEIVED`).
  - **Manual Requisition Modal** + **CSV Export**.

- **`/procurement/[id]`** (`src/app/(dashboard)/procurement/[id]/page.tsx` + `src/components/procurement/procurement-detail-client.tsx`):
  - Server-side `requirePrincipal()` gate + `uuidSchema` validation (`404` `ErrorState` on invalid UUID without querying DB).
  - Resolves live `GET /api/v1/purchase-orders/:id` first (displaying `PurchaseOrderDetailPanel` with the 4-stage lifecycle stepper, separation-of-duties `Approve` / `Reject` actions, `Submit` action, partial/full `Receive Delivery` modal committing to `POST /api/v1/purchase-orders/:id/receive`, and linked `GET /api/v1/intelligence/stockout` context), or falls back to `ProcurementRecommendation` detail (`ProcurementCalculationInspector` full view) when `id` refers to a recommendation.

---

## 2. Consumed Contracts & Architectural Guardrails

- Zero shared contracts (`src/contracts/*`), Prisma models (`prisma/schema.prisma`), auth/RBAC policy files (`src/server/*`), API route handlers (`src/app/api/*`), or domain engines (`src/domain/*`) were modified.
- **No Frontend Procurement Calculations:** The frontend does not compute `projectedDemandDuringLeadTime`, `projectedStock`, `suggestedOrderQuantity`, `suggestedProcurementDate`, `safetyStockQuantity`, or authoritative order subtotals. When bare backend `ProcurementRecommendationDTO` objects omit `projectedStockAtLeadTime` or `suggestedProcurementDate`, the UI displays `"Pending"` / `"Awaiting backend projection"` rather than computing values client-side. Quantity edits display a client line preview (`qty × unitCostMinor`) explicitly labeled as preview-only pending server calculation.
- **Unapproved Transfer Exclusion:** Unapproved transfers (`PROPOSED`, `PENDING_APPROVAL`) and unapproved POs (`DRAFT`, `SUBMITTED`) are strictly isolated in `"Unapproved Pipeline (Excluded)"` and never added to `confirmedInboundQuantity`.
- **RBAC & Separation of Duties:** UI action visibility mirrors `src/server/permissions/policy.ts` (`requirePurchaseOrderPermission`): `PROCUREMENT_OFFICER` / `PLATFORM_ADMIN` create/submit; a *different* `FACILITY_MANAGER` / `PROCUREMENT_OFFICER` / `PLATFORM_ADMIN` (`createdById !== actor.id`) approves; `INVENTORY_OFFICER` / `FACILITY_MANAGER` / `PLATFORM_ADMIN` receives; `AUDITOR` is strictly read-only.

---

## 3. Backend Dependencies & Preview Behavior

| Capability | Documented Endpoint | Current Runtime Behavior |
|---|---|---|
| List purchase orders | `GET /api/v1/purchase-orders` | **Live** PostgreSQL + Auth.js |
| Get PO detail | `GET /api/v1/purchase-orders/:id` | **Live** PostgreSQL + Auth.js |
| Create / Submit / Approve / Receive PO | `POST /api/v1/purchase-orders*` | **Live** PostgreSQL + Auth.js + Idempotency + SoD |
| List suppliers & offers | `GET /api/v1/suppliers` | **Live** PostgreSQL + Auth.js |
| Stock & inbound context | `GET /api/v1/intelligence/stockout` | **Live** PostgreSQL + Auth.js |
| Reject submitted PO | `POST /api/v1/purchase-orders/:id/reject` | Not yet in `PurchaseOrderStatus` enum (`DRAFT/SUBMITTED/APPROVED/ORDERED/RECEIVED`); returns honest notice on `404`/`405`/`501` without mutating state |
| List / Generate procurement recommendations | `GET /api/v1/procurement/recommendations`, `POST /api/v1/procurement/recommendations/generate` | Serves typed static `ProcurementRecommendationDTO` previews ONLY when backend returns unmounted `404` HTML / `405` / `501`; never falls back on `401`/`403`/`409`/`422`/`500` |
