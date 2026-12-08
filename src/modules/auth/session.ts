import { cookies } from "next/headers";
import { decode } from "next-auth/jwt";
import { UserRole } from "@prisma/client";
import { env } from "@/lib/env";
import { AUTH_COOKIE_NAME } from "./auth.config";
import { authService, type PublicUser } from "./auth.service";
import { assertAuthenticated, assertRole } from "./rbac";

export interface ActiveSession {
  user: PublicUser;
  sessionToken: string;
}

/**
 * Reads the Auth.js httpOnly session cookie and verifies the backing PostgreSQL Session row
 * and User status on every call. Revoking or deleting a Session row takes effect immediately.
 */
export async function getActiveSession(): Promise<ActiveSession | null> {
  const cookieStore = await cookies();
  const rawCookie = cookieStore.get(AUTH_COOKIE_NAME)?.value;
  if (!rawCookie) return null;

  try {
    const decoded = await decode({
      token: rawCookie,
      secret: env.authSecret,
      salt: AUTH_COOKIE_NAME,
    });

    const sessionToken =
      decoded && typeof decoded.sessionToken === "string"
        ? decoded.sessionToken
        : "";
    if (!sessionToken) return null;

    const user = await authService.validateSessionToken(sessionToken);
    if (!user) return null;

    return { user, sessionToken };
  } catch {
    return null;
  }
}

export async function getCurrentUser(): Promise<PublicUser | null> {
  const session = await getActiveSession();
  return session?.user ?? null;
}

export async function requireAuth(): Promise<ActiveSession> {
  const session = await getActiveSession();
  const user = assertAuthenticated(session?.user);
  return { user, sessionToken: session!.sessionToken };
}

export async function requireRole(
  allowedRoles: UserRole | UserRole[]
): Promise<ActiveSession> {
  const session = await requireAuth();
  assertRole(session.user, allowedRoles);
  return session;
}
