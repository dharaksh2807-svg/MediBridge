import { SignOutButton } from "@/components/sign-out-button";
import { redirect } from "next/navigation";
import { requirePrincipal } from "@/server/auth/session";
import { ApiFailure } from "@/server/api/errors";
export const dynamic = "force-dynamic";
export default async function Dashboard() {
  const actor = await requirePrincipal().catch((error) => {
    if (error instanceof ApiFailure && error.status === 401) redirect("/login");
    throw error;
  });
  return (
    <main id="main" className="mx-auto max-w-3xl p-8">
      <p className="text-sm text-blue-800">SYNTHETIC DEMONSTRATION</p>
      <h1 className="my-4 text-2xl font-semibold">MediBridge workspace</h1>
      <p>Signed in with {actor.roles.join(", ")}.</p>
      <p>Operational modules are being prepared.</p>
      <SignOutButton />
    </main>
  );
}
