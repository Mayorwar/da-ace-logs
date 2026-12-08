import { UserRole } from "@prisma/client";
import { withApiHandler, parseQueryParams, jsonOk } from "@/lib/http";
import { requireRole } from "@/modules/auth";
import { reportRequestSchema, reportsService } from "@/modules/reports";

export const GET = withApiHandler(async (req, ctx) => {
  const { user } = await requireRole(UserRole.SUPER_ADMIN);
  const input = parseQueryParams(req, reportRequestSchema);
  const preview = await reportsService.getPreview(user, input);
  return jsonOk(preview, 200, ctx.requestId);
});
