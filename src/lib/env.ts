function parseNumber(value: string | undefined, fallback: number): number {
  if (!value) return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function parseAllowlist(value: string | undefined): string[] {
  if (!value) return [];
  return value
    .split(",")
    .map((d) => d.trim().toLowerCase().replace(/^@/, ""))
    .filter(Boolean);
}

export const env = {
  get nodeEnv() {
    return process.env.NODE_ENV ?? "development";
  },
  get isProduction() {
    return process.env.NODE_ENV === "production";
  },
  get appUrl() {
    const explicit = process.env.APP_URL || process.env.AUTH_URL;
    if (explicit) {
      return explicit.replace(/\/$/, "");
    }
    const vercelHost =
      process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL;
    if (vercelHost) {
      const normalized = vercelHost.startsWith("http")
        ? vercelHost
        : `https://${vercelHost}`;
      return normalized.replace(/\/$/, "");
    }
    return "http://localhost:3000";
  },
  get authSecret() {
    const secret = process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET;
    const isBuildPhase = process.env.NEXT_PHASE === "phase-production-build";
    if (!secret && process.env.NODE_ENV === "production" && !isBuildPhase) {
      throw new Error("AUTH_SECRET must be set in production");
    }
    return secret ?? "dev-only-insecure-secret-do-not-use-in-prod-32bytes";
  },
  get companyEmailDomainAllowlist(): string[] {
    return parseAllowlist(process.env.COMPANY_EMAIL_DOMAIN_ALLOWLIST);
  },
  get smtpHost() {
    return process.env.SMTP_HOST ?? "";
  },
  get smtpPort() {
    return parseNumber(process.env.SMTP_PORT, 1025);
  },
  get smtpSecure() {
    return process.env.SMTP_SECURE === "true";
  },
  get smtpUser() {
    return process.env.SMTP_USER ?? "";
  },
  get smtpPass() {
    return process.env.SMTP_PASS ?? "";
  },
  get emailFrom() {
    return process.env.EMAIL_FROM ?? "Da Ace Cribs Logs <no-reply@daacecribs.com>";
  },
  get emailTimeoutMs() {
    return parseNumber(process.env.EMAIL_TIMEOUT_MS, 8000);
  },
  get turnstileSecretKey() {
    return process.env.TURNSTILE_SECRET_KEY ?? "";
  },
  get loginMaxAttempts() {
    return parseNumber(process.env.LOGIN_MAX_ATTEMPTS, 5);
  },
  get loginLockoutMinutes() {
    return parseNumber(process.env.LOGIN_LOCKOUT_MINUTES, 15);
  },
  get sessionMaxAgeSeconds() {
    return parseNumber(process.env.SESSION_MAX_AGE_DAYS, 7) * 24 * 60 * 60;
  },
};
