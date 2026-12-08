import { UserRole } from "@prisma/client";
import { withApiHandler, jsonOk } from "@/lib/http";
import { requireRole } from "@/modules/auth";
import { adminLogsService } from "@/modules/logs";

export const GET = withApiHandler(async (_req, ctx) => {
  const { user } = await requireRole(UserRole.SUPER_ADMIN);
  const dashboard = await adminLogsService.getDashboard(user);
  return jsonOk(dashboard, 200, ctx.requestId);
});
