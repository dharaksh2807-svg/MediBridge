import {
  FIXED_TEST_AS_OF,
  FIXED_TEST_LOCAL_DATE,
  FIXED_TEST_TIMEZONE,
  type BatchInput,
  type CoreAlgorithmFixture,
} from "./types";

export type ExpiryFefoInput = {
  asOf: string;
  facilityTimezone: string;
  asOfFacilityDate: string;
  batches: BatchInput[];
  recipientAdu?: number;
  donorAdu?: number;
  minRemainingShelfLifeDays?: number | null;
  expectedArrivalDate?: string;
  requestedQuantity?: number;
};

export type ExpiryFefoExpected = {
  usableByBatchNumber?: Record<string, number>;
  fefoEligibleOrder?: string[];
  allocatedBatches?: Array<{ batchNumber: string; quantity: number }>;
  potentiallyUnusedByBatchNumber?: Record<string, number>;
  requiresHumanReview?: boolean;
  reasonCodes: string[];
  rejectionCodes?: string[];
};

export const EXPIRY_FEFO_FIXTURES: readonly CoreAlgorithmFixture<
  ExpiryFefoInput,
  ExpiryFefoExpected
>[] = [
  {
    id: "EF-01-YESTERDAY-TODAY-TOMORROW-TIMEZONE",
    category: "EXPIRY_FEFO",
    title: "Expiry date evaluated against facility-local date across UTC midnight boundary",
    status: "DETERMINISTIC",
    specReferences: [
      "docs/ALGORITHMS.md §5, §12 rule 2, §13 ('Batch expires today / yesterday / tomorrow under chosen timezone rule')",
      "docs/IMPLEMENTATION_CONTRACT.md §2.2, §9",
    ],
    input: {
      // 2026-12-05T19:00:00.000Z is 2026-12-06 00:30:00 IST in Asia/Kolkata (+05:30)
      asOf: "2026-12-05T19:00:00.000Z",
      facilityTimezone: FIXED_TEST_TIMEZONE,
      asOfFacilityDate: "2026-12-06",
      batches: [
        {
          id: "00000000-0000-4000-8000-000000000301",
          batchNumber: "EF-YESTERDAY",
          expiryDate: "2026-12-05",
          receivedAt: "2026-09-01T08:00:00.000Z",
          qualityStatus: "RELEASED",
          physicalQuantity: 20,
          reservedQuantity: 0,
          quarantinedQuantity: 0,
          expiredQuantity: 0,
        },
        {
          id: "00000000-0000-4000-8000-000000000302",
          batchNumber: "EF-TODAY",
          expiryDate: "2026-12-06",
          receivedAt: "2026-09-02T08:00:00.000Z",
          qualityStatus: "RELEASED",
          physicalQuantity: 15,
          reservedQuantity: 0,
          quarantinedQuantity: 0,
          expiredQuantity: 0,
        },
        {
          id: "00000000-0000-4000-8000-000000000303",
          batchNumber: "EF-TOMORROW",
          expiryDate: "2026-12-07",
          receivedAt: "2026-09-03T08:00:00.000Z",
          qualityStatus: "RELEASED",
          physicalQuantity: 10,
          reservedQuantity: 0,
          quarantinedQuantity: 0,
          expiredQuantity: 0,
        },
      ],
    },
    expected: {
      usableByBatchNumber: {
        "EF-YESTERDAY": 0,
        "EF-TODAY": 15,
        "EF-TOMORROW": 10,
      },
      fefoEligibleOrder: ["EF-TODAY", "EF-TOMORROW"],
      reasonCodes: [],
    },
    explanation:
      "At 2026-12-05T19:00:00.000Z, the UTC date is 2026-12-05, but the facility-local date in Asia/Kolkata (+05:30) is already 2026-12-06. Under expiryDate < asOfFacilityDate, EF-YESTERDAY (2026-12-05) is expired (usable = 0 even though expiredQuantity = 0 in DB), while EF-TODAY (2026-12-06) and EF-TOMORROW (2026-12-07) remain usable.",
    boundaryConditions: [
      "UTC date (2026-12-05) differs from facility-local date (2026-12-06) — catches any bug using asOf.toISOString().slice(0, 10).",
      "Real-time expiry overrides stale expiredQuantity = 0 before a formal EXPIRE ledger event runs.",
      "expiryDate === asOfFacilityDate is still usable; strict < marks expired.",
    ],
  },
  {
    id: "EF-02-EXCLUDED-BUCKETS-AND-QUALITY-STATUS",
    category: "EXPIRY_FEFO",
    title: "Non-RELEASED, quarantined, reserved, and expired quantities excluded from usable & FEFO",
    status: "DETERMINISTIC",
    specReferences: [
      "docs/ALGORITHMS.md §1, §5, §13 ('Quarantined and expired stock excluded')",
      "docs/IMPLEMENTATION_CONTRACT.md §2.1, §2.2",
      "docs/TEST_PLAN.md INV-04, INV-05, EXP-02",
    ],
    input: {
      asOf: FIXED_TEST_AS_OF,
      facilityTimezone: FIXED_TEST_TIMEZONE,
      asOfFacilityDate: FIXED_TEST_LOCAL_DATE,
      batches: [
        {
          id: "00000000-0000-4000-8000-000000000311",
          batchNumber: "EF-PENDING-QC",
          expiryDate: "2027-01-10",
          receivedAt: "2026-10-01T08:00:00.000Z",
          qualityStatus: "PENDING_QC",
          physicalQuantity: 50,
          reservedQuantity: 0,
          quarantinedQuantity: 0,
          expiredQuantity: 0,
        },
        {
          id: "00000000-0000-4000-8000-000000000312",
          batchNumber: "EF-FULL-QUARANTINE",
          expiryDate: "2027-01-12",
          receivedAt: "2026-10-02T08:00:00.000Z",
          qualityStatus: "RELEASED",
          physicalQuantity: 30,
          reservedQuantity: 0,
          quarantinedQuantity: 30,
          expiredQuantity: 0,
        },
        {
          id: "00000000-0000-4000-8000-000000000313",
          batchNumber: "EF-PARTIAL-BLOCKED",
          expiryDate: "2027-01-15",
          receivedAt: "2026-10-03T08:00:00.000Z",
          qualityStatus: "RELEASED",
          physicalQuantity: 100,
          reservedQuantity: 25,
          quarantinedQuantity: 15,
          expiredQuantity: 0,
        },
      ],
    },
    expected: {
      usableByBatchNumber: {
        "EF-PENDING-QC": 0,
        "EF-FULL-QUARANTINE": 0,
        "EF-PARTIAL-BLOCKED": 60,
      },
      fefoEligibleOrder: ["EF-PARTIAL-BLOCKED"],
      reasonCodes: [],
    },
    explanation:
      "EF-PENDING-QC has qualityStatus !== RELEASED so usable = 0. EF-FULL-QUARANTINE has 30 - 30 = 0. EF-PARTIAL-BLOCKED has 100 - 25 - 15 - 0 = 60 and is the sole eligible FEFO batch.",
    boundaryConditions: [
      "PENDING_QC batch has earlier expiryDate than RELEASED batch and must still be excluded.",
      "Disjoint blocked subsets: reserved (25) + quarantined (15) = 40 <= physical (100).",
    ],
  },
  {
    id: "EF-03-FEFO-TIE-BREAK-ORDER",
    category: "EXPIRY_FEFO",
    title: "Equal-expiry FEFO tie-breaks by receivedAt ASC, then stable UUID id ASC",
    status: "DETERMINISTIC",
    specReferences: [
      "docs/ALGORITHMS.md §5 line 76, §13 ('Equal expiry FEFO tie-break')",
      "docs/TEST_PLAN.md EXP-01",
    ],
    input: {
      asOf: FIXED_TEST_AS_OF,
      facilityTimezone: FIXED_TEST_TIMEZONE,
      asOfFacilityDate: FIXED_TEST_LOCAL_DATE,
      requestedQuantity: 35,
      batches: [
        {
          id: "00000000-0000-4000-8000-000000000323",
          batchNumber: "EF-TIE-ID-B",
          expiryDate: "2027-02-01",
          receivedAt: "2026-11-10T10:00:00.000Z",
          qualityStatus: "RELEASED",
          physicalQuantity: 20,
          reservedQuantity: 0,
          quarantinedQuantity: 0,
          expiredQuantity: 0,
        },
        {
          id: "00000000-0000-4000-8000-000000000322",
          batchNumber: "EF-TIE-ID-A",
          expiryDate: "2027-02-01",
          receivedAt: "2026-11-10T10:00:00.000Z",
          qualityStatus: "RELEASED",
          physicalQuantity: 20,
          reservedQuantity: 0,
          quarantinedQuantity: 0,
          expiredQuantity: 0,
        },
        {
          id: "00000000-0000-4000-8000-000000000324",
          batchNumber: "EF-EARLIER-RECEIVED",
          expiryDate: "2027-02-01",
          receivedAt: "2026-11-05T10:00:00.000Z",
          qualityStatus: "RELEASED",
          physicalQuantity: 20,
          reservedQuantity: 0,
          quarantinedQuantity: 0,
          expiredQuantity: 0,
        },
      ],
    },
    expected: {
      fefoEligibleOrder: ["EF-EARLIER-RECEIVED", "EF-TIE-ID-A", "EF-TIE-ID-B"],
      allocatedBatches: [
        { batchNumber: "EF-EARLIER-RECEIVED", quantity: 20 },
        { batchNumber: "EF-TIE-ID-A", quantity: 15 },
      ],
      reasonCodes: [],
    },
    explanation:
      "All three batches share expiryDate = 2027-02-01. EF-EARLIER-RECEIVED (received 2026-11-05) ranks first despite having the lexicographically highest UUID. EF-TIE-ID-A and EF-TIE-ID-B share identical receivedAt (2026-11-10T10:00:00.000Z), so UUID ascending breaks the tie (...322 before ...323). Allocating 35 units splits across 20 + 15.",
    boundaryConditions: [
      "Input array is intentionally unsorted to verify deterministic sorting.",
      "Two-level tie-break: same expiryDate -> receivedAt ASC; same expiryDate + receivedAt -> id ASC.",
      "Split allocation across two batches (20 + 15 = 35), leaving EF-TIE-ID-B untouched.",
    ],
  },
  {
    id: "EF-04-SHELF-LIFE-DEMAND-CAP",
    category: "EXPIRY_FEFO",
    title: "Per-batch transfer quantity capped by floor(remainingShelfLifeDaysAtArrival * recipientADU)",
    status: "DETERMINISTIC",
    specReferences: [
      "docs/ALGORITHMS.md §12 rule 6",
      "docs/IMPLEMENTATION_CONTRACT.md §6",
    ],
    input: {
      asOf: FIXED_TEST_AS_OF,
      facilityTimezone: FIXED_TEST_TIMEZONE,
      asOfFacilityDate: FIXED_TEST_LOCAL_DATE,
      expectedArrivalDate: "2026-12-06",
      recipientAdu: 2.5,
      minRemainingShelfLifeDays: 10,
      requestedQuantity: 50,
      batches: [
        {
          id: "00000000-0000-4000-8000-000000000331",
          batchNumber: "EF-SHORT-REJECT",
          expiryDate: "2026-12-15", // 9 days < min 10
          receivedAt: "2026-10-01T08:00:00.000Z",
          qualityStatus: "RELEASED",
          physicalQuantity: 40,
          reservedQuantity: 0,
          quarantinedQuantity: 0,
          expiredQuantity: 0,
        },
        {
          id: "00000000-0000-4000-8000-000000000332",
          batchNumber: "EF-CAPPED-NEAR",
          expiryDate: "2026-12-17", // 11 days >= min 10 -> floor(11 * 2.5) = 27
          receivedAt: "2026-10-05T08:00:00.000Z",
          qualityStatus: "RELEASED",
          physicalQuantity: 40,
          reservedQuantity: 0,
          quarantinedQuantity: 0,
          expiredQuantity: 0,
        },
        {
          id: "00000000-0000-4000-8000-000000000333",
          batchNumber: "EF-LONG-FILL",
          expiryDate: "2027-06-01",
          receivedAt: "2026-10-10T08:00:00.000Z",
          qualityStatus: "RELEASED",
          physicalQuantity: 40,
          reservedQuantity: 0,
          quarantinedQuantity: 0,
          expiredQuantity: 0,
        },
      ],
    },
    expected: {
      allocatedBatches: [
        { batchNumber: "EF-CAPPED-NEAR", quantity: 27 },
        { batchNumber: "EF-LONG-FILL", quantity: 23 },
      ],
      reasonCodes: ["INSUFFICIENT_SHELF_LIFE"],
      rejectionCodes: [],
    },
    explanation:
      "Using exclusive calendar-day difference (expiryDate - arrivalDate): EF-SHORT-REJECT has 9 days (< 10 minRemainingShelfLifeDays) and is skipped. EF-CAPPED-NEAR has 11 days (>= 10), so its demand cap is floor(11 * 2.5) = floor(27.5) = 27 units (even though 40 are usable). The remaining 23 units of the 50-unit need are allocated from EF-LONG-FILL.",
    boundaryConditions: [
      "9 days vs 10-day minimum tests off-by-one rejection boundary.",
      "Fractional product (11 * 2.5 = 27.5) verifies Math.floor (27), never Math.round (28).",
      "Note: depends on exclusive day-difference convention (see AMB-06 for inclusive-day review).",
    ],
  },
  {
    id: "EF-05-NULL-MIN-SHELF-LIFE-POLICY",
    category: "EXPIRY_FEFO",
    title: "Null StockPolicy.minRemainingShelfLifeDays emits SHELF_LIFE_POLICY_MISSING without inventing a default",
    status: "DETERMINISTIC",
    specReferences: [
      "docs/ALGORITHMS.md §5 line 84, §12 rule 6",
      "docs/IMPLEMENTATION_CONTRACT.md §6",
    ],
    input: {
      asOf: FIXED_TEST_AS_OF,
      facilityTimezone: FIXED_TEST_TIMEZONE,
      asOfFacilityDate: FIXED_TEST_LOCAL_DATE,
      expectedArrivalDate: "2026-12-06",
      recipientAdu: 4,
      minRemainingShelfLifeDays: null,
      requestedQuantity: 20,
      batches: [
        {
          id: "00000000-0000-4000-8000-000000000341",
          batchNumber: "EF-NULL-POL-B1",
          expiryDate: "2026-12-12",
          receivedAt: "2026-10-01T08:00:00.000Z",
          qualityStatus: "RELEASED",
          physicalQuantity: 30,
          reservedQuantity: 0,
          quarantinedQuantity: 0,
          expiredQuantity: 0,
        },
      ],
    },
    expected: {
      requiresHumanReview: true,
      reasonCodes: ["SHELF_LIFE_POLICY_MISSING"],
      rejectionCodes: [],
    },
    explanation:
      "IMPLEMENTATION_CONTRACT.md §6 explicitly forbids inventing a clinical default when StockPolicy.minRemainingShelfLifeDays is null. The engine must emit SHELF_LIFE_POLICY_MISSING and flag the candidate for human review rather than silently rejecting on an invented 30-day rule.",
    boundaryConditions: [
      "minRemainingShelfLifeDays is explicitly null (not 0).",
      "Batch is unexpired (6 days remaining) and would fail if an unapproved default threshold (e.g. 10 or 30 days) were invented.",
    ],
  },
  {
    id: "EF-06-EXPIRY-EXPOSURE-DAY-COUNT-AMBIGUITY",
    category: "EXPIRY_FEFO",
    title: "Potential expiry exposure day count (inclusive vs exclusive of expiryDate)",
    status: "AMBIGUOUS_BUSINESS_RULE",
    specReferences: [
      "docs/ALGORITHMS.md §5 (potentiallyUnused = max(0, usableBatchQuantity - projectedConsumptionAllocatedBeforeExpiry))",
      "docs/IMPLEMENTATION_CONTRACT.md §2.2, §6",
    ],
    input: {
      asOf: FIXED_TEST_AS_OF,
      facilityTimezone: FIXED_TEST_TIMEZONE,
      asOfFacilityDate: FIXED_TEST_LOCAL_DATE,
      donorAdu: 5,
      batches: [
        {
          id: "00000000-0000-4000-8000-000000000351",
          batchNumber: "EF-EXP-B1",
          expiryDate: "2026-12-10",
          receivedAt: "2026-10-01T08:00:00.000Z",
          qualityStatus: "RELEASED",
          physicalQuantity: 30,
          reservedQuantity: 0,
          quarantinedQuantity: 0,
          expiredQuantity: 0,
        },
      ],
    },
    expected: null,
    ambiguity: {
      ambiguityId: "AMB-06",
      title: "Inclusive vs exclusive day count for daysUntilExpiry and cross-timezone arrival expiry",
      conflictingOrMissingRule:
        "Because a batch with expiryDate === currentDate is usable on its expiryDate (expiryDate < currentDate is expired), between 2026-12-06 and 2026-12-10 there are 4 day-differences (Dec 6->10) but 5 usable calendar days (Dec 6, 7, 8, 9, 10). ALGORITHMS.md §5 and IMPLEMENTATION_CONTRACT.md §6 do not specify whether daysUntilExpiry / remainingShelfLifeDaysAtArrival is (expiryDate - asOfDate) or (expiryDate - asOfDate + 1), nor which facility timezone governs cross-timezone transfers.",
      sourceDocs: [
        "docs/ALGORITHMS.md §5",
        "docs/IMPLEMENTATION_CONTRACT.md §2.2, §6, §9",
        "tests/fixtures/scenario-verifier.ts lines 168-171 (uses exclusive difference = 4 days)",
      ],
      candidateInterpretations: [
        "Exclusive difference (expiryDate - asOfDate = 4 days): projectedConsumed = 4 * 5 = 20 -> potentiallyUnused = 10.",
        "Inclusive usable days (expiryDate - asOfDate + 1 = 5 days): projectedConsumed = 5 * 5 = 25 -> potentiallyUnused = 5.",
      ],
      blockingQuestion:
        "Should daysUntilExpiry and remainingShelfLifeDaysAtArrival count exclusive day differences (expiryDate - date) or inclusive usable days (expiryDate - date + 1)?",
    },
    explanation:
      "At ADU = 5, the 1-day difference between exclusive (4 days -> 20 consumed, 10 exposed) and inclusive (5 days -> 25 consumed, 5 exposed) changes potentiallyUnused by 100%.",
    boundaryConditions: [
      "A batch expiring today (2026-12-06) has daysUntilExpiry = 0 (exclusive) vs 1 (inclusive).",
      "Same ambiguity affects remainingShelfLifeDaysAtArrival in the donor pre-expiry transfer cap.",
    ],
  },
];
