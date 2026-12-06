import { redirect } from "next/navigation";
import { SignOutButton } from "@/components/sign-out-button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/shared/card";
import { PageContainer } from "@/components/shared/page-container";
import { RoleBadge } from "@/components/shared/status-badge";
import { ApiFailure } from "@/server/api/errors";
import { requirePrincipal } from "@/server/auth/session";
import { getDb } from "@/server/db/client";

export const dynamic = "force-dynamic";

export default async function Dashboard() {
  const actor = await requirePrincipal().catch((error) => {
    if (error instanceof ApiFailure && error.status === 401) redirect("/login");
    throw error;
  });

  const globalScope = actor.roles.includes("PLATFORM_ADMIN");
  const facilities = globalScope
    ? []
    : await getDb().facility.findMany({
        where: { id: { in: actor.facilityIds } },
        select: { id: true, code: true, name: true },
        orderBy: { code: "asc" },
      });

  return (
    <PageContainer
      title="MediBridge workspace"
      description="Signed in with server-verified role and facility scope."
      provenance="VERIFIED"
      banner={
        <p className="text-sm font-medium text-blue-800">
          SYNTHETIC DEMONSTRATION
        </p>
      }
      actions={<SignOutButton />}
    >
      <div className="grid gap-5 md:grid-cols-2">
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Authorised session</CardTitle>
              <CardDescription>
                Canonical roles loaded from PostgreSQL on each request
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            <p className="text-sm text-[#334155]">
              Signed in with {actor.roles.join(", ")}.
            </p>
            <div className="flex flex-wrap gap-2">
              {actor.roles.map((role) => (
                <RoleBadge key={role} role={role} />
              ))}
            </div>
            <p className="text-xs text-[#64748B]">
              Operational modules are being prepared.
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <h2
                id="facility-scope"
                className="text-[15px] leading-[22px] font-semibold text-[#0F172A]"
              >
                Authorised facility scope
              </h2>
              <CardDescription>
                Server-enforced active facility memberships
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            <section aria-labelledby="facility-scope">
              {globalScope ? (
                <p className="text-sm font-medium text-[#0F172A]">
                  All facilities (platform-wide access).
                </p>
              ) : facilities.length ? (
                <ul className="space-y-2 text-sm text-[#0F172A]">
                  {facilities.map((facility) => (
                    <li
                      key={facility.id}
                      className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 font-medium"
                    >
                      {facility.code} — {facility.name}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-[#991B1B]">
                  No active facility memberships.
                </p>
              )}
            </section>
          </CardContent>
        </Card>
      </div>
    </PageContainer>
  );
}
