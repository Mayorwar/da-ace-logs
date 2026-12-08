import { withApiHandler, parseJsonBody, jsonOk } from "@/lib/http";
import { rateLimiter, RATE_LIMITS } from "@/lib/rate-limit";
import { authService, resendVerificationSchema } from "@/modules/auth";

export const POST = withApiHandler(async (req, ctx) => {
  rateLimiter.enforce(`resend-verify:${ctx.ipAddress}`, RATE_LIMITS.verifyEmail);
  const { email } = await parseJsonBody(req, resendVerificationSchema);

  await authService.resendVerificationEmail(email, {
    requestId: ctx.requestId,
  });

  return jsonOk(
    {
      message:
        "If an unverified account exists for that email, a fresh verification link has been sent.",
    },
    200,
    ctx.requestId
  );
});
