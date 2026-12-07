import { getDb } from "@/server/db/client";
import type { FacilityDTO } from "./types";

/**
 * Loads active facility directory metadata on the server when PostgreSQL is
 * available, falling back to undefined during unbacked SSR unit renders.
 */
export async function loadActiveFacilitiesSafe(): Promise<
  FacilityDTO[] | undefined
> {
  try {
    return await getDb().facility.findMany({
      where: { status: "ACTIVE" },
      select: {
        id: true,
        code: true,
        name: true,
        type: true,
        status: true,
        latitude: true,
        longitude: true,
        address: true,
        storageCapabilities: true,
      },
      orderBy: { code: "asc" },
    });
  } catch {
    return undefined;
  }
}
