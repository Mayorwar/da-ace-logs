import { UserRole } from "@prisma/client";
import { withDynamicApiHandler, jsonOk } from "@/lib/http";
import { requireRole } from "@/modules/auth";
import { reportsService } from "@/modules/reports";

export const GET = withDynamicApiHandler<{ jobId: string }>(
  async (_req, params, ctx) => {
    const { user } = await requireRole(UserRole.SUPER_ADMIN);
    const job = await reportsService.getJobStatus(user, params.jobId);
    return jsonOk({ job }, 200, ctx.requestId);
  }
);
