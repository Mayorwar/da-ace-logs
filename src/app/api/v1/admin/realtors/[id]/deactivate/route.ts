import { UserRole } from "@prisma/client";
import { withDynamicApiHandler, jsonOk } from "@/lib/http";
import { rateLimiter, RATE_LIMITS } from "@/lib/rate-limit";
import {
  authService,
  realtorDecisionReasonSchema,
  requireRole,
} from "@/modules/auth";

export const POST = withDynamicApiHandler<{ id: string }>(
  async (req, params, ctx) => {
    const { user: admin } = await requireRole(UserRole.SUPER_ADMIN);
    rateLimiter.enforce(`write:${admin.id}`, RATE_LIMITS.write);

    let reason: string | undefined;
    try {
      const raw = await req.json();
      const parsed = realtorDecisionReasonSchema.safeParse(raw);
      if (parsed.success) reason = parsed.data.reason;
    } catch {
      // Optional JSON body
    }

    const updated = await authService.deactivateUser(admin.id, params.id, reason);
    return jsonOk(
      {
        user: updated,
        message: `${updated.name} has been deactivated and all active sessions were revoked.`,
      },
      200,
      ctx.requestId
    );
  }
);
