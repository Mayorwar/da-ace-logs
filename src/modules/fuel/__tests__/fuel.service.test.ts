import { describe, it, expect, beforeEach } from "vitest";
import { UserRole, UserStatus, type PrismaClient } from "@prisma/client";
import { FuelService } from "../fuel.service";
import { recordFuelSchema } from "../fuel.schemas";
import { AuditService } from "@/modules/audit";
import type { PublicUser } from "@/modules/auth/auth.service";

interface StoredFuel {
  id: string;
  entryDate: Date;
  amountKobo: number;
  recordedById: string;
  note: string | null;
  revertedFromId: string | null;
  createdAt: Date;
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

function createFuelMockDb(getNow: () => Date) {
  let seq = 1;
  const entries: StoredFuel[] = [];
  const idems = new Map<string, StoredIdem>();
  const audits: Array<Record<string, unknown>> = [];

  const idemKey = (k: string, s: string, u: string) => `${k}::${s}::${u}`;

  const withRecorder = (row: StoredFuel) => ({
    ...row,
    recordedBy: {
      id: superAdmin.id,
      name: superAdmin.name,
      email: superAdmin.email,
    },
  });

  const db = {
    fuelEntry: {
      create: async ({
        data,
      }: {
        data: {
          entryDate: Date;
          amountKobo: number;
          recordedById: string;
          note: string | null;
          revertedFromId: string | null;
        };
      }) => {
        const row: StoredFuel = {
          id: `fuel_${seq++}`,
          ...data,
          createdAt: getNow(),
        };
        entries.push(row);
        return withRecorder(row);
      },
      findUnique: async ({ where }: { where: { id: string } }) => {
        const found = entries.find((e) => e.id === where.id);
        return found ? withRecorder(found) : null;
      },
      findFirst: async ({
        where,
      }: {
        where?: { entryDate?: Date };
      }) => {
        const matching = entries
          .filter((e) =>
            where?.entryDate
              ? e.entryDate.toISOString().slice(0, 10) ===
                where.entryDate.toISOString().slice(0, 10)
              : true
          )
          .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
        return matching[0] ? withRecorder(matching[0]) : null;
      },
      findMany: async ({
        where,
        take,
      }: {
        where?: {
          entryDate?: { gte?: Date; lte?: Date; equals?: Date };
        };
        take?: number;
      }) => {
        let filtered = [...entries];
        if (where?.entryDate?.equals) {
          const target = where.entryDate.equals.toISOString().slice(0, 10);
          filtered = filtered.filter(
            (e) => e.entryDate.toISOString().slice(0, 10) === target
          );
        }
        if (where?.entryDate?.gte) {
          const gte = where.entryDate.gte.toISOString().slice(0, 10);
          filtered = filtered.filter(
            (e) => e.entryDate.toISOString().slice(0, 10) >= gte
          );
        }
        if (where?.entryDate?.lte) {
          const lte = where.entryDate.lte.toISOString().slice(0, 10);
          filtered = filtered.filter(
            (e) => e.entryDate.toISOString().slice(0, 10) <= lte
          );
        }
        filtered.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
        if (typeof take === "number") filtered = filtered.slice(0, take);
        return filtered.map(withRecorder);
      },
      count: async () => entries.length,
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
    entries,
    audits,
  };
}

describe("FuelService (Stage 4: Integer Kobo, Append-Only History, Non-Destructive Revert, RBAC)", () => {
  let currentTime: Date;
  let state: ReturnType<typeof createFuelMockDb>;
  let service: FuelService;

  beforeEach(() => {
    currentTime = new Date("2026-12-08T10:00:00.000Z");
    state = createFuelMockDb(() => currentTime);
    service = new FuelService({
      db: state.db,
      audit: new AuditService(state.db),
      now: () => currentTime,
    });
  });

  it("stores exact integer kobo, stays strictly append-only, and reverts by inserting a new entry", async () => {
    const parsed = recordFuelSchema.parse({
      entryDate: "2026-12-08",
      amountNaira: "15,500.75",
      note: "Morning refill",
    });
    expect(parsed.amountKobo).toBe(1_550_075);

    const first = await service.recordEntry(superAdmin, parsed, "fuel-idem-001");
    expect(first.statusCode).toBe(201);
    expect(first.body.entry.amountKobo).toBe(1_550_075);

    // Second entry same day (correction) -> appends, never deletes or overwrites
    currentTime = new Date("2026-12-08T11:00:00.000Z");
    const second = await service.recordEntry(
      superAdmin,
      { entryDate: "2026-12-08", amountKobo: 2_000_000, note: "Corrected receipt" },
      "fuel-idem-002"
    );
    expect(second.body.entry.amountKobo).toBe(2_000_000);
    expect(state.entries).toHaveLength(2);

    const overviewAfterEdit = await service.getOverview(superAdmin);
    expect(overviewAfterEdit.totals.todayKobo).toBe(2_000_000);
    expect(overviewAfterEdit.totals.totalEntries).toBe(2);

    // Revert to first entry -> appends a 3rd entry with revertedFromId set!
    currentTime = new Date("2026-12-08T12:00:00.000Z");
    const reverted = await service.revertEntry(superAdmin, first.body.entry.id, {
      note: "Original receipt was accurate",
    });
    expect(state.entries).toHaveLength(3);
    expect(reverted.amountKobo).toBe(1_550_075);
    expect(reverted.revertedFromId).toBe(first.body.entry.id);

    const overviewAfterRevert = await service.getOverview(superAdmin);
    expect(overviewAfterRevert.totals.todayKobo).toBe(1_550_075);

    const history = await service.listHistory(superAdmin, { limit: 25 });
    expect(history.items).toHaveLength(3);
    expect(history.items[0].id).toBe(reverted.id);
    expect(history.items[0].isCurrentForDate).toBe(true);
    expect(history.items[1].isCurrentForDate).toBe(false);
    expect(history.items[2].isCurrentForDate).toBe(false);
  });

  it("replays identical Idempotency-Key without creating duplicate fuel entries", async () => {
    const input = { entryDate: "2026-12-08", amountKobo: 500_000, note: null };
    const first = await service.recordEntry(superAdmin, input, "fuel-dup-key");
    const replay = await service.recordEntry(superAdmin, input, "fuel-dup-key");

    expect(replay.body.replayed).toBe(true);
    expect(replay.body.entry.id).toBe(first.body.entry.id);
    expect(state.entries).toHaveLength(1);

    await expect(
      service.recordEntry(
        superAdmin,
        { ...input, amountKobo: 900_000 },
        "fuel-dup-key"
      )
    ).rejects.toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_KEY_CONFLICT" });
  });

  it("blocks REALTOR from reading, recording, or reverting any fuel data", async () => {
    await expect(service.getOverview(realtorUser)).rejects.toMatchObject({
      statusCode: 403,
      code: "FORBIDDEN",
    });
    await expect(
      service.listHistory(realtorUser, { limit: 25 })
    ).rejects.toMatchObject({
      statusCode: 403,
      code: "FORBIDDEN",
    });
    await expect(
      service.recordEntry(
        realtorUser,
        { entryDate: "2026-12-08", amountKobo: 100_000, note: null },
        "realtor-fuel-attempt"
      )
    ).rejects.toMatchObject({
      statusCode: 403,
      code: "FORBIDDEN",
    });
    await expect(
      service.revertEntry(realtorUser, "fuel_1")
    ).rejects.toMatchObject({
      statusCode: 403,
      code: "FORBIDDEN",
    });
  });
});
