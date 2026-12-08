import { withApiHandler, jsonOk } from "@/lib/http";
import { requireAuth } from "@/modules/auth";

export const GET = withApiHandler(async (_req, ctx) => {
  const { user } = await requireAuth();
  return jsonOk({ user }, 200, ctx.requestId);
});
