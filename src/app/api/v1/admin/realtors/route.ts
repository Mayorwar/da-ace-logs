import { UserRole } from "@prisma/client";
import { withApiHandler, parseQueryParams, jsonOk } from "@/lib/http";
import { authService, listRealtorsQuerySchema, requireRole } from "@/modules/auth";

export const GET = withApiHandler(async (req, ctx) => {
  await requireRole(UserRole.SUPER_ADMIN);
  const query = parseQueryParams(req, listRealtorsQuerySchema);
  const result = await authService.listRealtors(query);
  return jsonOk(result, 200, ctx.requestId);
});
