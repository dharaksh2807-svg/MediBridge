import { requirePrincipal } from "@/server/auth/session";
import { getDb } from "@/server/db/client";
import { errorResponse } from "@/server/api/errors";
import { paginationSchema } from "@/contracts/common";
export const runtime = "nodejs";
export async function GET(request: Request) {
  try {
    await requirePrincipal();
    const { page, pageSize } = paginationSchema.parse(
      Object.fromEntries(new URL(request.url).searchParams),
    );
    const [data, total] = await getDb().$transaction([
      getDb().facility.findMany({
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
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      getDb().facility.count({ where: { status: "ACTIVE" } }),
    ]);
    return Response.json(
      { data, pagination: { page, pageSize, total } },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return errorResponse(error);
  }
}
