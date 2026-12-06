import { requirePrincipal } from "@/server/auth/session";
import { requireScope } from "@/server/permissions/policy";
import { getDb } from "@/server/db/client";
import { errorResponse } from "@/server/api/errors";
import { uuidSchema, paginationSchema } from "@/contracts/common";
export const runtime = "nodejs";
export async function GET(
  request: Request,
  context: { params: Promise<{ facilityId: string }> },
) {
  try {
    const actor = await requirePrincipal();
    const id = uuidSchema.parse((await context.params).facilityId);
    requireScope(actor, id);
    const { page, pageSize } = paginationSchema.parse(
      Object.fromEntries(new URL(request.url).searchParams),
    );
    const [data, total] = await getDb().$transaction([
      getDb().inventoryLedgerEntry.findMany({
        where: { facilityId: id },
        orderBy: [{ createdAt: "desc" }, { id: "asc" }],
        skip: (page - 1) * pageSize,
        take: pageSize,
        select: {
          id: true,
          batchId: true,
          medicineId: true,
          eventType: true,
          physicalDelta: true,
          reservedDelta: true,
          quarantinedDelta: true,
          expiredDelta: true,
          reason: true,
          referenceType: true,
          referenceId: true,
          createdAt: true,
          actorUserId: true,
        },
      }),
      getDb().inventoryLedgerEntry.count({ where: { facilityId: id } }),
    ]);
    return Response.json(
      { data, pagination: { page, pageSize, total } },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return errorResponse(error);
  }
}
