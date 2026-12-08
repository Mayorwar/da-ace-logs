import { UserRole } from "@prisma/client";
import { withApiHandler, parseQueryParams, jsonOk } from "@/lib/http";
import { requireRole } from "@/modules/auth";
import { adminListLogsQuerySchema, adminLogsService } from "@/modules/logs";

export const GET = withApiHandler(async (req, ctx) => {
  const { user } = await requireRole(UserRole.SUPER_ADMIN);
  const query = parseQueryParams(req, adminListLogsQuerySchema);
  const result = await adminLogsService.listAllLogs(user, query);
  return jsonOk(result, 200, ctx.requestId);
});
