import { env } from "@/lib/env";

export const AUTH_COOKIE_NAME = env.isProduction
  ? "__Secure-authjs.session-token"
  : "authjs.session-token";
