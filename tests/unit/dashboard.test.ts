import { beforeEach, describe, expect, it, vi } from "vitest";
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
vi.mock("@/components/sign-out-button", () => ({ SignOutButton: () => null }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
import Dashboard from "@/app/(dashboard)/dashboard/page";
beforeEach(() => vi.resetAllMocks());
describe("dashboard authorised scope", () => {
  it("shows assigned facility names using the current principal scope", async () => {
    mocks.principal.mockResolvedValue({
      roles: ["AUDITOR"],
      facilityIds: ["assigned"],
    });
    mocks.findMany.mockResolvedValue([
      { id: "assigned", code: "DEMO-A", name: "Synthetic Hospital" },
    ]);
    const html = renderToStaticMarkup(await Dashboard());
    expect(html).toContain("DEMO-A — Synthetic Hospital");
    expect(mocks.findMany).toHaveBeenCalledWith({
      where: { id: { in: ["assigned"] } },
      select: { id: true, code: true, name: true },
      orderBy: { code: "asc" },
    });
  });
  it("shows explicit platform-wide access for admins", async () => {
    mocks.principal.mockResolvedValue({
      roles: ["PLATFORM_ADMIN"],
      facilityIds: [],
    });
    expect(renderToStaticMarkup(await Dashboard())).toContain(
      "All facilities (platform-wide access)",
    );
    expect(mocks.findMany).not.toHaveBeenCalled();
  });
  it("shows empty scope without falling back to network facilities", async () => {
    mocks.principal.mockResolvedValue({
      roles: ["FACILITY_MANAGER"],
      facilityIds: [],
    });
    mocks.findMany.mockResolvedValue([]);
    expect(renderToStaticMarkup(await Dashboard())).toContain(
      "No active facility memberships",
    );
    expect(mocks.findMany.mock.calls[0][0].where.id.in).toEqual([]);
  });
  it("redirects unauthenticated users before facility lookup", async () => {
    mocks.principal.mockRejectedValue(
      new ApiFailure(401, "UNAUTHENTICATED", "Sign in required"),
    );
    mocks.redirect.mockImplementation(() => {
      throw new Error("redirect");
    });
    await expect(Dashboard()).rejects.toThrow("redirect");
    expect(mocks.findMany).not.toHaveBeenCalled();
  });
  it("propagates server errors", async () => {
    mocks.principal.mockRejectedValue(new Error("database unavailable"));
    await expect(Dashboard()).rejects.toThrow("database unavailable");
  });
});
