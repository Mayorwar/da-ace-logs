import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { UserRole, UserStatus, type PrismaClient } from "@prisma/client";
import { AuthService } from "../auth.service";
import { AuditService } from "@/modules/audit";
import type { EmailTransport, SendEmailInput } from "@/lib/email";

interface MockUser {
  id: string;
  name: string;
  email: string;
  phone: string;
  passwordHash: string;
  role: UserRole;
  status: UserStatus;
  emailVerifiedAt: Date | null;
  failedLoginAttempts: number;
  lockedUntil: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

interface MockSession {
  id: string;
  sessionToken: string;
  userId: string;
  expires: Date;
  ipAddress: string | null;
  userAgent: string | null;
  createdAt: Date;
  updatedAt: Date;
}

interface MockToken {
  id: string;
  userId: string;
  tokenHash: string;
  expiresAt: Date;
  usedAt: Date | null;
  createdAt: Date;
}

function createInMemoryDb() {
  let seq = 1;
  const users = new Map<string, MockUser>();
  const sessions = new Map<string, MockSession>();
  const verifications = new Map<string, MockToken>();
  const resets = new Map<string, MockToken>();
  const audits: Array<Record<string, unknown>> = [];

  const db = {
    user: {
      findUnique: async ({ where }: { where: { email?: string; id?: string } }) => {
        if (where.id) return users.get(where.id) ?? null;
        if (where.email) {
          for (const u of users.values()) {
            if (u.email === where.email) return u;
          }
        }
        return null;
      },
      create: async ({ data }: { data: Partial<MockUser> }) => {
        const now = new Date();
        const user: MockUser = {
          id: `usr_${seq++}`,
          name: data.name!,
          email: data.email!,
          phone: data.phone!,
          passwordHash: data.passwordHash!,
          role: data.role ?? UserRole.REALTOR,
          status: data.status ?? UserStatus.PENDING,
          emailVerifiedAt: data.emailVerifiedAt ?? null,
          failedLoginAttempts: 0,
          lockedUntil: null,
          createdAt: now,
          updatedAt: now,
        };
        users.set(user.id, user);
        return user;
      },
      update: async ({
        where,
        data,
      }: {
        where: { id: string };
        data: Partial<MockUser>;
      }) => {
        const existing = users.get(where.id);
        if (!existing) throw new Error("User not found");
        const updated = { ...existing, ...data, updatedAt: new Date() };
        users.set(where.id, updated);
        return updated;
      },
    },
    session: {
      create: async ({ data }: { data: Partial<MockSession> }) => {
        const now = new Date();
        const session: MockSession = {
          id: `ses_${seq++}`,
          sessionToken: data.sessionToken!,
          userId: data.userId!,
          expires: data.expires!,
          ipAddress: data.ipAddress ?? null,
          userAgent: data.userAgent ?? null,
          createdAt: now,
          updatedAt: now,
        };
        sessions.set(session.sessionToken, session);
        return session;
      },
      findUnique: async ({ where }: { where: { sessionToken: string } }) => {
        const s = sessions.get(where.sessionToken);
        if (!s) return null;
        const user = users.get(s.userId);
        return user ? { ...s, user } : null;
      },
      delete: async ({ where }: { where: { id: string } }) => {
        for (const [k, v] of sessions.entries()) {
          if (v.id === where.id) sessions.delete(k);
        }
      },
      deleteMany: async ({
        where,
      }: {
        where: { userId?: string; sessionToken?: string };
      }) => {
        for (const [k, v] of sessions.entries()) {
          if (
            (where.userId && v.userId === where.userId) ||
            (where.sessionToken && v.sessionToken === where.sessionToken)
          ) {
            sessions.delete(k);
          }
        }
      },
    },
    emailVerificationToken: {
      create: async ({ data }: { data: Partial<MockToken> }) => {
        const row: MockToken = {
          id: `evt_${seq++}`,
          userId: data.userId!,
          tokenHash: data.tokenHash!,
          expiresAt: data.expiresAt!,
          usedAt: null,
          createdAt: new Date(),
        };
        verifications.set(row.tokenHash, row);
        return row;
      },
      findUnique: async ({ where }: { where: { tokenHash: string } }) => {
        const row = verifications.get(where.tokenHash);
        if (!row) return null;
        const user = users.get(row.userId);
        return user ? { ...row, user } : null;
      },
      update: async ({
        where,
        data,
      }: {
        where: { id: string };
        data: Partial<MockToken>;
      }) => {
        for (const [k, v] of verifications.entries()) {
          if (v.id === where.id) {
            const updated = { ...v, ...data };
            verifications.set(k, updated);
            return updated;
          }
        }
        throw new Error("Token not found");
      },
    },
    passwordResetToken: {
      create: async ({ data }: { data: Partial<MockToken> }) => {
        const row: MockToken = {
          id: `prt_${seq++}`,
          userId: data.userId!,
          tokenHash: data.tokenHash!,
          expiresAt: data.expiresAt!,
          usedAt: null,
          createdAt: new Date(),
        };
        resets.set(row.tokenHash, row);
        return row;
      },
      findUnique: async ({ where }: { where: { tokenHash: string } }) => {
        const row = resets.get(where.tokenHash);
        if (!row) return null;
        const user = users.get(row.userId);
        return user ? { ...row, user } : null;
      },
      update: async ({
        where,
        data,
      }: {
        where: { id: string };
        data: Partial<MockToken>;
      }) => {
        for (const [k, v] of resets.entries()) {
          if (v.id === where.id) {
            const updated = { ...v, ...data };
            resets.set(k, updated);
            return updated;
          }
        }
        throw new Error("Token not found");
      },
      updateMany: async ({
        where,
        data,
      }: {
        where: { userId: string; usedAt: null };
        data: Partial<MockToken>;
      }) => {
        for (const [k, v] of resets.entries()) {
          if (v.userId === where.userId && v.usedAt === null) {
            resets.set(k, { ...v, ...data });
          }
        }
      },
    },
    auditEvent: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        audits.push(data);
        return data;
      },
    },
    $transaction: async <T>(fn: (tx: unknown) => Promise<T>) => fn(db),
  };

  return {
    db: db as unknown as PrismaClient,
    users,
    sessions,
    audits,
  };
}

function extractTokenFromEmail(email: SendEmailInput): string {
  const match = email.text.match(/token=([^\s]+)/);
  if (!match) throw new Error("Token not found in email body");
  return decodeURIComponent(match[1]);
}

describe("AuthService (Stage 1: Sign-up, Verification, Approval, Sessions, Lockout)", () => {
  const sentEmails: SendEmailInput[] = [];
  const mockEmail: EmailTransport = {
    send: async (input) => {
      sentEmails.push(input);
    },
  };

  let state: ReturnType<typeof createInMemoryDb>;
  let service: AuthService;
  const originalAllowlist = process.env.COMPANY_EMAIL_DOMAIN_ALLOWLIST;

  beforeEach(() => {
    sentEmails.length = 0;
    delete process.env.COMPANY_EMAIL_DOMAIN_ALLOWLIST;
    state = createInMemoryDb();
    service = new AuthService({
      db: state.db,
      email: mockEmail,
      audit: new AuditService(state.db),
      skipBotCheck: false,
    });
  });

  afterEach(() => {
    if (originalAllowlist === undefined) {
      delete process.env.COMPANY_EMAIL_DOMAIN_ALLOWLIST;
    } else {
      process.env.COMPANY_EMAIL_DOMAIN_ALLOWLIST = originalAllowlist;
    }
  });

  it("registers a realtor as PENDING with Argon2id hash and blocks login until verified AND approved", async () => {
    const signup = await service.registerRealtor(
      {
        name: "Test Realtor",
        email: "realtor1@example.com",
        phone: "+2348012345678",
        password: "StrongPassword!2026",
        confirmPassword: "StrongPassword!2026",
        website: "",
        formStartedAt: Date.now() - 4000,
      },
      { ipAddress: "127.0.0.1" }
    );

    expect(signup.user.role).toBe(UserRole.REALTOR);
    expect(signup.user.status).toBe(UserStatus.PENDING);
    expect(signup.requiresApproval).toBe(true);
    expect(sentEmails).toHaveLength(1);

    const storedUser = state.users.get(signup.user.id)!;
    expect(storedUser.passwordHash.startsWith("$argon2id$")).toBe(true);
    expect(storedUser.passwordHash).not.toContain("StrongPassword!2026");

    // 1. Unverified PENDING user cannot log in
    await expect(
      service.authenticateCredentials(
        { email: "realtor1@example.com", password: "StrongPassword!2026" },
        { ipAddress: "127.0.0.1" }
      )
    ).rejects.toMatchObject({ statusCode: 403, code: "EMAIL_NOT_VERIFIED" });

    // 2. Verify email
    const token = extractTokenFromEmail(sentEmails[0]);
    const verified = await service.verifyEmail(token);
    expect(verified.verified).toBe(true);
    expect(verified.status).toBe(UserStatus.PENDING);
    expect(verified.requiresApproval).toBe(true);

    // 3. Verified PENDING user STILL cannot log in until SUPER_ADMIN approves
    await expect(
      service.authenticateCredentials(
        { email: "realtor1@example.com", password: "StrongPassword!2026" },
        { ipAddress: "127.0.0.1" }
      )
    ).rejects.toMatchObject({ statusCode: 403, code: "ACCOUNT_PENDING" });

    // 4. Super Admin approves -> login now succeeds
    const approved = await service.approveRealtor("admin_1", signup.user.id);
    expect(approved.status).toBe(UserStatus.ACTIVE);

    const authed = await service.authenticateCredentials(
      { email: "realtor1@example.com", password: "StrongPassword!2026" },
      { ipAddress: "127.0.0.1" }
    );
    expect(authed.id).toBe(signup.user.id);
    expect(authed.role).toBe(UserRole.REALTOR);
  });

  it("supports optional company email domain allowlist to skip manual PENDING approval", async () => {
    process.env.COMPANY_EMAIL_DOMAIN_ALLOWLIST = "daacecribs.com";

    const signup = await service.registerRealtor(
      {
        name: "Allowlisted Realtor",
        email: "agent@daacecribs.com",
        phone: "+2348099999999",
        password: "CompanyPassword!2026",
        confirmPassword: "CompanyPassword!2026",
        website: "",
        formStartedAt: Date.now() - 4000,
      },
      { ipAddress: "127.0.0.1" }
    );

    expect(signup.user.status).toBe(UserStatus.ACTIVE);
    expect(signup.requiresApproval).toBe(false);

    // Still must verify email before first login
    await expect(
      service.authenticateCredentials(
        { email: "agent@daacecribs.com", password: "CompanyPassword!2026" },
        { ipAddress: "127.0.0.1" }
      )
    ).rejects.toMatchObject({ statusCode: 403, code: "EMAIL_NOT_VERIFIED" });

    const token = extractTokenFromEmail(sentEmails[0]);
    await service.verifyEmail(token);

    const authed = await service.authenticateCredentials(
      { email: "agent@daacecribs.com", password: "CompanyPassword!2026" },
      { ipAddress: "127.0.0.1" }
    );
    expect(authed.email).toBe("agent@daacecribs.com");
  });

  it("instantly revokes database-backed sessions when SUPER_ADMIN deactivates a user", async () => {
    const signup = await service.registerRealtor(
      {
        name: "Active Realtor",
        email: "active@example.com",
        phone: "+2348022222222",
        password: "StrongPassword!2026",
        confirmPassword: "StrongPassword!2026",
        website: "",
        formStartedAt: Date.now() - 4000,
      },
      { ipAddress: "127.0.0.1" }
    );
    await service.verifyEmail(extractTokenFromEmail(sentEmails[0]));
    await service.approveRealtor("admin_1", signup.user.id);

    const session = await service.createSession(signup.user.id, {
      ipAddress: "127.0.0.1",
    });
    const activeBefore = await service.validateSessionToken(session.sessionToken);
    expect(activeBefore?.id).toBe(signup.user.id);

    // Deactivate -> deletes DB sessions immediately
    await service.deactivateUser("admin_1", signup.user.id, "Left company");

    const activeAfter = await service.validateSessionToken(session.sessionToken);
    expect(activeAfter).toBeNull();
    expect(state.sessions.size).toBe(0);

    // Cannot log in again
    await expect(
      service.authenticateCredentials(
        { email: "active@example.com", password: "StrongPassword!2026" },
        { ipAddress: "127.0.0.1" }
      )
    ).rejects.toMatchObject({ statusCode: 403, code: "ACCOUNT_DEACTIVATED" });
  });

  it("locks account after repeated failed login attempts", async () => {
    const signup = await service.registerRealtor(
      {
        name: "Lockout Realtor",
        email: "lockout@example.com",
        phone: "+2348033333333",
        password: "StrongPassword!2026",
        confirmPassword: "StrongPassword!2026",
        website: "",
        formStartedAt: Date.now() - 4000,
      },
      { ipAddress: "127.0.0.1" }
    );
    await service.verifyEmail(extractTokenFromEmail(sentEmails[0]));
    await service.approveRealtor("admin_1", signup.user.id);

    // 4 wrong attempts -> 401
    for (let i = 0; i < 4; i++) {
      await expect(
        service.authenticateCredentials(
          { email: "lockout@example.com", password: "WrongPassword123" },
          { ipAddress: "127.0.0.1" }
        )
      ).rejects.toMatchObject({ statusCode: 401, code: "INVALID_CREDENTIALS" });
    }

    // 5th wrong attempt -> 423 ACCOUNT_LOCKED
    await expect(
      service.authenticateCredentials(
        { email: "lockout@example.com", password: "WrongPassword123" },
        { ipAddress: "127.0.0.1" }
      )
    ).rejects.toMatchObject({ statusCode: 423, code: "ACCOUNT_LOCKED" });

    // Even correct password is blocked while locked
    await expect(
      service.authenticateCredentials(
        { email: "lockout@example.com", password: "StrongPassword!2026" },
        { ipAddress: "127.0.0.1" }
      )
    ).rejects.toMatchObject({ statusCode: 423, code: "ACCOUNT_LOCKED" });
  });

  it("resets password via emailed token and revokes existing sessions", async () => {
    const signup = await service.registerRealtor(
      {
        name: "Reset Realtor",
        email: "reset@example.com",
        phone: "+2348044444444",
        password: "OldPassword!2026",
        confirmPassword: "OldPassword!2026",
        website: "",
        formStartedAt: Date.now() - 4000,
      },
      { ipAddress: "127.0.0.1" }
    );
    await service.verifyEmail(extractTokenFromEmail(sentEmails[0]));
    await service.approveRealtor("admin_1", signup.user.id);

    const oldSession = await service.createSession(signup.user.id);
    await service.requestPasswordReset("reset@example.com");
    expect(sentEmails).toHaveLength(2);

    const resetToken = extractTokenFromEmail(sentEmails[1]);
    await service.resetPassword({
      token: resetToken,
      password: "NewPassword!2026",
      confirmPassword: "NewPassword!2026",
    });

    // Old session revoked
    expect(await service.validateSessionToken(oldSession.sessionToken)).toBeNull();

    // New password works
    const authed = await service.authenticateCredentials(
      { email: "reset@example.com", password: "NewPassword!2026" },
      { ipAddress: "127.0.0.1" }
    );
    expect(authed.id).toBe(signup.user.id);
  });

  it("blocks bot sign-up when honeypot field is filled", async () => {
    await expect(
      service.registerRealtor(
        {
          name: "Spam Bot",
          email: "bot@example.com",
          phone: "+2348055555555",
          password: "BotPassword!2026",
          confirmPassword: "BotPassword!2026",
          website: "https://spam.example",
          formStartedAt: Date.now() - 4000,
        },
        { ipAddress: "127.0.0.1" }
      )
    ).rejects.toMatchObject({ statusCode: 400, code: "BOT_DETECTED" });
  });
});
