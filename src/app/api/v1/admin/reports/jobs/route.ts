import { UserRole } from "@prisma/client";
import { withApiHandler, parseJsonBody, jsonOk } from "@/lib/http";
import { rateLimiter, RATE_LIMITS } from "@/lib/rate-limit";
import { requireRole } from "@/modules/auth";
import { reportRequestSchema, reportsService } from "@/modules/reports";

export const POST = withApiHandler(async (req, ctx) => {
  const { user } = await requireRole(UserRole.SUPER_ADMIN);
  rateLimiter.enforce(`write:${user.id}`, RATE_LIMITS.write);

  const input = await parseJsonBody(req, reportRequestSchema);
  const job = await reportsService.enqueuePdfJob(user, input);
  return jsonOk({ job }, 202, ctx.requestId);
});
