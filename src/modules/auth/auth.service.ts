import { Prisma, PrismaClient, UserRole, UserStatus } from "@prisma/client";
import { prisma as defaultPrisma } from "@/lib/prisma";
import { env } from "@/lib/env";
import { Errors } from "@/lib/errors";
import { generateOpaqueToken, hashToken } from "@/lib/crypto";
import {
  buildPasswordResetEmail,
  buildVerificationEmail,
  emailService as defaultEmailService,
  type EmailTransport,
} from "@/lib/email";
import { logger } from "@/lib/logger";
import { auditService as defaultAuditService, type AuditService } from "@/modules/audit";
import { realtimeBus } from "@/modules/realtime";
import { hashPassword, verifyDummyPassword, verifyPassword } from "./auth.password";
import { verifySignupBotProtection } from "./auth.bot";
import type {
  ListRealtorsQuery,
  LoginInput,
  ResetPasswordInput,
  SignupInput,
} from "./auth.schemas";

export interface PublicUser {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: UserRole;
  status: UserStatus;
  emailVerifiedAt: Date | null;
  createdAt: Date;
}

export interface AuthServiceDeps {
  db?: PrismaClient;
  email?: EmailTransport;
  audit?: AuditService;
  skipBotCheck?: boolean;
}

const VERIFICATION_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const PASSWORD_RESET_TTL_MS = 60 * 60 * 1000; // 1 hour

function toPublicUser(user: {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: UserRole;
  status: UserStatus;
  emailVerifiedAt: Date | null;
  createdAt: Date;
}): PublicUser {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    phone: user.phone,
    role: user.role,
    status: user.status,
    emailVerifiedAt: user.emailVerifiedAt,
    createdAt: user.createdAt,
  };
}

function matchesAllowlistedDomain(email: string, allowlist: string[]): boolean {
  if (allowlist.length === 0) return false;
  const domain = email.split("@")[1]?.toLowerCase();
  if (!domain) return false;
  return allowlist.includes(domain);
}

export class AuthService {
  private readonly db: PrismaClient;
  private readonly email: EmailTransport;
  private readonly audit: AuditService;
  private readonly skipBotCheck: boolean;
  private readonly requireEmailVerification: boolean;

  constructor(deps: AuthServiceDeps = {}) {
    this.db = deps.db ?? defaultPrisma;
    this.email = deps.email ?? defaultEmailService;
    this.audit = deps.audit ?? defaultAuditService;
    this.skipBotCheck = deps.skipBotCheck ?? false;
    // Use Super Admin approval alone when SMTP is not configured; keep email verification when SMTP or a test email transport is provided.
    this.requireEmailVerification = Boolean(deps.email || env.smtpHost);
  }

  /**
   * Realtor self-registration.
   * Role is strictly forced to REALTOR.
   * Status starts as PENDING unless COMPANY_EMAIL_DOMAIN_ALLOWLIST matches.
   */
  async registerRealtor(
    input: SignupInput,
    meta: { ipAddress: string; requestId?: string }
  ): Promise<{
    user: PublicUser;
    requiresApproval: boolean;
    requiresEmailVerification: boolean;
  }> {
    if (!this.skipBotCheck) {
      await verifySignupBotProtection({
        website: input.website,
        formStartedAt: input.formStartedAt,
        formDurationMs: input.formDurationMs,
        turnstileToken: input.turnstileToken,
        ipAddress: meta.ipAddress,
        requestId: meta.requestId,
      });
    }

    const normalizedEmail = input.email.trim().toLowerCase();
    const existing = await this.db.user.findUnique({
      where: { email: normalizedEmail },
      select: { id: true },
    });

    if (existing) {
      throw Errors.conflict(
        "An account with this email address already exists.",
        "EMAIL_ALREADY_REGISTERED"
      );
    }

    const passwordHash = await hashPassword(input.password);
    const autoApproved = matchesAllowlistedDomain(
      normalizedEmail,
      env.companyEmailDomainAllowlist
    );
    const initialStatus = autoApproved ? UserStatus.ACTIVE : UserStatus.PENDING;

    const rawToken = this.requireEmailVerification ? generateOpaqueToken(32) : "";
    const tokenHash = rawToken ? hashToken(rawToken) : "";
    const expiresAt = new Date(Date.now() + VERIFICATION_TTL_MS);

    const user = await this.db.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: {
          name: input.name.trim(),
          email: normalizedEmail,
          phone: input.phone.trim(),
          passwordHash,
          role: UserRole.REALTOR,
          status: initialStatus,
          emailVerifiedAt:
            !this.requireEmailVerification && initialStatus === UserStatus.ACTIVE
              ? new Date()
              : null,
        },
      });

      if (this.requireEmailVerification && tokenHash) {
        await tx.emailVerificationToken.create({
          data: {
            userId: created.id,
            tokenHash,
            expiresAt,
          },
        });
      }

      await this.audit.record(
        {
          actorId: created.id,
          action: "AUTH_REALTOR_SIGNED_UP",
          entityType: "User",
          entityId: created.id,
          metadata: {
            status: initialStatus,
            autoApprovedByDomain: autoApproved,
            requiresEmailVerification: this.requireEmailVerification,
            ipAddress: meta.ipAddress,
          },
        },
        tx
      );

      return created;
    });

    if (this.requireEmailVerification && rawToken) {
      const verifyUrl = `${env.appUrl}/verify-email?token=${encodeURIComponent(rawToken)}`;
      const emailPayload = buildVerificationEmail({ name: user.name, verifyUrl });

      try {
        await this.email.send({
          to: user.email,
          ...emailPayload,
          requestId: meta.requestId,
        });
      } catch (err) {
        // Do not rollback user registration if SMTP is transiently down; user can request resend.
        logger.error("auth.verification_email_failed", {
          requestId: meta.requestId,
          userId: user.id,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }

    realtimeBus.publish("signup.created", {
      userId: user.id,
      status: user.status,
    });

    return {
      user: toPublicUser(user),
      requiresApproval: initialStatus === UserStatus.PENDING,
      requiresEmailVerification: this.requireEmailVerification,
    };
  }

  /**
   * Verify email address using single-use token.
   */
  async verifyEmail(
    rawToken: string,
    meta: { ipAddress?: string; requestId?: string } = {}
  ): Promise<{ verified: true; status: UserStatus; requiresApproval: boolean }> {
    const tokenHash = hashToken(rawToken.trim());
    const record = await this.db.emailVerificationToken.findUnique({
      where: { tokenHash },
      include: { user: true },
    });

    if (!record || record.usedAt !== null || record.expiresAt <= new Date()) {
      throw Errors.badRequest(
        "This verification link is invalid or has expired.",
        "INVALID_OR_EXPIRED_TOKEN"
      );
    }

    const now = new Date();
    const updatedUser = await this.db.$transaction(async (tx) => {
      await tx.emailVerificationToken.update({
        where: { id: record.id },
        data: { usedAt: now },
      });

      const user = await tx.user.update({
        where: { id: record.userId },
        data: { emailVerifiedAt: record.user.emailVerifiedAt ?? now },
      });

      await this.audit.record(
        {
          actorId: user.id,
          action: "AUTH_EMAIL_VERIFIED",
          entityType: "User",
          entityId: user.id,
          metadata: { ipAddress: meta.ipAddress ?? "unknown" },
        },
        tx
      );

      return user;
    });

    return {
      verified: true,
      status: updatedUser.status,
      requiresApproval: updatedUser.status === UserStatus.PENDING,
    };
  }

  /**
   * Resend verification email (always succeeds silently to avoid email enumeration).
   */
  async resendVerificationEmail(
    email: string,
    meta: { requestId?: string } = {}
  ): Promise<void> {
    const normalizedEmail = email.trim().toLowerCase();
    const user = await this.db.user.findUnique({
      where: { email: normalizedEmail },
    });

    if (
      !user ||
      user.emailVerifiedAt !== null ||
      user.status === UserStatus.REJECTED ||
      user.status === UserStatus.DEACTIVATED
    ) {
      return;
    }

    const rawToken = generateOpaqueToken(32);
    const tokenHash = hashToken(rawToken);
    const expiresAt = new Date(Date.now() + VERIFICATION_TTL_MS);

    await this.db.emailVerificationToken.create({
      data: {
        userId: user.id,
        tokenHash,
        expiresAt,
      },
    });

    const verifyUrl = `${env.appUrl}/verify-email?token=${encodeURIComponent(rawToken)}`;
    const emailPayload = buildVerificationEmail({ name: user.name, verifyUrl });

    await this.email.send({
      to: user.email,
      ...emailPayload,
      requestId: meta.requestId,
    });
  }

  /**
   * Authenticates email + password, enforces lockout, email verification, and account status.
   * Never issues a session for PENDING, REJECTED, DEACTIVATED, or unverified accounts.
   */
  async authenticateCredentials(
    input: LoginInput,
    meta: { ipAddress: string; userAgent?: string; requestId?: string }
  ): Promise<PublicUser> {
    const normalizedEmail = input.email.trim().toLowerCase();
    const user = await this.db.user.findUnique({
      where: { email: normalizedEmail },
    });

    if (!user) {
      await verifyDummyPassword(input.password);
      throw Errors.unauthorized("Invalid email or password.", "INVALID_CREDENTIALS");
    }

    const now = new Date();
    if (user.lockedUntil && user.lockedUntil > now) {
      const remainingMin = Math.max(
        1,
        Math.ceil((user.lockedUntil.getTime() - now.getTime()) / 60_000)
      );
      throw Errors.locked(
        `Account temporarily locked due to failed login attempts. Try again in ${remainingMin} minute(s).`
      );
    }

    const validPassword = await verifyPassword(user.passwordHash, input.password);
    if (!validPassword) {
      const nextAttempts = user.failedLoginAttempts + 1;
      const shouldLock = nextAttempts >= env.loginMaxAttempts;
      const lockedUntil = shouldLock
        ? new Date(now.getTime() + env.loginLockoutMinutes * 60_000)
        : null;

      await this.db.user.update({
        where: { id: user.id },
        data: {
          failedLoginAttempts: shouldLock ? 0 : nextAttempts,
          lockedUntil,
        },
      });

      if (shouldLock) {
        await this.audit.record({
          actorId: user.id,
          action: "AUTH_ACCOUNT_LOCKED",
          entityType: "User",
          entityId: user.id,
          metadata: {
            ipAddress: meta.ipAddress,
            lockoutMinutes: env.loginLockoutMinutes,
          },
        });
        throw Errors.locked(
          `Too many failed attempts. Account locked for ${env.loginLockoutMinutes} minutes.`
        );
      }

      throw Errors.unauthorized("Invalid email or password.", "INVALID_CREDENTIALS");
    }

    // Reset failed login counter on valid credentials
    if (user.failedLoginAttempts > 0 || user.lockedUntil !== null) {
      await this.db.user.update({
        where: { id: user.id },
        data: { failedLoginAttempts: 0, lockedUntil: null },
      });
    }

    if (this.requireEmailVerification && !user.emailVerifiedAt) {
      throw Errors.forbidden(
        "Please verify your email address before logging in.",
        "EMAIL_NOT_VERIFIED"
      );
    }

    if (user.status === UserStatus.PENDING) {
      throw Errors.forbidden(
        "Your account is pending Super Admin approval. You will be able to log in once approved.",
        "ACCOUNT_PENDING"
      );
    }

    if (user.status === UserStatus.REJECTED) {
      throw Errors.forbidden(
        "Your registration was declined by the Super Admin.",
        "ACCOUNT_REJECTED"
      );
    }

    if (user.status === UserStatus.DEACTIVATED) {
      throw Errors.forbidden(
        "Your account has been deactivated. Please contact the Super Admin.",
        "ACCOUNT_DEACTIVATED"
      );
    }

    await this.audit.record({
      actorId: user.id,
      action: "AUTH_LOGIN_SUCCESS",
      entityType: "User",
      entityId: user.id,
      metadata: {
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent ?? "unknown",
      },
    });

    return toPublicUser(user);
  }

  /**
   * Create a database-backed session row for instant revocation support.
   */
  async createSession(
    userId: string,
    meta: { ipAddress?: string; userAgent?: string } = {}
  ): Promise<{ sessionToken: string; expires: Date }> {
    const sessionToken = generateOpaqueToken(32);
    const expires = new Date(Date.now() + env.sessionMaxAgeSeconds * 1000);

    await this.db.session.create({
      data: {
        sessionToken,
        userId,
        expires,
        ipAddress: meta.ipAddress ?? null,
        userAgent: meta.userAgent ?? null,
      },
    });

    return { sessionToken, expires };
  }

  /**
   * Validate a database-backed session token and ensure the user is still ACTIVE & verified.
   */
  async validateSessionToken(sessionToken: string): Promise<PublicUser | null> {
    if (!sessionToken) return null;

    const session = await this.db.session.findUnique({
      where: { sessionToken },
      include: { user: true },
    });

    if (!session) return null;

    if (session.expires <= new Date()) {
      await this.db.session.delete({ where: { id: session.id } }).catch(() => undefined);
      return null;
    }

    if (
      session.user.status !== UserStatus.ACTIVE ||
      (this.requireEmailVerification && session.user.emailVerifiedAt === null)
    ) {
      // Instantly remove stale sessions belonging to deactivated/non-active users
      await this.db.session.deleteMany({ where: { userId: session.userId } }).catch(() => undefined);
      return null;
    }

    return toPublicUser(session.user);
  }

  async revokeSession(sessionToken: string, actorId?: string): Promise<void> {
    if (!sessionToken) return;
    await this.db.session.deleteMany({ where: { sessionToken } });
    if (actorId) {
      await this.audit.record({
        actorId,
        action: "AUTH_LOGOUT",
        entityType: "User",
        entityId: actorId,
        metadata: {},
      });
    }
  }

  async revokeAllUserSessions(userId: string): Promise<void> {
    await this.db.session.deleteMany({ where: { userId } });
  }

  /**
   * Request password reset email (silent on unknown email to prevent enumeration).
   */
  async requestPasswordReset(
    email: string,
    meta: { ipAddress?: string; requestId?: string } = {}
  ): Promise<void> {
    const normalizedEmail = email.trim().toLowerCase();
    const user = await this.db.user.findUnique({
      where: { email: normalizedEmail },
    });

    if (
      !user ||
      user.status === UserStatus.REJECTED ||
      user.status === UserStatus.DEACTIVATED
    ) {
      return;
    }

    const rawToken = generateOpaqueToken(32);
    const tokenHash = hashToken(rawToken);
    const expiresAt = new Date(Date.now() + PASSWORD_RESET_TTL_MS);

    await this.db.$transaction(async (tx) => {
      await tx.passwordResetToken.updateMany({
        where: { userId: user.id, usedAt: null },
        data: { usedAt: new Date() },
      });

      await tx.passwordResetToken.create({
        data: {
          userId: user.id,
          tokenHash,
          expiresAt,
        },
      });

      await this.audit.record(
        {
          actorId: user.id,
          action: "AUTH_PASSWORD_RESET_REQUESTED",
          entityType: "User",
          entityId: user.id,
          metadata: { ipAddress: meta.ipAddress ?? "unknown" },
        },
        tx
      );
    });

    const resetUrl = `${env.appUrl}/reset-password?token=${encodeURIComponent(rawToken)}`;
    const emailPayload = buildPasswordResetEmail({ name: user.name, resetUrl });

    await this.email.send({
      to: user.email,
      ...emailPayload,
      requestId: meta.requestId,
    });
  }

  /**
   * Complete password reset and revoke all existing sessions immediately.
   */
  async resetPassword(
    input: ResetPasswordInput,
    meta: { ipAddress?: string } = {}
  ): Promise<void> {
    const tokenHash = hashToken(input.token.trim());
    const record = await this.db.passwordResetToken.findUnique({
      where: { tokenHash },
      include: { user: true },
    });

    if (!record || record.usedAt !== null || record.expiresAt <= new Date()) {
      throw Errors.badRequest(
        "This password reset link is invalid or has expired.",
        "INVALID_OR_EXPIRED_TOKEN"
      );
    }

    const newHash = await hashPassword(input.password);
    const now = new Date();

    await this.db.$transaction(async (tx) => {
      await tx.passwordResetToken.update({
        where: { id: record.id },
        data: { usedAt: now },
      });

      await tx.user.update({
        where: { id: record.userId },
        data: {
          passwordHash: newHash,
          failedLoginAttempts: 0,
          lockedUntil: null,
        },
      });

      // Immediately terminate all active sessions for this user
      await tx.session.deleteMany({ where: { userId: record.userId } });

      await this.audit.record(
        {
          actorId: record.userId,
          action: "AUTH_PASSWORD_RESET_COMPLETED",
          entityType: "User",
          entityId: record.userId,
          metadata: { ipAddress: meta.ipAddress ?? "unknown" },
        },
        tx
      );
    });
  }

  /**
   * SUPER_ADMIN: List realtors with cursor pagination and status/search filter.
   */
  async listRealtors(query: ListRealtorsQuery): Promise<{
    items: PublicUser[];
    nextCursor: string | null;
    counts: Record<UserStatus, number>;
  }> {
    const where: Prisma.UserWhereInput = {
      role: UserRole.REALTOR,
      ...(query.status ? { status: query.status } : {}),
      ...(query.search
        ? {
            OR: [
              { name: { contains: query.search, mode: "insensitive" } },
              { email: { contains: query.search, mode: "insensitive" } },
              { phone: { contains: query.search, mode: "insensitive" } },
            ],
          }
        : {}),
    };

    const [rows, groupedCounts] = await Promise.all([
      this.db.user.findMany({
        where,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: query.limit + 1,
        ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
      }),
      this.db.user.groupBy({
        by: ["status"],
        where: { role: UserRole.REALTOR },
        _count: { _all: true },
      }),
    ]);

    const hasMore = rows.length > query.limit;
    const sliced = hasMore ? rows.slice(0, query.limit) : rows;
    const nextCursor = hasMore ? sliced[sliced.length - 1]?.id ?? null : null;

    const counts: Record<UserStatus, number> = {
      PENDING: 0,
      ACTIVE: 0,
      REJECTED: 0,
      DEACTIVATED: 0,
    };
    for (const row of groupedCounts) {
      counts[row.status] = row._count._all;
    }

    return {
      items: sliced.map(toPublicUser),
      nextCursor,
      counts,
    };
  }

  /**
   * SUPER_ADMIN: Approve a pending (or previously rejected) realtor.
   */
  async approveRealtor(adminId: string, realtorId: string): Promise<PublicUser> {
    const target = await this.db.user.findUnique({ where: { id: realtorId } });
    if (!target || target.role !== UserRole.REALTOR) {
      throw Errors.notFound("Realtor account not found.");
    }

    if (target.status === UserStatus.ACTIVE && target.emailVerifiedAt !== null) {
      return toPublicUser(target);
    }

    const updated = await this.db.$transaction(async (tx) => {
      const user = await tx.user.update({
        where: { id: realtorId },
        data: {
          status: UserStatus.ACTIVE,
          emailVerifiedAt: target.emailVerifiedAt ?? new Date(),
        },
      });

      await this.audit.record(
        {
          actorId: adminId,
          action: "ADMIN_REALTOR_APPROVED",
          entityType: "User",
          entityId: realtorId,
          metadata: { previousStatus: target.status, newStatus: UserStatus.ACTIVE },
        },
        tx
      );

      return user;
    });

    realtimeBus.publish("realtor.status_changed", {
      userId: updated.id,
      status: updated.status,
    });

    return toPublicUser(updated);
  }

  /**
   * SUPER_ADMIN: Reject a pending realtor registration.
   */
  async rejectRealtor(
    adminId: string,
    realtorId: string,
    reason?: string
  ): Promise<PublicUser> {
    const target = await this.db.user.findUnique({ where: { id: realtorId } });
    if (!target || target.role !== UserRole.REALTOR) {
      throw Errors.notFound("Realtor account not found.");
    }

    const updated = await this.db.$transaction(async (tx) => {
      const user = await tx.user.update({
        where: { id: realtorId },
        data: { status: UserStatus.REJECTED },
      });

      await tx.session.deleteMany({ where: { userId: realtorId } });

      await this.audit.record(
        {
          actorId: adminId,
          action: "ADMIN_REALTOR_REJECTED",
          entityType: "User",
          entityId: realtorId,
          metadata: {
            previousStatus: target.status,
            newStatus: UserStatus.REJECTED,
            reason: reason ?? null,
          },
        },
        tx
      );

      return user;
    });

    realtimeBus.publish("realtor.status_changed", {
      userId: updated.id,
      status: updated.status,
    });

    return toPublicUser(updated);
  }

  /**
   * SUPER_ADMIN: Deactivate a user and immediately revoke all their DB sessions.
   */
  async deactivateUser(
    adminId: string,
    targetUserId: string,
    reason?: string
  ): Promise<PublicUser> {
    if (adminId === targetUserId) {
      throw Errors.badRequest("You cannot deactivate your own Super Admin account.");
    }

    const target = await this.db.user.findUnique({ where: { id: targetUserId } });
    if (!target) {
      throw Errors.notFound("User account not found.");
    }

    const updated = await this.db.$transaction(async (tx) => {
      const user = await tx.user.update({
        where: { id: targetUserId },
        data: { status: UserStatus.DEACTIVATED },
      });

      // Instant session revocation
      await tx.session.deleteMany({ where: { userId: targetUserId } });

      await this.audit.record(
        {
          actorId: adminId,
          action: "ADMIN_USER_DEACTIVATED",
          entityType: "User",
          entityId: targetUserId,
          metadata: {
            previousStatus: target.status,
            newStatus: UserStatus.DEACTIVATED,
            reason: reason ?? null,
          },
        },
        tx
      );

      return user;
    });

    realtimeBus.publish("realtor.status_changed", {
      userId: updated.id,
      status: updated.status,
    });

    return toPublicUser(updated);
  }

  /**
   * SUPER_ADMIN: Reactivate a deactivated realtor.
   */
  async reactivateUser(adminId: string, targetUserId: string): Promise<PublicUser> {
    const target = await this.db.user.findUnique({ where: { id: targetUserId } });
    if (!target || target.role !== UserRole.REALTOR) {
      throw Errors.notFound("Realtor account not found.");
    }

    const updated = await this.db.$transaction(async (tx) => {
      const user = await tx.user.update({
        where: { id: targetUserId },
        data: { status: UserStatus.ACTIVE },
      });

      await this.audit.record(
        {
          actorId: adminId,
          action: "ADMIN_USER_REACTIVATED",
          entityType: "User",
          entityId: targetUserId,
          metadata: { previousStatus: target.status, newStatus: UserStatus.ACTIVE },
        },
        tx
      );

      return user;
    });

    realtimeBus.publish("realtor.status_changed", {
      userId: updated.id,
      status: updated.status,
    });

    return toPublicUser(updated);
  }
}

export const authService = new AuthService();
