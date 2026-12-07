import type {
  FacilityDTO,
  ForecastDTO,
  InventoryPositionDTO,
  MedicineDTO,
} from "@/contracts/dto";
import type { DataProvenance, ForecastHorizonDays } from "@/components/shared/types";

export type StockoutRiskLevel = "CRITICAL" | "HIGH" | "MODERATE" | "LOW";

export type StockoutConditionStatus =
  | "ACTUAL_STOCKOUT"
  | "PREDICTED_STOCKOUT"
  | "SAFETY_STOCK_BREACH"
  | "INSUFFICIENT_DATA"
  | "HEALTHY";

export type ForecastMethod = ForecastDTO["method"];

export type MitigationActionType =
  | "REDISTRIBUTE"
  | "PROCURE"
  | "MONITOR"
  | "COLLECT_DATA";

export interface HistoricalConsumptionPoint {
  date: string;
  dayOffset: number;
  quantity: number | null;
  observed: boolean;
  source: string;
  confidence: number | null;
}

export interface ForecastSeriesPoint {
  date: string;
  dayOffset: number;
  rollingAverageDemand: number | null;
  exponentialSmoothingDemand: number | null;
  activeForecastDemand: number | null;
}

export interface ProjectedInventoryPoint {
  date: string;
  dayOffset: number;
  projectedUsableStock: number | null;
  confirmedIncomingUnits: number;
  incomingReferences: string[];
  safetyStockThreshold: number;
  forecastedDemand: number | null;
  isSafetyBreach: boolean;
  isStockoutDay: boolean;
}

export interface ConfirmedInboundItem {
  id: string;
  referenceCode: string;
  sourceType: "TRANSFER" | "PURCHASE_ORDER";
  status:
    | "RESERVED"
    | "DISPATCHED"
    | "IN_TRANSIT"
    | "PARTIALLY_RECEIVED"
    | "APPROVED"
    | "ORDERED";
  quantityRemaining: number;
  expectedArrivalAt: string;
  originLabel: string;
}

export interface UnconfirmedInboundItem {
  id: string;
  referenceCode: string;
  sourceType: "TRANSFER" | "PURCHASE_ORDER";
  status: "PROPOSED" | "PENDING_APPROVAL" | "DRAFT" | "SUBMITTED";
  quantity: number;
  note: string;
}

export interface ForecastMethodVariant {
  method: ForecastMethod;
  label: string;
  lookbackDays: number;
  alpha?: number;
  averageDailyUsage: number | null;
  daysOfSupply: number | null;
  projectedStockoutAt: string | null;
  safetyStockBreachAt: string | null;
  assumptions: string[];
  reasonCodes: string[];
}

export interface DataCoverageMetrics {
  observedDays: number;
  totalWindowDays: number;
  missingDays: number;
  summary: string;
}

export interface StockoutRiskItem {
  id: string;
  facility: FacilityDTO;
  medicine: MedicineDTO;
  inventory: InventoryPositionDTO;
  safetyStockQuantity: number;
  deliverySafetyBufferMinutes: number;
  forecast: ForecastDTO;
  /** Null when insufficient forecasting data or ADU <= 0 so UI never renders fake 0/day. */
  averageDailyUsageDisplay: number | null;
  riskLevel: StockoutRiskLevel;
  conditionStatus: StockoutConditionStatus;
  dataCoverage: DataCoverageMetrics;
  confirmedInboundSupply: ConfirmedInboundItem[];
  confirmedInboundTotal: number;
  nextConfirmedArrivalAt: string | null;
  unconfirmedSupply: UnconfirmedInboundItem[];
  deliveryDeadlineAt: string | null;
  recommendedMitigation: MitigationActionType;
  asOf: string;
  provenance: DataProvenance;
  isMockFixture: boolean;
  aiAdvisoryNarrative: string;
}

export interface StockoutDetailPayload extends StockoutRiskItem {
  historicalConsumption: HistoricalConsumptionPoint[];
  forecastSeries: ForecastSeriesPoint[];
  projectedInventorySeries: ProjectedInventoryPoint[];
  methodVariants: Record<ForecastMethod, ForecastMethodVariant>;
}

export interface StockoutFiltersState {
  facilityId: string | null;
  medicineId: string | null;
  priority: StockoutRiskLevel | "ALL";
  conditionStatus: StockoutConditionStatus | "ALL";
  horizon: ForecastHorizonDays;
  query: string;
}

export interface StockoutQueryMetadata {
  source: "LIVE_API" | "MOCK_PREVIEW";
  asOf: string;
  totalCount: number;
  notice?: string;
}
