import { withApiHandler, parseJsonBody, jsonOk } from "@/lib/http";
import { rateLimiter, RATE_LIMITS } from "@/lib/rate-limit";
import { authService, forgotPasswordSchema } from "@/modules/auth";

export const POST = withApiHandler(async (req, ctx) => {
  rateLimiter.enforce(`forgot:${ctx.ipAddress}`, RATE_LIMITS.passwordReset);
  const { email } = await parseJsonBody(req, forgotPasswordSchema);

  await authService.requestPasswordReset(email, {
    ipAddress: ctx.ipAddress,
    requestId: ctx.requestId,
  });

  return jsonOk(
    {
      message:
        "If an active account exists for that email, a password reset link has been sent.",
    },
    200,
    ctx.requestId
  );
});
