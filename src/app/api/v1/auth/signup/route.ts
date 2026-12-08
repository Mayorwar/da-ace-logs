import { withApiHandler, parseJsonBody, jsonOk } from "@/lib/http";
import { rateLimiter, RATE_LIMITS } from "@/lib/rate-limit";
import { authService, signupSchema } from "@/modules/auth";

export const POST = withApiHandler(async (req, ctx) => {
  rateLimiter.enforce(`signup:${ctx.ipAddress}`, RATE_LIMITS.signup);
  const input = await parseJsonBody(req, signupSchema);

  const result = await authService.registerRealtor(input, {
    ipAddress: ctx.ipAddress,
    requestId: ctx.requestId,
  });

  return jsonOk(
    {
      user: result.user,
      requiresApproval: result.requiresApproval,
      message: result.requiresApproval
        ? "Registration submitted. Please verify your email and await Super Admin approval."
        : "Registration submitted. Please check your email to verify your account before logging in.",
    },
    201,
    ctx.requestId
  );
});
