import { beforeEach, describe, expect, it, vi } from "vitest";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ApiFailure } from "@/server/api/errors";

const mocks = vi.hoisted(() => ({
  principal: vi.fn(),
  findMany: vi.fn(),
  redirect: vi.fn(),
}));

vi.mock("@/server/auth/session", () => ({ requirePrincipal: mocks.principal }));
vi.mock("@/server/db/client", () => ({
  getDb: () => ({ facility: { findMany: mocks.findMany } }),
}));
vi.mock("next/navigation", () => ({
  redirect: mocks.redirect,
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

import FacilitiesPage from "@/app/(dashboard)/facilities/page";
import FacilityDetailPage from "@/app/(dashboard)/facilities/[id]/page";
import { FALLBACK_FACILITIES } from "@/components/facilities/mock-facilities-data";

beforeEach(() => {
  vi.resetAllMocks();
});

describe("/facilities directory route", () => {
  it("redirects unauthenticated requests to /login", async () => {
    mocks.principal.mockRejectedValue(
      new ApiFailure(401, "UNAUTHENTICATED", "Sign in required"),
    );
    mocks.redirect.mockImplementation(() => {
      throw new Error("redirect");
    });

    await expect(FacilitiesPage()).rejects.toThrow("redirect");
    expect(mocks.redirect).toHaveBeenCalledWith("/login");
  });

  it("renders facility directory with search, filters, health, shortage, and surplus indicators", async () => {
    mocks.principal.mockResolvedValue({
      id: "admin-1",
      roles: ["PLATFORM_ADMIN"],
      facilityIds: [],
    });
    mocks.findMany.mockResolvedValue(FALLBACK_FACILITIES);

    const html = renderToStaticMarkup(await FacilitiesPage());

    expect(html).toContain("Facility Network Directory");
    expect(html).toContain("Search Facilities");
    expect(html).toContain("Facility Type");
    expect(html).toContain("Location / Region");
    expect(html).toContain("Inventory Health");
    expect(html).toContain("Shortage Indicator");
    expect(html).toContain("Surplus Indicator");
    expect(html).toContain("DEMO-A");
    expect(html).toContain("DEMO-D");
    expect(html).toContain("DEMO-I");
    expect(html).toContain("3 Crit · 1 High");
    expect(html).toContain("742 units (9 SKUs)");
  });

  it("applies URL query filters for search, type, location, health, and indicators", async () => {
    mocks.principal.mockResolvedValue({
      id: "coord-1",
      roles: ["LOGISTICS_COORDINATOR"],
      facilityIds: [FALLBACK_FACILITIES[1].id],
    });
    mocks.findMany.mockResolvedValue(FALLBACK_FACILITIES);

    const html = renderToStaticMarkup(
      await FacilitiesPage({
        searchParams: Promise.resolve({
          q: "Regional Depot",
          health: "SURPLUS",
          indicator: "COLD_CHAIN",
        }),
      }),
    );

    expect(html).toContain("1 of 10 Facilities");
    expect(html).toContain("DEMO-D");
    expect(html).not.toContain("DEMO-A");
  });

  it("shows filtered empty state when no facilities match filters", async () => {
    mocks.principal.mockResolvedValue({
      id: "admin-1",
      roles: ["PLATFORM_ADMIN"],
      facilityIds: [],
    });
    mocks.findMany.mockResolvedValue(FALLBACK_FACILITIES);

    const html = renderToStaticMarkup(
      await FacilitiesPage({
        searchParams: Promise.resolve({ q: "nonexistent-facility-xyz" }),
      }),
    );

    expect(html).toContain("0 of 10 Facilities");
    expect(html).toContain("No facilities match your active filters");
  });
});

describe("/facilities/[id] detail route", () => {
  it("redirects unauthenticated requests to /login", async () => {
    mocks.principal.mockRejectedValue(
      new ApiFailure(401, "UNAUTHENTICATED", "Sign in required"),
    );
    mocks.redirect.mockImplementation(() => {
      throw new Error("redirect");
    });

    await expect(
      FacilityDetailPage({
        params: Promise.resolve({ id: FALLBACK_FACILITIES[0].id }),
      }),
    ).rejects.toThrow("redirect");
    expect(mocks.redirect).toHaveBeenCalledWith("/login");
  });

  it("renders facility overview, shortages, expiry, and ledger for an in-scope facility", async () => {
    const demoA = FALLBACK_FACILITIES[0];
    mocks.principal.mockResolvedValue({
      id: "officer-a",
      roles: ["INVENTORY_OFFICER"],
      facilityIds: [demoA.id],
    });
    mocks.findMany.mockResolvedValue(FALLBACK_FACILITIES);

    const overviewHtml = renderToStaticMarkup(
      await FacilityDetailPage({
        params: Promise.resolve({ id: demoA.id }),
      }),
    );

    expect(overviewHtml).toContain("DEMO-A — Synthetic Central Community Hospital");
    expect(overviewHtml).toContain("Facility Profile &amp; Capabilities");
    expect(overviewHtml).toContain("Primary Supply Corridors");
    expect(overviewHtml).toContain("Active Shortages");
    expect(overviewHtml).toContain("Expiry Alerts");
    expect(overviewHtml).toContain("Recent Facility Ledger Movements");

    const stockHtml = renderToStaticMarkup(
      await FacilityDetailPage({
        params: Promise.resolve({ id: demoA.id }),
        searchParams: Promise.resolve({ tab: "stock" }),
      }),
    );
    expect(stockHtml).toContain("Epinephrine 1mg/mL Ampoule");
    expect(stockHtml).toContain("Ceftriaxone Sodium 1g Vial");

    const consumptionHtml = renderToStaticMarkup(
      await FacilityDetailPage({
        params: Promise.resolve({ id: FALLBACK_FACILITIES[5].id }),
        searchParams: Promise.resolve({ tab: "consumption" }),
      }),
    );
    // Out of scope for officer-a!
    expect(consumptionHtml).toContain(
      "Operational records for DEMO-F are scope-restricted",
    );
    expect(consumptionHtml).not.toContain("Consumption History &amp; Demand Baseline");

    // Admin sees DEMO-F consumption history (4.0x surge) and DEMO-A transfers
    mocks.principal.mockResolvedValue({
      id: "admin-1",
      roles: ["PLATFORM_ADMIN"],
      facilityIds: [],
    });

    const adminConsumptionHtml = renderToStaticMarkup(
      await FacilityDetailPage({
        params: Promise.resolve({ id: FALLBACK_FACILITIES[5].id }),
        searchParams: Promise.resolve({ tab: "consumption" }),
      }),
    );
    expect(adminConsumptionHtml).toContain(
      "Consumption History &amp; Demand Baseline",
    );
    expect(adminConsumptionHtml).toContain("4.0×");

    const adminTransfersHtml = renderToStaticMarkup(
      await FacilityDetailPage({
        params: Promise.resolve({ id: demoA.id }),
        searchParams: Promise.resolve({ tab: "transfers" }),
      }),
    );
    expect(adminTransfersHtml).toContain("TRF-DEMO-001");
    expect(adminTransfersHtml).toContain("TRF-RESERVED-01");
    expect(adminTransfersHtml).toContain("TRF-SYN-005");

    const adminShortagesHtml = renderToStaticMarkup(
      await FacilityDetailPage({
        params: Promise.resolve({ id: demoA.id }),
        searchParams: Promise.resolve({ tab: "shortages" }),
      }),
    );
    expect(adminShortagesHtml).toContain("SAFETY_STOCK_BREACHED");
    expect(adminShortagesHtml).toContain("Inspect Donor DEMO-B");

    const adminExpiryHtml = renderToStaticMarkup(
      await FacilityDetailPage({
        params: Promise.resolve({ id: FALLBACK_FACILITIES[4].id }),
        searchParams: Promise.resolve({ tab: "expiry" }),
      }),
    );
    expect(adminExpiryHtml).toContain("B-E-M03-01");
    expect(adminExpiryHtml).toContain("REDISTRIBUTE SURPLUS");
    expect(adminExpiryHtml).toContain("66");
  });

  it("renders FacilityNetworkPlot with metro nodes and inter-district corridor", async () => {
    const { FacilityNetworkPlot } = await import(
      "@/components/facilities/facility-network-plot"
    );
    const { mergeFacilitiesWithMetrics } = await import(
      "@/components/facilities/mock-facilities-data"
    );
    const records = mergeFacilitiesWithMetrics(FALLBACK_FACILITIES, {
      roles: ["PLATFORM_ADMIN"],
      facilityIds: [],
      globalScope: true,
    });
    const html = renderToStaticMarkup(
      React.createElement(FacilityNetworkPlot, {
        records,
        selectedFacilityId: records[0].facility.id,
      }),
    );
    expect(html).toContain("Facility Coordinate Plot");
    expect(html).toContain("DEMO-A");
    expect(html).toContain("DEMO-I");
    expect(html).toContain("Inter-District Corridor:");
  });

  it("renders 404 error state for an unknown facility id", async () => {
    mocks.principal.mockResolvedValue({
      id: "admin-1",
      roles: ["PLATFORM_ADMIN"],
      facilityIds: [],
    });
    mocks.findMany.mockResolvedValue(FALLBACK_FACILITIES);

    const html = renderToStaticMarkup(
      await FacilityDetailPage({
        params: Promise.resolve({ id: "99999999-9999-4999-8999-999999999999" }),
      }),
    );

    expect(html).toContain("Facility record not found (404)");
    expect(html).toContain("Return to Facility Directory");
  });
});
