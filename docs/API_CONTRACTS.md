# MediBridge — API Contracts

**Base path:** `/api/v1`  
**Format:** JSON  
**Authentication:** Auth.js session; all mutation endpoints require authenticated, authorised user.  
**Validation:** Zod at API boundary.  
**Dates:** ISO 8601 UTC.  
**Pagination:** page-based for prototype.

## 1. Shared response shapes

### Success
```ts
type ApiSuccess<T> = { data: T; meta?: { requestId: string } };
type Paginated<T> = {
  data: T[];
  pagination: { page: number; pageSize: number; total: number };
};
```

### Error
```ts
type ApiError = {
  error: {
    code: string;
    message: string;
    details?: unknown;
    requestId: string;
  };
};
```

Common codes: `UNAUTHENTICATED`, `FORBIDDEN`, `NOT_FOUND`, `VALIDATION_ERROR`, `INSUFFICIENT_STOCK`, `INVALID_STATE_TRANSITION`, `IDEMPOTENCY_CONFLICT`, `CONCURRENT_MODIFICATION`, `PROVIDER_UNAVAILABLE`, `INTERNAL_ERROR`.

## 2. Shared DTOs

```ts
type UUID = string;
type ISODateTime = string;
type Quantity = number; // integer base units unless medicine says otherwise

type FacilityDTO = {
  id: UUID; code: string; name: string; type: string; status: string;
  latitude: number | null; longitude: number | null;
  address: string | null; storageCapabilities: string[];
};

type MedicineDTO = {
  id: UUID; canonicalCode: string; genericName: string; displayName: string;
  strength: string; dosageForm: string; unitOfMeasure: string;
  category: string; criticality: "CRITICAL" | "HIGH" | "NORMAL" | "LOW";
  storageRequirements: string[];
};

type InventoryPositionDTO = {
  facilityId: UUID; medicineId: UUID;
  physicalQuantity: Quantity; reservedQuantity: Quantity;
  quarantinedQuantity: Quantity; expiredQuantity: Quantity;
  usableAvailableQuantity: Quantity;
  inTransitInboundQuantity: Quantity;
  asOf: ISODateTime;
};

type BatchDTO = {
  id: UUID; facilityId: UUID; medicineId: UUID; batchNumber: string;
  expiryDate: string; qualityStatus: string; physicalQuantity: Quantity;
  reservedQuantity: Quantity; quarantinedQuantity: Quantity;
  expiredQuantity: Quantity; usableAvailableQuantity: Quantity;
};

type ForecastDTO = {
  facilityId: UUID; medicineId: UUID; method: "ROLLING_AVERAGE" | "EXPONENTIAL_SMOOTHING";
  averageDailyUsage: number; projectedStockoutAt: ISODateTime | null;
  daysOfSupply: number | null; safetyStockBreachAt: ISODateTime | null;
  horizonDays: number; dataQuality: "SUFFICIENT" | "LIMITED" | "INSUFFICIENT";
  assumptions: string[]; reasonCodes: string[];
};

type RouteDTO = {
  originFacilityId: UUID; destinationFacilityId: UUID;
  straightLineDistanceKm: number | null; roadDistanceKm: number | null;
  travelDurationMinutes: number | null;
  source: "OSRM" | "OTHER_PROVIDER" | "CACHE" | "SIMULATED" | "UNAVAILABLE";
  retrievedAt: ISODateTime | null;
};

type TransportEstimateDTO = {
  preparationMinutes: number; handlingMinutes: number;
  travelMinutes: number; receivingMinutes: number;
  totalEtaMinutes: number | null; expectedArrivalAt: ISODateTime | null;
  deliveryDeadlineAt: ISODateTime | null; deadlineMarginMinutes: number | null;
  feasibility: "ON_TIME" | "LATE" | "UNKNOWN";
};

type CostEstimateDTO = {
  currency: string; fixedVehicleMinor: number; distanceCostMinor: number;
  handlingCostMinor: number; specialHandlingMinor: number;
  coldChainCostMinor: number; totalCostMinor: number | null;
  costPerUnitMinor: number | null; source: "CONFIGURED_SIMULATION" | "QUOTE" | "INCOMPLETE";
};

type DonorCandidateDTO = {
  donorFacility: FacilityDTO; feasible: boolean; rejectionCodes: string[];
  transferableQuantity: Quantity; batchAllocations: Array<{ batchId: UUID; quantity: Quantity; expiryDate: string }>;
  route: RouteDTO; transport: TransportEstimateDTO; cost: CostEstimateDTO;
  rankScore: number | null; rankFactors: Record<string, number | string>;
};

type RecommendationDTO = {
  id: UUID; recipientFacilityId: UUID; medicineId: UUID;
  requiredQuantity: Quantity; predictedStockoutAt: ISODateTime | null;
  priority: "CRITICAL" | "HIGH" | "MODERATE" | "LOW";
  reasonCodes: string[]; candidates: DonorCandidateDTO[];
  createdAt: ISODateTime;
};

type TransferDTO = {
  id: UUID; code: string; donorFacilityId: UUID; recipientFacilityId: UUID;
  medicineId: UUID; status: string; proposedQuantity: Quantity;
  approvedQuantity: Quantity | null; dispatchedQuantity: Quantity | null;
  receivedQuantity: Quantity; requiredBy: ISODateTime | null;
  estimatedArrivalAt: ISODateTime | null;
};

type ProcurementRecommendationDTO = {
  facilityId: UUID; medicineId: UUID; usableAvailableQuantity: Quantity;
  projectedDemandDuringLeadTime: Quantity; confirmedInboundQuantity: Quantity;
  safetyStockQuantity: Quantity; suggestedOrderQuantity: Quantity;
  supplierId: UUID | null; estimatedCostMinor: number | null; currency: string | null;
  reasonCodes: string[];
};
```

## 3. Endpoint catalogue

### Facilities
- `GET /facilities?page=&pageSize=&q=&type=&status=` → `Paginated<FacilityDTO>`
- `GET /facilities/:id` → `ApiSuccess<FacilityDTO>`
- `POST /facilities` (admin) body `{ code, name, type, address?, latitude?, longitude?, timezone?, storageCapabilities? }`
- `PATCH /facilities/:id` (admin) partial facility fields.

### Medicines
- `GET /medicines?page=&pageSize=&q=&category=&criticality=`
- `GET /medicines/:id`
- `POST /medicines` (admin) body medicine master fields.
- `PATCH /medicines/:id` (admin).

### Inventory
- `GET /facilities/:facilityId/inventory?medicineId=&q=&page=&pageSize=` → paginated inventory positions.
- `GET /facilities/:facilityId/medicines/:medicineId/batches`
- `GET /batches/:batchId`
- `POST /inventory/receipts` body `{ facilityId, medicineId, batchNumber, expiryDate, quantity, reason, idempotencyKey }`
- `POST /inventory/consumption` body `{ facilityId, medicineId, batchAllocations: [{ batchId, quantity }], consumedAt, reason, idempotencyKey }`
- `POST /inventory/adjustments` body `{ facilityId, batchId, quantityDelta, reason, idempotencyKey }` (permission-gated; reason mandatory)
- `POST /batches/:batchId/quarantine` body `{ quantity, reason, idempotencyKey }`
- `POST /batches/:batchId/release-quarantine` body `{ quantity, reason, idempotencyKey }`

### Consumption and intelligence
- `GET /facilities/:facilityId/medicines/:medicineId/consumption?from=&to=&granularity=day`
- `GET /intelligence/stockout?facilityId=&medicineId=&priority=`
- `GET /intelligence/stockout/:facilityId/:medicineId`
- `GET /intelligence/expiry?facilityId=&withinDays=`
- `GET /intelligence/emergency?facilityId=&priority=`
- `POST /intelligence/recalculate` (scoped permission) body `{ facilityIds?: UUID[], medicineIds?: UUID[] }`; response `{ jobStatus: "COMPLETED", calculatedAt }` for synchronous prototype.

### Redistribution
- `POST /redistribution/recommendations` body `{ recipientFacilityId, medicineId, requiredQuantity?, requiredBy?, maxCandidates? }`
- Response `ApiSuccess<RecommendationDTO>`.
- `GET /redistribution/recommendations?status=&facilityId=`
- `GET /redistribution/recommendations/:id`
- `POST /redistribution/recommendations/:id/refresh` body `{}`.

### Logistics
- `POST /logistics/route-estimates` body `{ originFacilityId, destinationFacilityId, departureAt?, transportProfile? }` → route + provenance.
- `POST /logistics/transport-estimates` body `{ route, preparationMinutes, handlingMinutes, receivingMinutes, requiredBy? }`.
- `POST /logistics/cost-estimates` body `{ roadDistanceKm, quantity, currency, pricingProfileId, specialHandling?, coldChain? }`.

### Transfers
- `POST /transfers` body `{ recommendationId?, donorFacilityId, recipientFacilityId, medicineId, proposedQuantity, requiredBy?, reason }` → `TransferDTO` in `PROPOSED`.
- `POST /transfers/:id/submit` body `{ idempotencyKey }` → pending approval.
- `POST /transfers/:id/approve` body `{ approvedQuantity, note?, idempotencyKey }`.
- `POST /transfers/:id/reject` body `{ reason, idempotencyKey }`.
- `POST /transfers/:id/dispatch` body `{ dispatchedAt?, batchAllocations: [{ batchId, quantity }], note?, idempotencyKey }`.
- `POST /transfers/:id/receive` body `{ receivedAt?, batchReceipts: [{ transferLineBatchId, quantity, condition }], note?, idempotencyKey }`.
- `POST /transfers/:id/cancel` body `{ reason, idempotencyKey }`.
- `GET /transfers?facilityId=&status=&page=&pageSize=`
- `GET /transfers/:id` → transfer detail and event timeline.

### Procurement
- `GET /procurement/recommendations?facilityId=`
- `POST /procurement/recommendations/generate` body `{ facilityId, medicineIds?: UUID[] }`
- `POST /purchase-orders` body `{ facilityId, supplierId, lines: [{ medicineId, quantity, unitCostMinor }], currency, reason }`
- `POST /purchase-orders/:id/submit`
- `POST /purchase-orders/:id/approve`
- `POST /purchase-orders/:id/receive` body `{ lines: [{ lineId, quantity, batchNumber, expiryDate }], idempotencyKey }`
- `GET /purchase-orders/:id`

### Simulation, explanations and audit
- `POST /simulations` body `{ name, scenarioType, inputs }` → `SimulationRunDTO`; must not mutate operational inventory.
- `GET /simulations/:id`
- `POST /explanations` body `{ recommendationId?; transferId? }` → explanation from structured facts.
- `GET /audit-events?facilityId=&entityType=&entityId=&from=&to=&page=&pageSize=` (auditor/admin).

## 4. Mutation rules

- Every stock mutation requires idempotency key and reason.
- Server derives user and facility scope from session, never from trusted client claims.
- Quantity checks occur inside database transaction.
- Transfer approval checks separation of duties.
- Dispatch can only use approved/reserved allocations.
- Receipt cannot exceed dispatched-unreceived quantity.
- Procurement receipt creates batch and ledger receipt events.
- Simulation endpoints operate on copied input snapshots only.

## 5. Example error response

```json
{
  "error": {
    "code": "INSUFFICIENT_STOCK",
    "message": "The requested quantity exceeds eligible available stock.",
    "details": { "requested": 20, "available": 12 },
    "requestId": "req_example"
  }
}
```
