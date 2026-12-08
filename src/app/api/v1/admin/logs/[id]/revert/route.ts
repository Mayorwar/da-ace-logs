import { UserRole } from "@prisma/client";
import { withDynamicApiHandler, parseJsonBody, jsonOk } from "@/lib/http";
import { rateLimiter, RATE_LIMITS } from "@/lib/rate-limit";
import { requireRole } from "@/modules/auth";
import { adminLogsService, revertLogVersionSchema } from "@/modules/logs";

export const POST = withDynamicApiHandler<{ id: string }>(
  async (req, params, ctx) => {
    const { user } = await requireRole(UserRole.SUPER_ADMIN);
    rateLimiter.enforce(`write:${user.id}`, RATE_LIMITS.write);

    const input = await parseJsonBody(req, revertLogVersionSchema);
    const result = await adminLogsService.revertLogToVersion(
      user,
      params.id,
      input
    );

    return jsonOk(
      {
        ...result,
        message: `Reverted log to version ${result.revertedToVersion} (recorded as version ${result.newVersion}).`,
      },
      200,
      ctx.requestId
    );
  }
);
