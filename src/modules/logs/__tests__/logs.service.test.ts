import { describe, it, expect, beforeEach } from "vitest";
import { UserRole, UserStatus, type PrismaClient } from "@prisma/client";
import { LogsService } from "../logs.service";
import { createDailyLogSchema } from "../logs.schemas";
import { AuditService } from "@/modules/audit";
import type { PublicUser } from "@/modules/auth";

interface StoredLog {
  id: string;
  realtorId: string;
  logDate: Date;
  inspection: boolean;
  inspectionProperty: string | null;
  createdAt: Date;
  updatedAt: Date;
  contacts: Array<{ id: string; logId: string; name: string; phone: string }>;
  locations: Array<{ id: string; logId: string; name: string }>;
}

interface StoredVersion {
  id: string;
  logId: string;
  version: number;
  snapshot: unknown;
  changedById: string;
  changedAt: Date;
  reason: string | null;
}

interface StoredIdem {
  id: string;
  key: string;
  scope: string;
  userId: string;
  requestHash: string;
  statusCode: number;
  responseBody: unknown;
  createdAt: Date;
  expiresAt: Date;
}

function createInMemoryLogsDb(getNow: () => Date) {
  let seq = 1;
  const logs = new Map<string, StoredLog>();
  const versions: StoredVersion[] = [];
  const idems = new Map<string, StoredIdem>();
  const audits: Array<Record<string, unknown>> = [];

  const idemKey = (k: string, s: string, u: string) => `${k}::${s}::${u}`;

  const db = {
    dailyLog: {
      findUnique: async ({
        where,
      }: {
        where: { id?: string; realtorId_logDate?: { realtorId: string; logDate: Date } };
      }) => {
        if (where.id) return logs.get(where.id) ?? null;
        if (where.realtorId_logDate) {
          const targetIso = where.realtorId_logDate.logDate.toISOString().slice(0, 10);
          for (const l of logs.values()) {
            if (
              l.realtorId === where.realtorId_logDate.realtorId &&
              l.logDate.toISOString().slice(0, 10) === targetIso
            ) {
              return l;
            }
          }
        }
        return null;
      },
      findMany: async ({
        where,
        take,
      }: {
        where: { realtorId: string };
        take: number;
      }) => {
        return Array.from(logs.values())
          .filter((l) => l.realtorId === where.realtorId)
          .sort((a, b) => b.logDate.getTime() - a.logDate.getTime())
          .slice(0, take);
      },
      create: async ({
        data,
      }: {
        data: {
          realtorId: string;
          logDate: Date;
          inspection: boolean;
          inspectionProperty: string | null;
          contacts?: { create: Array<{ name: string; phone: string }> };
          locations: { create: Array<{ name: string }> };
        };
      }) => {
        const now = getNow();
        const id = `log_${seq++}`;
        const row: StoredLog = {
          id,
          realtorId: data.realtorId,
          logDate: data.logDate,
          inspection: data.inspection,
          inspectionProperty: data.inspectionProperty,
          createdAt: now,
          updatedAt: now,
          contacts: (data.contacts?.create ?? []).map((c) => ({
            id: `ct_${seq++}`,
            logId: id,
            name: c.name,
            phone: c.phone,
          })),
          locations: data.locations.create.map((l) => ({
            id: `loc_${seq++}`,
            logId: id,
            name: l.name,
          })),
        };
        logs.set(id, row);
        return row;
      },
      update: async ({
        where,
        data,
      }: {
        where: { id: string };
        data: {
          inspection: boolean;
          inspectionProperty: string | null;
          contacts?: { create: Array<{ name: string; phone: string }> };
          locations: { create: Array<{ name: string }> };
        };
      }) => {
        const existing = logs.get(where.id);
        if (!existing) throw new Error("Log not found");
        const updated: StoredLog = {
          ...existing,
          inspection: data.inspection,
          inspectionProperty: data.inspectionProperty,
          updatedAt: getNow(),
          contacts: (data.contacts?.create ?? []).map((c) => ({
            id: `ct_${seq++}`,
            logId: existing.id,
            name: c.name,
            phone: c.phone,
          })),
          locations: data.locations.create.map((l) => ({
            id: `loc_${seq++}`,
            logId: existing.id,
            name: l.name,
          })),
        };
        logs.set(existing.id, updated);
        return updated;
      },
    },
    logContact: {
      deleteMany: async ({ where }: { where: { logId: string } }) => {
        const l = logs.get(where.logId);
        if (l) l.contacts = [];
      },
    },
    logLocation: {
      deleteMany: async ({ where }: { where: { logId: string } }) => {
        const l = logs.get(where.logId);
        if (l) l.locations = [];
      },
    },
    logVersion: {
      create: async ({
        data,
      }: {
        data: {
          logId: string;
          version: number;
          snapshot: unknown;
          changedById: string;
          reason: string | null;
        };
      }) => {
        const row: StoredVersion = {
          id: `ver_${seq++}`,
          ...data,
          changedAt: getNow(),
        };
        versions.push(row);
        return row;
      },
      findFirst: async ({ where }: { where: { logId: string } }) => {
        const matching = versions
          .filter((v) => v.logId === where.logId)
          .sort((a, b) => b.version - a.version);
        return matching[0] ?? null;
      },
    },
    idempotencyKey: {
      findUnique: async ({
        where,
      }: {
        where: { key_scope_userId: { key: string; scope: string; userId: string } };
      }) => {
        const k = where.key_scope_userId;
        return idems.get(idemKey(k.key, k.scope, k.userId)) ?? null;
      },
      create: async ({ data }: { data: Omit<StoredIdem, "id" | "createdAt"> }) => {
        const row: StoredIdem = {
          id: `idem_${seq++}`,
          ...data,
          createdAt: getNow(),
        };
        idems.set(idemKey(row.key, row.scope, row.userId), row);
        return row;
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
    logs,
    versions,
    idems,
    audits,
  };
}

const realtorA: PublicUser = {
  id: "realtor_a",
  name: "Realtor A",
  email: "a@example.com",
  phone: "+2348011111111",
  role: UserRole.REALTOR,
  status: UserStatus.ACTIVE,
  emailVerifiedAt: new Date("2026-12-01T00:00:00Z"),
  createdAt: new Date("2026-12-01T00:00:00Z"),
};

const realtorB: PublicUser = {
  id: "realtor_b",
  name: "Realtor B",
  email: "b@example.com",
  phone: "+2348022222222",
  role: UserRole.REALTOR,
  status: UserStatus.ACTIVE,
  emailVerifiedAt: new Date("2026-12-01T00:00:00Z"),
  createdAt: new Date("2026-12-01T00:00:00Z"),
};

const superAdmin: PublicUser = {
  id: "admin_1",
  name: "Super Admin",
  email: "admin@example.com",
  phone: "+2348000000000",
  role: UserRole.SUPER_ADMIN,
  status: UserStatus.ACTIVE,
  emailVerifiedAt: new Date("2026-12-01T00:00:00Z"),
  createdAt: new Date("2026-12-01T00:00:00Z"),
};

describe("LogsService (Stage 2: One-per-day, Idempotency, Africa/Lagos Date, RBAC, 24h Window)", () => {
  let currentTime: Date;
  let state: ReturnType<typeof createInMemoryLogsDb>;
  let service: LogsService;

  beforeEach(() => {
    // 2026-12-07T23:30:00Z = 2026-12-08 00:30 WAT (Africa/Lagos)
    currentTime = new Date("2026-12-07T23:30:00.000Z");
    state = createInMemoryLogsDb(() => currentTime);
    service = new LogsService({
      db: state.db,
      audit: new AuditService(state.db),
      now: () => currentTime,
    });
  });

  it("auto-fills Africa/Lagos date server-side, allows 0 optional contacts, and enforces one log per realtor per day", async () => {
    const res = await service.createTodayLog(
      realtorA,
      {
        contacts: [],
        inspection: false,
        inspectionProperty: null,
        locations: ["Lekki Phase 1", "Ikoyi"],
      },
      "idem-key-0001"
    );

    expect(res.statusCode).toBe(201);
    expect(res.body.log.logDate).toBe("2026-12-08"); // Africa/Lagos date across UTC midnight
    expect(res.body.log.dayOfWeek).toBe("Tuesday");
    expect(res.body.log.contacts).toHaveLength(0);
    expect(res.body.log.locations).toHaveLength(2);
    expect(state.versions).toHaveLength(1);
    expect(state.versions[0].version).toBe(1);

    // Second submission on the same day with a different idempotency key is rejected
    await expect(
      service.createTodayLog(
        realtorA,
        {
          contacts: [],
          inspection: true,
          inspectionProperty: "Banana Island Villa",
          locations: ["Ikoyi"],
        },
        "idem-key-0002"
      )
    ).rejects.toMatchObject({ statusCode: 409, code: "DAILY_LOG_ALREADY_EXISTS" });

    // Another realtor CAN submit on the same day
    const resB = await service.createTodayLog(
      realtorB,
      {
        contacts: [{ name: "Client B", phone: "+2348099999999" }],
        inspection: true,
        inspectionProperty: "Victoria Island Penthouse",
        locations: ["Victoria Island"],
      },
      "idem-key-0003"
    );
    expect(resB.statusCode).toBe(201);
    expect(state.logs.size).toBe(2);
  });

  it("replays the exact response for duplicate Idempotency-Key without creating duplicates", async () => {
    const payload = {
      contacts: [{ name: "Mrs. Bello", phone: "+2348055555555" }],
      inspection: true,
      inspectionProperty: "Chevy View Terrace",
      locations: ["Chevron Drive"],
    };

    const first = await service.createTodayLog(realtorA, payload, "double-tap-key-1");
    const retry = await service.createTodayLog(realtorA, payload, "double-tap-key-1");

    expect(retry.statusCode).toBe(201);
    expect(retry.body.replayed).toBe(true);
    expect(retry.body.log.id).toBe(first.body.log.id);
    expect(state.logs.size).toBe(1);

    // Reusing the same idempotency key with a different payload throws 409 conflict
    await expect(
      service.createTodayLog(
        realtorA,
        { ...payload, locations: ["Ajah"] },
        "double-tap-key-1"
      )
    ).rejects.toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_KEY_CONFLICT" });
  });

  it("blocks a REALTOR from reading or editing another realtor's log", async () => {
    const created = await service.createTodayLog(
      realtorA,
      {
        contacts: [],
        inspection: false,
        inspectionProperty: null,
        locations: ["Sangotedo"],
      },
      "owner-test-key"
    );

    // Realtor B cannot read Realtor A's log
    await expect(service.getLogById(realtorB, created.body.log.id)).rejects.toMatchObject({
      statusCode: 403,
      code: "FORBIDDEN",
    });

    // Realtor B cannot edit Realtor A's log
    await expect(
      service.updateLog(realtorB, created.body.log.id, {
        contacts: [],
        inspection: false,
        inspectionProperty: null,
        locations: ["Yaba"],
      })
    ).rejects.toMatchObject({
      statusCode: 403,
      code: "FORBIDDEN",
    });
  });

  it("allows REALTOR edit within 24h (creating immutable LogVersion v2), blocks after 24h, and still allows SUPER_ADMIN", async () => {
    const created = await service.createTodayLog(
      realtorA,
      {
        contacts: [],
        inspection: false,
        inspectionProperty: null,
        locations: ["Lekki"],
      },
      "edit-window-key"
    );

    // 5 hours later -> REALTOR edit allowed
    currentTime = new Date(currentTime.getTime() + 5 * 60 * 60 * 1000);
    const edited = await service.updateLog(realtorA, created.body.log.id, {
      contacts: [{ name: "Mr. Okon", phone: "+2348077777777" }],
      inspection: true,
      inspectionProperty: "Lekki Gardens Phase 4",
      locations: ["Lekki", "Ikate"],
      reason: "Added inspection details",
    });

    expect(edited.inspection).toBe(true);
    expect(edited.contacts).toHaveLength(1);
    expect(state.versions).toHaveLength(2);
    expect(state.versions[1].version).toBe(2);

    // 25 hours after initial submission -> REALTOR edit blocked
    currentTime = new Date("2026-12-09T00:31:00.000Z");
    await expect(
      service.updateLog(realtorA, created.body.log.id, {
        contacts: [],
        inspection: false,
        inspectionProperty: null,
        locations: ["Lekki"],
      })
    ).rejects.toMatchObject({ statusCode: 403, code: "EDIT_WINDOW_EXPIRED" });

    // SUPER_ADMIN can still edit after 24h (creates version 3)
    const adminEdited = await service.updateLog(superAdmin, created.body.log.id, {
      contacts: [{ name: "Mr. Okon", phone: "+2348077777777" }],
      inspection: true,
      inspectionProperty: "Lekki Gardens Phase 4 (Corrected)",
      locations: ["Lekki", "Ikate"],
      reason: "Admin correction",
    });
    expect(adminEdited.inspectionProperty).toBe("Lekki Gardens Phase 4 (Corrected)");
    expect(state.versions).toHaveLength(3);
    expect(state.versions[2].version).toBe(3);
  });

  it("rejects unknown fields like logDate or fuel on realtor log payload", () => {
    const withFuel = createDailyLogSchema.safeParse({
      locations: ["Lekki"],
      inspection: false,
      fuel: 5000,
    });
    expect(withFuel.success).toBe(false);

    const withLogDate = createDailyLogSchema.safeParse({
      locations: ["Lekki"],
      inspection: false,
      logDate: "2026-01-01",
    });
    expect(withLogDate.success).toBe(false);

    const missingProperty = createDailyLogSchema.safeParse({
      locations: ["Lekki"],
      inspection: true,
      inspectionProperty: "",
    });
    expect(missingProperty.success).toBe(false);
  });
});
