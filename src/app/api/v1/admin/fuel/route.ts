import { UserRole } from "@prisma/client";
import { withApiHandler, parseJsonBody, jsonOk } from "@/lib/http";
import { rateLimiter, RATE_LIMITS } from "@/lib/rate-limit";
import { requireRole } from "@/modules/auth";
import { fuelService, recordFuelSchema } from "@/modules/fuel";

export const GET = withApiHandler(async (_req, ctx) => {
  const { user } = await requireRole(UserRole.SUPER_ADMIN);
  const overview = await fuelService.getOverview(user);
  return jsonOk(overview, 200, ctx.requestId);
});

export const POST = withApiHandler(async (req, ctx) => {
  const { user } = await requireRole(UserRole.SUPER_ADMIN);
  rateLimiter.enforce(`write:${user.id}`, RATE_LIMITS.write);

  const idempotencyKey = req.headers.get("idempotency-key") ?? "";
  const input = await parseJsonBody(req, recordFuelSchema);
  const result = await fuelService.recordEntry(user, input, idempotencyKey);

  return jsonOk(result.body, result.statusCode, ctx.requestId);
});
