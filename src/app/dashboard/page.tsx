import { SignOutButton } from "@/components/sign-out-button";
import { redirect } from "next/navigation";
import { requirePrincipal } from "@/server/auth/session";
import { getDb } from "@/server/db/client";
import { ApiFailure } from "@/server/api/errors";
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
    <main id="main" className="mx-auto max-w-3xl p-8">
      <p className="text-sm text-blue-800">SYNTHETIC DEMONSTRATION</p>
      <h1 className="my-4 text-2xl font-semibold">MediBridge workspace</h1>
      <p>Signed in with {actor.roles.join(", ")}.</p>
      <section aria-labelledby="facility-scope" className="my-6">
        <h2 id="facility-scope" className="text-lg font-semibold">
          Authorised facility scope
        </h2>
        {globalScope ? (
          <p>All facilities (platform-wide access).</p>
        ) : facilities.length ? (
          <ul>
            {facilities.map((facility) => (
              <li key={facility.id}>
                {facility.code} — {facility.name}
              </li>
            ))}
          </ul>
        ) : (
          <p>No active facility memberships.</p>
        )}
      </section>
      <p>Operational modules are being prepared.</p>
      <SignOutButton />
    </main>
  );
}
