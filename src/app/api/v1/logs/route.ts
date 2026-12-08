import { UserRole } from "@prisma/client";
import { withApiHandler, parseJsonBody, jsonOk } from "@/lib/http";
import { rateLimiter, RATE_LIMITS } from "@/lib/rate-limit";
import { requireRole } from "@/modules/auth";
import { createDailyLogSchema, logsService } from "@/modules/logs";

export const POST = withApiHandler(async (req, ctx) => {
  const { user } = await requireRole(UserRole.REALTOR);
  rateLimiter.enforce(`write:${user.id}`, RATE_LIMITS.write);

  const idempotencyKey = req.headers.get("idempotency-key") ?? "";
  const input = await parseJsonBody(req, createDailyLogSchema);

  const result = await logsService.createTodayLog(user, input, idempotencyKey);
  return jsonOk(result.body, result.statusCode, ctx.requestId);
});
