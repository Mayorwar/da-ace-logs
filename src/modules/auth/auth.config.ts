import NextAuth, { type NextAuthConfig } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { encode } from "next-auth/jwt";
import { UserRole, UserStatus } from "@prisma/client";
import { env } from "@/lib/env";
import { AUTH_COOKIE_NAME } from "./constants";
import { authService } from "./auth.service";
import { loginSchema } from "./auth.schemas";

export { AUTH_COOKIE_NAME };

export function buildAuthConfig(): NextAuthConfig {
  return {
    secret: env.authSecret,
    trustHost: true,
    session: {
      strategy: "jwt",
      maxAge: env.sessionMaxAgeSeconds,
    },
    cookies: {
      sessionToken: {
        name: AUTH_COOKIE_NAME,
        options: {
          httpOnly: true,
          sameSite: "lax",
          path: "/",
          secure: env.isProduction,
        },
      },
    },
    pages: {
      signIn: "/login",
    },
    providers: [
      Credentials({
        id: "credentials",
        name: "Email and Password",
        credentials: {
          email: { label: "Email", type: "email" },
          password: { label: "Password", type: "password" },
        },
        async authorize(rawCredentials) {
          const parsed = loginSchema.safeParse(rawCredentials);
          if (!parsed.success) {
            return null;
          }
          try {
            const user = await authService.authenticateCredentials(parsed.data, {
              ipAddress: "authjs-credentials",
            });
            return {
              id: user.id,
              name: user.name,
              email: user.email,
              role: user.role,
              status: user.status,
            };
          } catch {
            return null;
          }
        },
      }),
    ],
    callbacks: {
      async jwt({ token, user }) {
        // Initial sign-in via Auth.js credentials flow -> create PostgreSQL Session row
        if (user?.id && !token.sessionToken) {
          const created = await authService.createSession(user.id);
          token.sessionToken = created.sessionToken;
          token.userId = user.id;
          token.role = (user as { role?: UserRole }).role ?? UserRole.REALTOR;
          token.status = (user as { status?: UserStatus }).status ?? UserStatus.ACTIVE;
          return token;
        }

        // Every request: validate against PostgreSQL Session table for instant revocation
        const sessionToken =
          typeof token.sessionToken === "string" ? token.sessionToken : "";
        if (!sessionToken) {
          return null;
        }

        const activeUser = await authService.validateSessionToken(sessionToken);
        if (!activeUser) {
          return null;
        }

        token.userId = activeUser.id;
        token.name = activeUser.name;
        token.email = activeUser.email;
        token.role = activeUser.role;
        token.status = activeUser.status;
        return token;
      },
      async session({ session, token }) {
        if (!token?.userId || !token?.sessionToken) {
          return { ...session, user: undefined as never };
        }

        session.user = {
          ...session.user,
          id: String(token.userId),
          name: String(token.name ?? ""),
          email: String(token.email ?? ""),
          role: token.role as UserRole,
          status: token.status as UserStatus,
        };
        (session as { sessionToken?: string }).sessionToken = String(
          token.sessionToken
        );
        return session;
      },
    },
    events: {
      async signOut(message) {
        if ("token" in message && message.token?.sessionToken) {
          await authService.revokeSession(
            String(message.token.sessionToken),
            message.token.userId ? String(message.token.userId) : undefined
          );
        }
      },
    },
  };
}

export const { handlers, auth, signIn, signOut } = NextAuth(() =>
  buildAuthConfig()
);

/**
 * Mint an Auth.js encrypted session cookie payload pointing to a PostgreSQL Session row.
 * Used by POST /api/v1/auth/login so REST clients receive exact domain error codes
 * while sharing the exact Auth.js session cookie format.
 */
export async function encodeAuthSessionCookie(params: {
  sessionToken: string;
  userId: string;
  name: string;
  email: string;
  role: UserRole;
  status: UserStatus;
}): Promise<string> {
  return encode({
    secret: env.authSecret,
    salt: AUTH_COOKIE_NAME,
    maxAge: env.sessionMaxAgeSeconds,
    token: {
      sub: params.userId,
      userId: params.userId,
      name: params.name,
      email: params.email,
      role: params.role,
      status: params.status,
      sessionToken: params.sessionToken,
    },
  });
}
