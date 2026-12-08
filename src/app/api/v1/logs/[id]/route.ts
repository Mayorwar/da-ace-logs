import { withDynamicApiHandler, parseJsonBody, jsonOk } from "@/lib/http";
import { rateLimiter, RATE_LIMITS } from "@/lib/rate-limit";
import { requireAuth } from "@/modules/auth";
import { logsService, updateDailyLogSchema } from "@/modules/logs";

export const GET = withDynamicApiHandler<{ id: string }>(
  async (_req, params, ctx) => {
    const { user } = await requireAuth();
    const log = await logsService.getLogById(user, params.id);
    return jsonOk({ log }, 200, ctx.requestId);
  }
);

export const PATCH = withDynamicApiHandler<{ id: string }>(
  async (req, params, ctx) => {
    const { user } = await requireAuth();
    rateLimiter.enforce(`write:${user.id}`, RATE_LIMITS.write);

    const input = await parseJsonBody(req, updateDailyLogSchema);
    const log = await logsService.updateLog(user, params.id, input);
    return jsonOk({ log }, 200, ctx.requestId);
  }
);
