import * as React from "react";
import "@/styles/tokens.css";
import { DashboardShell } from "@/components/navigation/dashboard-shell";

/**
 * Shared Dashboard Application Shell Layout (Phase 1B).
 *
 * Uses Suspense boundary around DashboardShell so client components reading
 * URL search parameters (facility scope, forecast horizon) safely support
 * Next.js App Router rendering without build-time pre-render failures.
 *
 * Mock demonstration data is used by default until Phase 1A server session
 * and facility endpoints are integrated by Codex lead.
 */
export default function DashboardLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <React.Suspense
      fallback={
        <div className="flex min-h-screen bg-[#F8FAFC]">
          <div className="hidden shrink-0 bg-[#0F172A] lg:block lg:w-[68px] xl:w-64" />
          <div className="flex min-w-0 flex-1 flex-col">
            <div className="h-14 border-b border-[#E2E8F0] bg-white" />
            <main className="mx-auto w-full max-w-[1600px] p-6">
              <div className="h-8 w-64 animate-pulse rounded bg-[#E2E8F0]" />
            </main>
          </div>
        </div>
      }
    >
      <DashboardShell>{children}</DashboardShell>
    </React.Suspense>
  );
}
