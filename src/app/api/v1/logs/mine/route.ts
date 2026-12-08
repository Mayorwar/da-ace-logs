import { UserRole } from "@prisma/client";
import { withApiHandler, parseQueryParams, jsonOk } from "@/lib/http";
import { requireRole } from "@/modules/auth";
import { listMyLogsQuerySchema, logsService } from "@/modules/logs";

export const GET = withApiHandler(async (req, ctx) => {
  const { user } = await requireRole(UserRole.REALTOR);
  const query = parseQueryParams(req, listMyLogsQuerySchema);
  const result = await logsService.listOwnLogs(user, query);
  return jsonOk(result, 200, ctx.requestId);
});
