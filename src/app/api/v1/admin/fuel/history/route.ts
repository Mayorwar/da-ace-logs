import { UserRole } from "@prisma/client";
import { withApiHandler, parseQueryParams, jsonOk } from "@/lib/http";
import { requireRole } from "@/modules/auth";
import { fuelHistoryQuerySchema, fuelService } from "@/modules/fuel";

export const GET = withApiHandler(async (req, ctx) => {
  const { user } = await requireRole(UserRole.SUPER_ADMIN);
  const query = parseQueryParams(req, fuelHistoryQuerySchema);
  const result = await fuelService.listHistory(user, query);
  return jsonOk(result, 200, ctx.requestId);
});
