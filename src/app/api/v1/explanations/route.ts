import { endpoint } from "@/server/api/endpoint";
import { explanationRequestSchema } from "@/contracts/phase-three";
import { redistributionDetail } from "@/server/services/redistribution";
export const POST = endpoint(async (ctx, { body }) => (await redistributionDetail(ctx, explanationRequestSchema.parse(body).recommendationId)).explanation);
