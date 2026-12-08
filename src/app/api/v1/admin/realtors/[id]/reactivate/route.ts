import { UserRole } from "@prisma/client";
import { withDynamicApiHandler, jsonOk } from "@/lib/http";
import { rateLimiter, RATE_LIMITS } from "@/lib/rate-limit";
import { authService, requireRole } from "@/modules/auth";

export const POST = withDynamicApiHandler<{ id: string }>(
  async (_req, params, ctx) => {
    const { user: admin } = await requireRole(UserRole.SUPER_ADMIN);
    rateLimiter.enforce(`write:${admin.id}`, RATE_LIMITS.write);

    const updated = await authService.reactivateUser(admin.id, params.id);
    return jsonOk(
      { user: updated, message: `${updated.name} has been reactivated.` },
      200,
      ctx.requestId
    );
  }
);
