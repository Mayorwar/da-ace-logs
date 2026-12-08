import { describe, it, expect, vi, afterEach } from "vitest";
import { NextRequest } from "next/server";
import { logger } from "../logger";
import { verifyCsrfOrigin } from "../http";

describe("Security Hardening (Logger Redaction & CSRF Origin Enforcement)", () => {
  const originalEnv = process.env.NODE_ENV;

  afterEach(() => {
    vi.restoreAllMocks();
    (process.env as Record<string, string | undefined>).NODE_ENV = originalEnv;
  });

  it("redacts passwords, tokens, secrets, and cookies from structured JSON logs", () => {
    const spy = vi.spyOn(console, "log").mockImplementation(() => undefined);

    logger.info("security.audit_check", {
      requestId: "req-123",
      email: "user@daacecribs.com",
      password: "SuperSecretPassword!123",
      passwordHash: "$argon2id$secret",
      sessionToken: "opaque-session-token-xyz",
      nested: {
        smtpPass: "mail-secret",
        authorization: "Bearer xyz",
      },
    });

    expect(spy).toHaveBeenCalledTimes(1);
    const line = String(spy.mock.calls[0]?.[0] ?? "");
    expect(line).toContain("req-123");
    expect(line).toContain("user@daacecribs.com");
    expect(line).not.toContain("SuperSecretPassword!123");
    expect(line).not.toContain("$argon2id$secret");
    expect(line).not.toContain("opaque-session-token-xyz");
    expect(line).not.toContain("mail-secret");
    expect(line).not.toContain("Bearer xyz");
    expect(line).toContain("[REDACTED]");
  });

  it("rejects cookie-authenticated POST without Origin/Referer in production", () => {
    (process.env as Record<string, string | undefined>).NODE_ENV = "production";

    const req = new NextRequest("https://logs.daacecribs.com/api/v1/logs", {
      method: "POST",
      headers: {
        host: "logs.daacecribs.com",
        cookie: "__Secure-authjs.session-token=abc",
      },
    });

    expect(() => verifyCsrfOrigin(req)).toThrowError(/missing Origin/i);
  });

  it("allows same-origin POST in production when Origin matches host", () => {
    (process.env as Record<string, string | undefined>).NODE_ENV = "production";

    const req = new NextRequest("https://logs.daacecribs.com/api/v1/logs", {
      method: "POST",
      headers: {
        host: "logs.daacecribs.com",
        origin: "https://logs.daacecribs.com",
        cookie: "__Secure-authjs.session-token=abc",
      },
    });

    expect(() => verifyCsrfOrigin(req)).not.toThrow();
  });
});
