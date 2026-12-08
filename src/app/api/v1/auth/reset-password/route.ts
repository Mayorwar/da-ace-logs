import { withApiHandler, parseJsonBody, jsonOk } from "@/lib/http";
import { rateLimiter, RATE_LIMITS } from "@/lib/rate-limit";
import { authService, resetPasswordSchema } from "@/modules/auth";

export const POST = withApiHandler(async (req, ctx) => {
  rateLimiter.enforce(`reset:${ctx.ipAddress}`, RATE_LIMITS.passwordReset);
  const input = await parseJsonBody(req, resetPasswordSchema);

  await authService.resetPassword(input, { ipAddress: ctx.ipAddress });

  return jsonOk(
    {
      message: "Password updated successfully. Please log in with your new password.",
    },
    200,
    ctx.requestId
  );
});
