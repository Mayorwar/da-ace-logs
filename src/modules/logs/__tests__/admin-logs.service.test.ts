import { describe, it, expect, beforeEach } from "vitest";
import { UserRole, UserStatus, type PrismaClient } from "@prisma/client";
import { AdminLogsService } from "../admin-logs.service";
import { AuditService } from "@/modules/audit";
import { formatNairaFromKobo, parseNairaStringToKobo } from "@/lib/currency";
import type { PublicUser } from "@/modules/auth/auth.service";
import type { LogVersionSnapshotRecord } from "../logs.service";

interface StoredLog {
  id: string;
  realtorId: string;
  logDate: Date;
  inspection: boolean;
  inspectionProperty: string | null;
  createdAt: Date;
  updatedAt: Date;
  realtor: {
    id: string;
    name: string;
    email: string;
    phone: string;
    status: UserStatus;
  };
  contacts: Array<{ id: string; name: string; phone: string }>;
  locations: Array<{ id: string; name: string }>;
}

interface StoredVersion {
  id: string;
  logId: string;
  version: number;
  snapshot: LogVersionSnapshotRecord;
  changedById: string;
  changedAt: Date;
  reason: string | null;
}

const superAdmin: PublicUser = {
  id: "admin_1",
  name: "Super Admin",
  email: "admin@daacecribs.com",
  phone: "+2348000000000",
  role: UserRole.SUPER_ADMIN,
  status: UserStatus.ACTIVE,
  emailVerifiedAt: new Date("2026-12-01T00:00:00Z"),
  createdAt: new Date("2026-12-01T00:00:00Z"),
};

const realtorUser: PublicUser = {
  id: "realtor_1",
  name: "Realtor One",
  email: "r1@example.com",
  phone: "+2348011111111",
  role: UserRole.REALTOR,
  status: UserStatus.ACTIVE,
  emailVerifiedAt: new Date("2026-12-01T00:00:00Z"),
  createdAt: new Date("2026-12-01T00:00:00Z"),
};

function createAdminMockDb() {
  let seq = 10;
  const now = new Date("2026-12-08T10:00:00Z");

  const log: StoredLog = {
    id: "log_1",
    realtorId: "realtor_1",
    logDate: new Date("2026-12-08T00:00:00.000Z"),
    inspection: true,
    inspectionProperty: "Edited Property V2",
    createdAt: now,
    updatedAt: now,
    realtor: {
      id: "realtor_1",
      name: "Realtor One",
      email: "r1@example.com",
      phone: "+2348011111111",
      status: UserStatus.ACTIVE,
    },
    contacts: [{ id: "c2", name: "Client V2", phone: "+2348022222222" }],
    locations: [{ id: "l2", name: "Ikoyi" }],
  };

  const versions: StoredVersion[] = [
    {
      id: "ver_1",
      logId: "log_1",
      version: 1,
      changedById: "realtor_1",
      changedAt: new Date("2026-12-08T09:00:00Z"),
      reason: "Initial submission",
      snapshot: {
        before: null,
        after: {
          logDate: "2026-12-08",
          inspection: false,
          inspectionProperty: null,
          contacts: [],
          locations: ["Lekki Phase 1"],
        },
      },
    },
    {
      id: "ver_2",
      logId: "log_1",
      version: 2,
      changedById: "admin_1",
      changedAt: new Date("2026-12-08T10:00:00Z"),
      reason: "Admin edit",
      snapshot: {
        before: {
          logDate: "2026-12-08",
          inspection: false,
          inspectionProperty: null,
          contacts: [],
          locations: ["Lekki Phase 1"],
        },
        after: {
          logDate: "2026-12-08",
          inspection: true,
          inspectionProperty: "Edited Property V2",
          contacts: [{ name: "Client V2", phone: "+2348022222222" }],
          locations: ["Ikoyi"],
        },
      },
    },
  ];

  const audits: Array<Record<string, unknown>> = [];

  const db = {
    user: {
      findMany: async () => [
        {
          id: "realtor_1",
          name: "Realtor One",
          email: "r1@example.com",
          phone: "+2348011111111",
        },
        {
          id: "realtor_2",
          name: "Realtor Two",
          email: "r2@example.com",
          phone: "+2348099999999",
        },
      ],
      count: async () => 3,
    },
    fuelEntry: {
      findFirst: async () => ({ amountKobo: 2_500_000 }),
    },
    dailyLog: {
      findUnique: async ({ where }: { where: { id: string } }) =>
        where.id === log.id
          ? { ...log, _count: { versions: versions.length } }
          : null,
      findMany: async () => [{ ...log, _count: { versions: versions.length } }],
      update: async ({
        data,
      }: {
        data: {
          inspection: boolean;
          inspectionProperty: string | null;
          contacts?: { create: Array<{ name: string; phone: string }> };
          locations: { create: Array<{ name: string }> };
        };
      }) => {
        log.inspection = data.inspection;
        log.inspectionProperty = data.inspectionProperty;
        log.contacts = (data.contacts?.create ?? []).map((c) => ({
          id: `c_${seq++}`,
          ...c,
        }));
        log.locations = data.locations.create.map((l) => ({
          id: `l_${seq++}`,
          ...l,
        }));
        log.updatedAt = new Date();
        return { ...log, _count: { versions: versions.length } };
      },
    },
    logContact: {
      deleteMany: async () => {
        log.contacts = [];
      },
    },
    logLocation: {
      deleteMany: async () => {
        log.locations = [];
      },
    },
    logVersion: {
      findUnique: async ({
        where,
      }: {
        where: { logId_version: { logId: string; version: number } };
      }) =>
        versions.find(
          (v) =>
            v.logId === where.logId_version.logId &&
            v.version === where.logId_version.version
        ) ?? null,
      findFirst: async ({ where }: { where: { logId: string } }) =>
        versions
          .filter((v) => v.logId === where.logId)
          .sort((a, b) => b.version - a.version)[0] ?? null,
      findMany: async () =>
        [...versions]
          .sort((a, b) => b.version - a.version)
          .map((v) => ({
            ...v,
            changedBy:
              v.changedById === "admin_1"
                ? {
                    id: "admin_1",
                    name: "Super Admin",
                    email: "admin@daacecribs.com",
                    role: UserRole.SUPER_ADMIN,
                  }
                : {
                    id: "realtor_1",
                    name: "Realtor One",
                    email: "r1@example.com",
                    role: UserRole.REALTOR,
                  },
          })),
      create: async ({
        data,
      }: {
        data: {
          logId: string;
          version: number;
          snapshot: LogVersionSnapshotRecord;
          changedById: string;
          reason: string | null;
        };
      }) => {
        const created: StoredVersion = {
          id: `ver_${seq++}`,
          ...data,
          changedAt: new Date(),
        };
        versions.push(created);
        return created;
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
    log,
    versions,
    audits,
  };
}

describe("AdminLogsService (Stage 3: Dashboard, Versioning, Non-Destructive Revert, RBAC)", () => {
  let state: ReturnType<typeof createAdminMockDb>;
  let service: AdminLogsService;

  beforeEach(() => {
    state = createAdminMockDb();
    service = new AdminLogsService({
      db: state.db,
      audit: new AuditService(state.db),
      now: () => new Date("2026-12-08T11:00:00Z"),
    });
  });

  it("reverts a log to a previous version by appending a NEW immutable version without deleting history", async () => {
    expect(state.versions).toHaveLength(2);
    expect(state.log.inspection).toBe(true);
    expect(state.log.locations[0].name).toBe("Ikoyi");

    const reverted = await service.revertLogToVersion(superAdmin, "log_1", {
      targetVersion: 1,
      reason: "Wrong edit",
    });

    // Creates version 3 rather than deleting version 2!
    expect(reverted.newVersion).toBe(3);
    expect(reverted.revertedToVersion).toBe(1);
    expect(state.versions).toHaveLength(3);
    expect(state.versions.map((v) => v.version)).toEqual([1, 2, 3]);

    // Log state restored to v1
    expect(reverted.log.inspection).toBe(false);
    expect(reverted.log.inspectionProperty).toBeNull();
    expect(reverted.log.contacts).toHaveLength(0);
    expect(reverted.log.locations.map((l) => l.name)).toEqual(["Lekki Phase 1"]);

    // Version 3 records exact before (v2) and after (v1) snapshots
    const v3 = state.versions[2];
    expect(v3.snapshot.before?.inspectionProperty).toBe("Edited Property V2");
    expect(v3.snapshot.after.locations).toEqual(["Lekki Phase 1"]);
    expect(v3.reason).toContain("Reverted to v1");

    // Audit event logged
    expect(state.audits.some((a) => a.action === "LOG_REVERTED")).toBe(true);
  });

  it("computes Super Admin dashboard stats including missing realtors and today's fuel", async () => {
    const dash = await service.getDashboard(superAdmin);

    expect(dash.stats.logsToday).toBe(1);
    expect(dash.stats.activeRealtors).toBe(2);
    expect(dash.stats.missingTodayCount).toBe(1);
    expect(dash.missingRealtors.map((r) => r.id)).toEqual(["realtor_2"]);
    expect(dash.stats.fuelTodayKobo).toBe(2_500_000);
    expect(dash.stats.pendingSignups).toBe(3);
  });

  it("blocks REALTOR from all Super Admin log & version operations", async () => {
    await expect(service.getDashboard(realtorUser)).rejects.toMatchObject({
      statusCode: 403,
      code: "FORBIDDEN",
    });
    await expect(
      service.listAllLogs(realtorUser, { limit: 25 })
    ).rejects.toMatchObject({
      statusCode: 403,
      code: "FORBIDDEN",
    });
    await expect(
      service.getLogVersions(realtorUser, "log_1")
    ).rejects.toMatchObject({
      statusCode: 403,
      code: "FORBIDDEN",
    });
    await expect(
      service.revertLogToVersion(realtorUser, "log_1", { targetVersion: 1 })
    ).rejects.toMatchObject({
      statusCode: 403,
      code: "FORBIDDEN",
    });
  });

  it("converts Naira strings to exact integer kobo without floating-point drift", () => {
    expect(parseNairaStringToKobo("19.99")).toBe(1999);
    expect(parseNairaStringToKobo("12,500.50")).toBe(1_250_050);
    expect(parseNairaStringToKobo("25000")).toBe(2_500_000);
    expect(parseNairaStringToKobo("-500")).toBeNull();
    expect(formatNairaFromKobo(1_250_050)).toBe("₦12,500.50");
  });
});
