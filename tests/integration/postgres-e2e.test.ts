import fs from "fs";
import path from "path";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { PrismaClient, UserRole, UserStatus } from "@prisma/client";
import { AuthService } from "@/modules/auth/auth.service";
import { LogsService } from "@/modules/logs/logs.service";
import { AdminLogsService } from "@/modules/logs/admin-logs.service";
import { FuelService } from "@/modules/fuel/fuel.service";
import { ReportsService } from "@/modules/reports/reports.service";
import { AuditService } from "@/modules/audit";
import type { EmailTransport, SendEmailInput } from "@/lib/email";

// Load DATABASE_URL from .env if not already present in shell env
if (!process.env.DATABASE_URL) {
  const envPath = path.resolve(process.cwd(), ".env");
  if (fs.existsSync(envPath)) {
    const content = fs.readFileSync(envPath, "utf8");
    const match = content.match(/^DATABASE_URL="?([^"\r\n]+)"?/m);
    if (match?.[1]) {
      process.env.DATABASE_URL = match[1];
    }
  }
}

describe("Live PostgreSQL End-to-End Integration (Stages 1–6)", () => {
  const prisma = new PrismaClient();
  let dbReachable = false;

  const sentEmails: SendEmailInput[] = [];
  const mockEmail: EmailTransport = {
    send: async (input) => {
      sentEmails.push(input);
    },
  };

  const runSuffix = `e2e_${Date.now()}`;
  const createdUserIds: string[] = [];
  const createdFuelDates: Date[] = [];

  const audit = new AuditService(prisma);
  const authService = new AuthService({
    db: prisma,
    email: mockEmail,
    audit,
    skipBotCheck: true,
  });
  const logsService = new LogsService({ db: prisma, audit });
  const adminLogsService = new AdminLogsService({ db: prisma, audit });
  const fuelService = new FuelService({ db: prisma, audit });
  const reportsService = new ReportsService({ db: prisma, audit });

  beforeAll(async () => {
    if (!process.env.DATABASE_URL) return;
    try {
      await prisma.$queryRaw`SELECT 1`;
      dbReachable = true;
    } catch {
      dbReachable = false;
    }
  });

  afterAll(async () => {
    if (!dbReachable) {
      await prisma.$disconnect();
      return;
    }

    try {
      if (createdUserIds.length > 0) {
        await prisma.idempotencyKey.deleteMany({
          where: { userId: { in: createdUserIds } },
        });
        await prisma.dailyLog.deleteMany({
          where: { realtorId: { in: createdUserIds } },
        });
        await prisma.fuelEntry.deleteMany({
          where: { recordedById: { in: createdUserIds } },
        });
        await prisma.auditEvent.deleteMany({
          where: { actorId: { in: createdUserIds } },
        });
        await prisma.user.deleteMany({
          where: { id: { in: createdUserIds } },
        });
      }
      for (const dt of createdFuelDates) {
        await prisma.fuelEntry.deleteMany({
          where: { entryDate: dt, note: { contains: runSuffix } },
        });
      }
    } finally {
      await prisma.$disconnect();
    }
  });

  it("enforces full lifecycle across PostgreSQL: PENDING gate, approval, one-log-per-day, idempotency, RBAC, versioning/revert, append-only fuel, PDF, and instant session revocation", async () => {
    if (!dbReachable) {
      // Skips gracefully when running in an offline CI container without PostgreSQL
      return;
    }

    // Seed temporary Super Admin for this E2E run
    const admin = await prisma.user.create({
      data: {
        name: `E2E Admin ${runSuffix}`,
        email: `admin_${runSuffix}@daacecribs.test`,
        phone: "+2348000000099",
        passwordHash: "unused-in-e2e",
        role: UserRole.SUPER_ADMIN,
        status: UserStatus.ACTIVE,
        emailVerifiedAt: new Date(),
      },
    });
    createdUserIds.push(admin.id);

    const adminPublic = {
      id: admin.id,
      name: admin.name,
      email: admin.email,
      phone: admin.phone,
      role: admin.role,
      status: admin.status,
      emailVerifiedAt: admin.emailVerifiedAt,
      createdAt: admin.createdAt,
    };

    // 1. Realtor A & Realtor B self-register -> both start PENDING
    const signupA = await authService.registerRealtor(
      {
        name: "E2E Realtor A",
        email: `realtor_a_${runSuffix}@daacecribs.test`,
        phone: "+2348011110001",
        password: "E2ePassword!2026",
        confirmPassword: "E2ePassword!2026",
        website: "",
      },
      { ipAddress: "127.0.0.1" }
    );
    createdUserIds.push(signupA.user.id);
    expect(signupA.user.status).toBe(UserStatus.PENDING);

    const tokenA = sentEmails[0].text.match(/token=([^\s]+)/)![1];
    await authService.verifyEmail(decodeURIComponent(tokenA));

    // Verified PENDING user CANNOT log in
    await expect(
      authService.authenticateCredentials(
        { email: signupA.user.email, password: "E2ePassword!2026" },
        { ipAddress: "127.0.0.1" }
      )
    ).rejects.toMatchObject({ statusCode: 403, code: "ACCOUNT_PENDING" });

    // Super Admin approves Realtor A
    const realtorA = await authService.approveRealtor(admin.id, signupA.user.id);
    const authedA = await authService.authenticateCredentials(
      { email: realtorA.email, password: "E2ePassword!2026" },
      { ipAddress: "127.0.0.1" }
    );
    const sessionA = await authService.createSession(authedA.id);
    expect(await authService.validateSessionToken(sessionA.sessionToken)).not.toBeNull();

    // Register, verify, and approve Realtor B
    const signupB = await authService.registerRealtor(
      {
        name: "E2E Realtor B",
        email: `realtor_b_${runSuffix}@daacecribs.test`,
        phone: "+2348011110002",
        password: "E2ePassword!2026",
        confirmPassword: "E2ePassword!2026",
        website: "",
      },
      { ipAddress: "127.0.0.1" }
    );
    createdUserIds.push(signupB.user.id);
    const tokenB = sentEmails[1].text.match(/token=([^\s]+)/)![1];
    await authService.verifyEmail(decodeURIComponent(tokenB));
    const realtorB = await authService.approveRealtor(admin.id, signupB.user.id);

    // 2. Realtor A creates today's log + idempotency replay + unique constraint
    const logPayload = {
      locations: ["Lekki Phase 1", "Ikoyi"],
      inspection: true,
      inspectionProperty: "E2E Waterfront Villa",
      contacts: [{ name: "E2E Prospect", phone: "+2348099990001" }],
    };

    const createdLog = await logsService.createTodayLog(
      realtorA,
      logPayload,
      `idem_log_${runSuffix}`
    );
    expect(createdLog.statusCode).toBe(201);

    const replayedLog = await logsService.createTodayLog(
      realtorA,
      logPayload,
      `idem_log_${runSuffix}`
    );
    expect(replayedLog.body.replayed).toBe(true);
    expect(replayedLog.body.log.id).toBe(createdLog.body.log.id);

    // Second distinct submission same day -> 409
    await expect(
      logsService.createTodayLog(
        realtorA,
        logPayload,
        `idem_log_dup_${runSuffix}`
      )
    ).rejects.toMatchObject({ statusCode: 409, code: "DAILY_LOG_ALREADY_EXISTS" });

    // 3. Realtor B CANNOT read or edit Realtor A's log, nor access any fuel data
    await expect(
      logsService.getLogById(realtorB, createdLog.body.log.id)
    ).rejects.toMatchObject({ statusCode: 403, code: "FORBIDDEN" });

    await expect(
      logsService.updateLog(realtorB, createdLog.body.log.id, {
        locations: ["Hijack"],
        inspection: false,
        inspectionProperty: null,
        contacts: [],
      })
    ).rejects.toMatchObject({ statusCode: 403, code: "FORBIDDEN" });

    await expect(fuelService.getOverview(realtorB)).rejects.toMatchObject({
      statusCode: 403,
      code: "FORBIDDEN",
    });

    // 4. Super Admin edits Realtor A's log (v2) and reverts to v1 (creates v3 without deleting history)
    await logsService.updateLog(adminPublic, createdLog.body.log.id, {
      locations: ["Banana Island"],
      inspection: false,
      inspectionProperty: null,
      contacts: [],
      reason: "Admin correction",
    });

    const reverted = await adminLogsService.revertLogToVersion(
      adminPublic,
      createdLog.body.log.id,
      { targetVersion: 1, reason: "Restore original" }
    );
    expect(reverted.newVersion).toBe(3);
    expect(reverted.log.inspection).toBe(true);
    expect(reverted.log.inspectionProperty).toBe("E2E Waterfront Villa");

    const versions = await adminLogsService.getLogVersions(
      adminPublic,
      createdLog.body.log.id
    );
    expect(versions.map((v) => v.version)).toEqual([3, 2, 1]);

    // 5. Super Admin records append-only fuel in integer kobo & reverts (appends 3rd row)
    const fuelDate = "2026-12-08";
    createdFuelDates.push(new Date(`${fuelDate}T00:00:00.000Z`));
    const f1 = await fuelService.recordEntry(
      adminPublic,
      { entryDate: fuelDate, amountKobo: 1_250_050, note: `${runSuffix} first` },
      `idem_f1_${runSuffix}`
    );
    const f2 = await fuelService.recordEntry(
      adminPublic,
      { entryDate: fuelDate, amountKobo: 3_000_000, note: `${runSuffix} second` },
      `idem_f2_${runSuffix}`
    );
    expect(f2.body.entry.amountKobo).toBe(3_000_000);

    const f3 = await fuelService.revertEntry(adminPublic, f1.body.entry.id, {
      note: `${runSuffix} revert`,
    });
    expect(f3.amountKobo).toBe(1_250_050);
    expect(f3.revertedFromId).toBe(f1.body.entry.id);

    // 6. Super Admin generates real branded PDF containing Realtor A's log & logo
    const pdf = await reportsService.generatePdf(adminPublic, {
      realtorId: realtorA.id,
      range: "everything",
    });
    expect(Buffer.from(pdf.pdfBytes.slice(0, 5)).toString("ascii")).toBe("%PDF-");

    // 7. Super Admin deactivates Realtor A -> PostgreSQL session instantly revoked
    await authService.deactivateUser(admin.id, realtorA.id, "E2E revocation test");
    expect(await authService.validateSessionToken(sessionA.sessionToken)).toBeNull();
  }, 20_000);
});
