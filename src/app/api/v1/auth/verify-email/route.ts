import { withApiHandler, parseJsonBody, jsonOk } from "@/lib/http";
import { rateLimiter, RATE_LIMITS } from "@/lib/rate-limit";
import { authService, verifyEmailSchema } from "@/modules/auth";

export const POST = withApiHandler(async (req, ctx) => {
  rateLimiter.enforce(`verify:${ctx.ipAddress}`, RATE_LIMITS.verifyEmail);
  const { token } = await parseJsonBody(req, verifyEmailSchema);

  const result = await authService.verifyEmail(token, {
    ipAddress: ctx.ipAddress,
    requestId: ctx.requestId,
  });

  return jsonOk(
    {
      verified: result.verified,
      status: result.status,
      requiresApproval: result.requiresApproval,
      message: result.requiresApproval
        ? "Email verified! Your account is awaiting Super Admin approval before you can log in."
        : "Email verified! You can now log in.",
    },
    200,
    ctx.requestId
  );
});
