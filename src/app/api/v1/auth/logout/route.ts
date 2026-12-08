import { NextResponse } from "next/server";
import { withApiHandler } from "@/lib/http";
import { env } from "@/lib/env";
import { AUTH_COOKIE_NAME, authService, getActiveSession } from "@/modules/auth";

export const POST = withApiHandler(async () => {
  const session = await getActiveSession();
  if (session) {
    await authService.revokeSession(session.sessionToken, session.user.id);
  }

  const response = NextResponse.json({ loggedOut: true }, { status: 200 });
  response.cookies.set(AUTH_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: env.isProduction,
    maxAge: 0,
  });

  return response;
});
