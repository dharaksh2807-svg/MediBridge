"use client";

import * as React from "react";
import { FlaskConical, Play, RefreshCw, ShieldCheck } from "lucide-react";
import { Button } from "@/components/shared/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/shared/card";
import { ErrorBanner } from "@/components/shared/error-state";
import { PageContainer } from "@/components/shared/page-container";
import { ProvenanceBadge } from "@/components/shared/status-badge";

interface FacilityOption {
  id: string;
  code: string;
  name: string;
}

interface SimulationRunSummary {
  id: string;
  name: string;
  createdAt: string;
  metadata?: {
    label?: string;
    mutatesProductionInventory?: false;
    scenarioTypes?: string[];
  };
  comparison?: {
    summary?: {
      baselineStockoutsCount?: number;
      simulatedStockoutsCount?: number;
      additionalStockoutsCount?: number;
      stockoutRiskDelta?: number;
      totalSimulatedProcurementCostMinor?: number;
      currency?: string;
    };
  };
  results?: {
    comparison?: {
      summary?: {
        baselineStockoutsCount?: number;
        simulatedStockoutsCount?: number;
        additionalStockoutsCount?: number;
        stockoutRiskDelta?: number;
      };
    };
  };
}

export interface SimulatorClientProps {
  facilities: FacilityOption[];
  isAdmin: boolean;
}

export function SimulatorClient({ facilities }: SimulatorClientProps) {
  const [runs, setRuns] = React.useState<SimulationRunSummary[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [name, setName] = React.useState("Demand Surge +50% Stress Test");
  const [facilityId, setFacilityId] = React.useState<string>("");
  const [scenarioType, setScenarioType] = React.useState<
    "DEMAND_INCREASE" | "EMERGENCY_CONSUMPTION_INCREASE" | "SUPPLIER_DELIVERY_DELAY"
  >("DEMAND_INCREASE");
  const [multiplier, setMultiplier] = React.useState("1.5");
  const [delayDays, setDelayDays] = React.useState("5");
  const [latestRun, setLatestRun] = React.useState<SimulationRunSummary | null>(
    null,
  );

  const loadRuns = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/v1/simulations", { cache: "no-store" });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as {
          error?: { message?: string };
        } | null;
        throw new Error(
          body?.error?.message ?? `Failed to load simulations (${res.status}).`,
        );
      }
      const json = (await res.json()) as { data?: SimulationRunSummary[] };
      setRuns(Array.isArray(json.data) ? json.data : []);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load simulation runs.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    let cancelled = false;
    fetch("/api/v1/simulations", { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) {
          const body = (await res.json().catch(() => null)) as {
            error?: { message?: string };
          } | null;
          throw new Error(
            body?.error?.message ?? `Failed to load simulations (${res.status}).`,
          );
        }
        return (await res.json()) as { data?: SimulationRunSummary[] };
      })
      .then((json) => {
        if (cancelled) return;
        setRuns(Array.isArray(json.data) ? json.data : []);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setError(
          err instanceof Error ? err.message : "Failed to load simulation runs.",
        );
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleRunSimulation(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const scenario =
        scenarioType === "SUPPLIER_DELIVERY_DELAY"
          ? {
              type: "SUPPLIER_DELIVERY_DELAY" as const,
              delayDays: Math.max(1, Number.parseInt(delayDays, 10) || 5),
              ...(facilityId ? { facilityIds: [facilityId] } : {}),
            }
          : scenarioType === "EMERGENCY_CONSUMPTION_INCREASE"
            ? {
                type: "EMERGENCY_CONSUMPTION_INCREASE" as const,
                multiplier: Math.max(1.1, Number.parseFloat(multiplier) || 2.0),
                ...(facilityId ? { facilityIds: [facilityId] } : {}),
              }
            : {
                type: "DEMAND_INCREASE" as const,
                multiplier: Math.max(1.1, Number.parseFloat(multiplier) || 1.5),
                ...(facilityId ? { facilityIds: [facilityId] } : {}),
              };

      const res = await fetch("/api/v1/simulations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim() || "What-If Scenario Run",
          ...(facilityId ? { facilityId } : {}),
          scenarios: [scenario],
        }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as {
          error?: { message?: string };
        } | null;
        throw new Error(
          body?.error?.message ?? `Simulation failed (${res.status}).`,
        );
      }
      const json = (await res.json()) as { data?: SimulationRunSummary };
      if (json.data) {
        setLatestRun(json.data);
      }
      await loadRuns();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to execute simulation.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  const activeSummary =
    latestRun?.comparison?.summary ?? latestRun?.results?.comparison?.summary;

  return (
    <PageContainer
      title="Scenario Simulator"
      description="Run isolated hypothetical what-if stress tests against your authorized inventory snapshot. Operational stock, ledgers, transfers, and purchase orders are never mutated."
      actions={
        <div className="flex items-center gap-2">
          <ProvenanceBadge provenance="SIMULATED" />
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void loadRuns()}
            disabled={loading}
          >
            <RefreshCw className="mr-1.5 size-4" />
            Refresh
          </Button>
        </div>
      }
    >
      <div className="mb-4 flex items-center gap-2 rounded-lg border border-blue-200 bg-blue-50 px-4 py-2.5 text-xs text-blue-900">
        <ShieldCheck className="size-4 shrink-0 text-blue-700" />
        <span>
          <strong>SIMULATED — HYPOTHETICAL WHAT-IF RESULT (NON-OPERATIONAL):</strong>{" "}
          All runs execute on an isolated deep-cloned snapshot of PostgreSQL state and never modify operational inventory.
        </span>
      </div>

      {error ? (
        <div className="mb-4">
          <ErrorBanner title="Simulation Error" message={error} />
        </div>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <FlaskConical className="size-4 text-blue-700" />
              Configure What-If Scenario
            </CardTitle>
            <CardDescription>
              Select a scenario and authorized facility scope to compare baseline vs. simulated outcomes.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleRunSimulation} className="space-y-4">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Run Name
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                  required
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Facility Scope
                </label>
                <select
                  value={facilityId}
                  onChange={(e) => setFacilityId(e.target.value)}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="">All Authorized Facilities</option>
                  {facilities.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.code} — {f.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Scenario Type
                </label>
                <select
                  value={scenarioType}
                  onChange={(e) =>
                    setScenarioType(
                      e.target.value as
                        | "DEMAND_INCREASE"
                        | "EMERGENCY_CONSUMPTION_INCREASE"
                        | "SUPPLIER_DELIVERY_DELAY",
                    )
                  }
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="DEMAND_INCREASE">Demand Increase (Surge)</option>
                  <option value="EMERGENCY_CONSUMPTION_INCREASE">
                    Emergency Medicine Consumption Surge
                  </option>
                  <option value="SUPPLIER_DELIVERY_DELAY">
                    Supplier Delivery Delay
                  </option>
                </select>
              </div>

              {scenarioType === "SUPPLIER_DELIVERY_DELAY" ? (
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Delay Days
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={180}
                    value={delayDays}
                    onChange={(e) => setDelayDays(e.target.value)}
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              ) : (
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Demand Multiplier (e.g. 1.5 = +50%)
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min={1.1}
                    max={20}
                    value={multiplier}
                    onChange={(e) => setMultiplier(e.target.value)}
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              )}

              <Button type="submit" disabled={submitting}>
                <Play className="mr-1.5 size-4" />
                {submitting ? "Running Isolated Simulation..." : "Run Simulation"}
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Latest & Persisted Simulation Runs</CardTitle>
            <CardDescription>
              Isolated simulation history stored separately from operational tables.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {latestRun && activeSummary ? (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-950">
                <div className="font-semibold">{latestRun.name}</div>
                <div className="mt-1 grid grid-cols-2 gap-2">
                  <div>
                    Baseline stockouts:{" "}
                    <strong>{activeSummary.baselineStockoutsCount ?? 0}</strong>
                  </div>
                  <div>
                    Simulated stockouts:{" "}
                    <strong>{activeSummary.simulatedStockoutsCount ?? 0}</strong>
                  </div>
                  <div>
                    Additional stockouts:{" "}
                    <strong>{activeSummary.additionalStockoutsCount ?? 0}</strong>
                  </div>
                </div>
              </div>
            ) : null}

            {loading ? (
              <p className="text-sm text-slate-500">Loading simulation runs...</p>
            ) : runs.length === 0 ? (
              <p className="text-sm text-slate-500">
                No simulation runs recorded yet. Configure and run a scenario to inspect hypothetical impact.
              </p>
            ) : (
              <ul className="divide-y divide-slate-200">
                {runs.slice(0, 10).map((run) => (
                  <li key={run.id} className="py-2.5 text-sm">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-slate-900">
                        {run.name}
                      </span>
                      <span className="text-xs text-slate-500">
                        {new Date(run.createdAt).toLocaleDateString()}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </PageContainer>
  );
}
