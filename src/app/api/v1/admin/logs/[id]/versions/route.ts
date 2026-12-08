import { UserRole } from "@prisma/client";
import { withDynamicApiHandler, jsonOk } from "@/lib/http";
import { requireRole } from "@/modules/auth";
import { adminLogsService } from "@/modules/logs";

export const GET = withDynamicApiHandler<{ id: string }>(
  async (_req, params, ctx) => {
    const { user } = await requireRole(UserRole.SUPER_ADMIN);
    const versions = await adminLogsService.getLogVersions(user, params.id);
    return jsonOk({ versions }, 200, ctx.requestId);
  }
);
