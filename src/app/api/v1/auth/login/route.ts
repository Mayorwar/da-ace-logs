import { NextResponse } from "next/server";
import { withApiHandler, parseJsonBody } from "@/lib/http";
import { rateLimiter, RATE_LIMITS } from "@/lib/rate-limit";
import { env } from "@/lib/env";
import {
  AUTH_COOKIE_NAME,
  authService,
  encodeAuthSessionCookie,
  loginSchema,
} from "@/modules/auth";

export const POST = withApiHandler(async (req, ctx) => {
  const input = await parseJsonBody(req, loginSchema);

  rateLimiter.enforce(`login:ip:${ctx.ipAddress}`, RATE_LIMITS.login);
  rateLimiter.enforce(
    `login:email:${input.email.toLowerCase()}`,
    RATE_LIMITS.login
  );

  const user = await authService.authenticateCredentials(input, {
    ipAddress: ctx.ipAddress,
    userAgent: ctx.userAgent,
    requestId: ctx.requestId,
  });

  const session = await authService.createSession(user.id, {
    ipAddress: ctx.ipAddress,
    userAgent: ctx.userAgent,
  });

  const cookieValue = await encodeAuthSessionCookie({
    sessionToken: session.sessionToken,
    userId: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    status: user.status,
  });

  const response = NextResponse.json(
    {
      user,
      redirectTo: user.role === "SUPER_ADMIN" ? "/admin" : "/realtor",
    },
    { status: 200 }
  );

  response.cookies.set(AUTH_COOKIE_NAME, cookieValue, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: env.isProduction,
    expires: session.expires,
  });

  return response;
});
