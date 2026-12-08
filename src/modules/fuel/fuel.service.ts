import { Prisma, PrismaClient, UserRole } from "@prisma/client";
import { prisma as defaultPrisma } from "@/lib/prisma";
import { Errors } from "@/lib/errors";
import { hashRequestPayload } from "@/lib/crypto";
import { formatNairaFromKobo } from "@/lib/currency";
import {
  formatDbDateIso,
  getLagosDateInfo,
  parseIsoDateToDbDate,
} from "@/lib/time";
import { auditService as defaultAuditService, type AuditService } from "@/modules/audit";
import { assertRole } from "@/modules/auth/rbac";
import type { PublicUser } from "@/modules/auth/auth.service";
import { realtimeBus } from "@/modules/realtime";
import type {
  FuelHistoryQuery,
  RecordFuelInput,
  RevertFuelInput,
} from "./fuel.schemas";

const IDEMPOTENCY_TTL_MS = 24 * 60 * 60 * 1000;

export interface FuelEntryDto {
  id: string;
  entryDate: string;
  displayDate: string;
  amountKobo: number;
  formattedAmount: string;
  note: string | null;
  revertedFromId: string | null;
  recordedBy: {
    id: string;
    name: string;
    email: string;
  };
  createdAt: string;
  isCurrentForDate: boolean;
}

export interface DailyEffectiveFuel {
  entryDate: string;
  displayDate: string;
  amountKobo: number;
  formattedAmount: string;
  latestEntryId: string;
  recordedAt: string;
  note: string | null;
}

export interface FuelOverviewDto {
  today: {
    isoDate: string;
    dayOfWeek: string;
    displayDate: string;
  };
  totals: {
    todayKobo: number;
    weekKobo: number;
    monthKobo: number;
    totalEntries: number;
  };
  recentDailyTotals: DailyEffectiveFuel[];
}

export interface FuelServiceDeps {
  db?: PrismaClient;
  audit?: AuditService;
  now?: () => Date;
}

function formatDateDisplay(iso: string): string {
  const anchor = new Date(`${iso}T12:00:00.000Z`);
  return new Intl.DateTimeFormat("en-NG", {
    timeZone: "Africa/Lagos",
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(anchor);
}

/**
 * Given append-only FuelEntry rows (ordered newest first or arbitrary),
 * computes the latest effective entry per entryDate.
 */
export function reduceEffectiveDailyFuel(
  rows: Array<{
    id: string;
    entryDate: Date;
    amountKobo: number;
    note: string | null;
    createdAt: Date;
  }>
): DailyEffectiveFuel[] {
  const byDate = new Map<
    string,
    {
      id: string;
      entryDate: string;
      amountKobo: number;
      note: string | null;
      createdAt: Date;
    }
  >();

  for (const row of rows) {
    const iso = formatDbDateIso(row.entryDate);
    const existing = byDate.get(iso);
    if (!existing || row.createdAt.getTime() > existing.createdAt.getTime()) {
      byDate.set(iso, {
        id: row.id,
        entryDate: iso,
        amountKobo: row.amountKobo,
        note: row.note,
        createdAt: row.createdAt,
      });
    }
  }

  return Array.from(byDate.values())
    .sort((a, b) => b.entryDate.localeCompare(a.entryDate))
    .map((item) => ({
      entryDate: item.entryDate,
      displayDate: formatDateDisplay(item.entryDate),
      amountKobo: item.amountKobo,
      formattedAmount: formatNairaFromKobo(item.amountKobo),
      latestEntryId: item.id,
      recordedAt: item.createdAt.toISOString(),
      note: item.note,
    }));
}

export class FuelService {
  private readonly db: PrismaClient;
  private readonly audit: AuditService;
  private readonly now: () => Date;

  constructor(deps: FuelServiceDeps = {}) {
    this.db = deps.db ?? defaultPrisma;
    this.audit = deps.audit ?? defaultAuditService;
    this.now = deps.now ?? (() => new Date());
  }

  /**
   * SUPER_ADMIN: Overview of company-wide fuel spend (today, last 7 days, this month)
   * using exact integer kobo and latest append-only entry per date.
   */
  async getOverview(admin: PublicUser): Promise<FuelOverviewDto> {
    assertRole(admin, UserRole.SUPER_ADMIN);
    const currentNow = this.now();
    const today = getLagosDateInfo(currentNow);

    // Compute week start (last 6 days + today = 7-day window) and month start in Africa/Lagos
    const monthStartIso = `${today.isoDate.slice(0, 8)}01`;
    const weekStartDate = new Date(today.dbDate.getTime() - 6 * 24 * 60 * 60 * 1000);
    const weekStartIso = formatDbDateIso(weekStartDate);
    const earliestIso = weekStartIso < monthStartIso ? weekStartIso : monthStartIso;

    const [rangeRows, totalEntries] = await Promise.all([
      this.db.fuelEntry.findMany({
        where: {
          entryDate: {
            gte: parseIsoDateToDbDate(earliestIso),
            lte: today.dbDate,
          },
        },
        orderBy: [{ entryDate: "desc" }, { createdAt: "desc" }],
        select: {
          id: true,
          entryDate: true,
          amountKobo: true,
          note: true,
          createdAt: true,
        },
      }),
      this.db.fuelEntry.count(),
    ]);

    const dailyEffective = reduceEffectiveDailyFuel(rangeRows);
    let todayKobo = 0;
    let weekKobo = 0;
    let monthKobo = 0;

    for (const day of dailyEffective) {
      if (day.entryDate === today.isoDate) {
        todayKobo = day.amountKobo;
      }
      if (day.entryDate >= weekStartIso && day.entryDate <= today.isoDate) {
        weekKobo += day.amountKobo;
      }
      if (day.entryDate >= monthStartIso && day.entryDate <= today.isoDate) {
        monthKobo += day.amountKobo;
      }
    }

    return {
      today: {
        isoDate: today.isoDate,
        dayOfWeek: today.dayOfWeek,
        displayDate: today.displayDate,
      },
      totals: {
        todayKobo,
        weekKobo,
        monthKobo,
        totalEntries,
      },
      recentDailyTotals: dailyEffective.slice(0, 14),
    };
  }

  /**
   * SUPER_ADMIN: Effective daily fuel records for an arbitrary date range (used by Stage 5 PDF reports).
   */
  async getEffectiveFuelForRange(
    admin: PublicUser,
    range: { dateFrom?: string; dateTo?: string } = {}
  ): Promise<{ days: DailyEffectiveFuel[]; totalKobo: number }> {
    assertRole(admin, UserRole.SUPER_ADMIN);

    const dateFilter: Prisma.DateTimeFilter = {};
    if (range.dateFrom) dateFilter.gte = parseIsoDateToDbDate(range.dateFrom);
    if (range.dateTo) dateFilter.lte = parseIsoDateToDbDate(range.dateTo);

    const rows = await this.db.fuelEntry.findMany({
      where: Object.keys(dateFilter).length > 0 ? { entryDate: dateFilter } : undefined,
      orderBy: [{ entryDate: "desc" }, { createdAt: "desc" }],
      select: {
        id: true,
        entryDate: true,
        amountKobo: true,
        note: true,
        createdAt: true,
      },
    });

    const days = reduceEffectiveDailyFuel(rows);
    const totalKobo = days.reduce((sum, d) => sum + d.amountKobo, 0);
    return { days, totalKobo };
  }

  /**
   * SUPER_ADMIN: Append a new company-wide fuel entry (stored in integer kobo).
   * Strictly append-only — never overwrites or deletes prior rows.
   * Uses Idempotency-Key so retries/double-taps never insert duplicates.
   */
  async recordEntry(
    admin: PublicUser,
    input: RecordFuelInput,
    idempotencyKey: string
  ): Promise<{
    statusCode: number;
    body: { entry: FuelEntryDto; replayed?: boolean };
  }> {
    assertRole(admin, UserRole.SUPER_ADMIN);

    const trimmedKey = idempotencyKey.trim();
    if (!trimmedKey || trimmedKey.length < 8 || trimmedKey.length > 128) {
      throw Errors.badRequest(
        "A valid Idempotency-Key header (8–128 characters) is required.",
        "IDEMPOTENCY_KEY_REQUIRED"
      );
    }

    const currentNow = this.now();
    const today = getLagosDateInfo(currentNow);
    const entryIso = input.entryDate ?? today.isoDate;
    const entryDbDate = parseIsoDateToDbDate(entryIso);

    if (!Number.isInteger(input.amountKobo) || input.amountKobo < 0) {
      throw Errors.validation("amountKobo must be a non-negative integer");
    }

    const scope = "POST:/api/v1/admin/fuel";
    const requestHash = hashRequestPayload({
      entryDate: entryIso,
      amountKobo: input.amountKobo,
      note: input.note ?? null,
    });

    const existingIdem = await this.db.idempotencyKey.findUnique({
      where: {
        key_scope_userId: {
          key: trimmedKey,
          scope,
          userId: admin.id,
        },
      },
    });

    if (existingIdem) {
      if (existingIdem.requestHash !== requestHash) {
        throw Errors.conflict(
          "This Idempotency-Key was already used with a different fuel entry.",
          "IDEMPOTENCY_KEY_CONFLICT"
        );
      }
      const cached = existingIdem.responseBody as unknown as {
        entry: FuelEntryDto;
      };
      return {
        statusCode: existingIdem.statusCode,
        body: { ...cached, replayed: true },
      };
    }

    const created = await this.db.$transaction(async (tx) => {
      const row = await tx.fuelEntry.create({
        data: {
          entryDate: entryDbDate,
          amountKobo: input.amountKobo,
          recordedById: admin.id,
          note: input.note ?? null,
          revertedFromId: null,
        },
        include: {
          recordedBy: {
            select: { id: true, name: true, email: true },
          },
        },
      });

      await this.audit.record(
        {
          actorId: admin.id,
          action: "FUEL_RECORDED",
          entityType: "FuelEntry",
          entityId: row.id,
          metadata: {
            entryDate: entryIso,
            amountKobo: row.amountKobo,
            note: row.note,
          },
        },
        tx
      );

      const dto: FuelEntryDto = {
        id: row.id,
        entryDate: entryIso,
        displayDate: formatDateDisplay(entryIso),
        amountKobo: row.amountKobo,
        formattedAmount: formatNairaFromKobo(row.amountKobo),
        note: row.note,
        revertedFromId: row.revertedFromId,
        recordedBy: row.recordedBy,
        createdAt: row.createdAt.toISOString(),
        isCurrentForDate: true,
      };

      await tx.idempotencyKey.create({
        data: {
          key: trimmedKey,
          scope,
          userId: admin.id,
          requestHash,
          statusCode: 201,
          responseBody: { entry: dto } as unknown as Prisma.InputJsonValue,
          expiresAt: new Date(currentNow.getTime() + IDEMPOTENCY_TTL_MS),
        },
      });

      return dto;
    });

    realtimeBus.publish("fuel.created", {
      entryId: created.id,
      entryDate: created.entryDate,
      amountKobo: created.amountKobo,
    });

    return {
      statusCode: 201,
      body: { entry: created },
    };
  }

  /**
   * SUPER_ADMIN: Cursor-paginated append-only fuel history (loaded only when user opens history).
   */
  async listHistory(
    admin: PublicUser,
    query: FuelHistoryQuery
  ): Promise<{
    items: FuelEntryDto[];
    nextCursor: string | null;
  }> {
    assertRole(admin, UserRole.SUPER_ADMIN);

    const dateFilter: Prisma.DateTimeFilter = {};
    if (query.entryDate) {
      dateFilter.equals = parseIsoDateToDbDate(query.entryDate);
    } else {
      if (query.dateFrom) dateFilter.gte = parseIsoDateToDbDate(query.dateFrom);
      if (query.dateTo) dateFilter.lte = parseIsoDateToDbDate(query.dateTo);
    }

    const where: Prisma.FuelEntryWhereInput =
      Object.keys(dateFilter).length > 0 ? { entryDate: dateFilter } : {};

    const rows = await this.db.fuelEntry.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: query.limit + 1,
      ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
      include: {
        recordedBy: {
          select: { id: true, name: true, email: true },
        },
      },
    });

    const hasMore = rows.length > query.limit;
    const sliced = hasMore ? rows.slice(0, query.limit) : rows;
    const nextCursor = hasMore ? sliced[sliced.length - 1]?.id ?? null : null;

    // Determine the latest entry ID for each date present in this page
    const uniqueDates = Array.from(
      new Set(sliced.map((r) => formatDbDateIso(r.entryDate)))
    );

    const latestByDate = new Map<string, string>();
    await Promise.all(
      uniqueDates.map(async (iso) => {
        const latest = await this.db.fuelEntry.findFirst({
          where: { entryDate: parseIsoDateToDbDate(iso) },
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          select: { id: true },
        });
        if (latest) latestByDate.set(iso, latest.id);
      })
    );

    return {
      items: sliced.map((row) => {
        const iso = formatDbDateIso(row.entryDate);
        return {
          id: row.id,
          entryDate: iso,
          displayDate: formatDateDisplay(iso),
          amountKobo: row.amountKobo,
          formattedAmount: formatNairaFromKobo(row.amountKobo),
          note: row.note,
          revertedFromId: row.revertedFromId,
          recordedBy: row.recordedBy,
          createdAt: row.createdAt.toISOString(),
          isCurrentForDate: latestByDate.get(iso) === row.id,
        };
      }),
      nextCursor,
    };
  }

  /**
   * SUPER_ADMIN: Revert to a previous FuelEntry by appending a NEW FuelEntry row
   * with the target's amountKobo and entryDate (history is strictly append-only).
   */
  async revertEntry(
    admin: PublicUser,
    targetEntryId: string,
    input: RevertFuelInput = {}
  ): Promise<FuelEntryDto> {
    assertRole(admin, UserRole.SUPER_ADMIN);

    const target = await this.db.fuelEntry.findUnique({
      where: { id: targetEntryId },
    });

    if (!target) {
      throw Errors.notFound("Fuel entry not found.");
    }

    const entryIso = formatDbDateIso(target.entryDate);
    const note = input.note?.trim()
      ? `Reverted to ${formatNairaFromKobo(target.amountKobo)}: ${input.note.trim()}`
      : `Reverted to ${formatNairaFromKobo(target.amountKobo)} (from ${target.createdAt.toISOString().slice(0, 16).replace("T", " ")} UTC)`;

    const created = await this.db.$transaction(async (tx) => {
      const row = await tx.fuelEntry.create({
        data: {
          entryDate: target.entryDate,
          amountKobo: target.amountKobo,
          recordedById: admin.id,
          note,
          revertedFromId: target.id,
        },
        include: {
          recordedBy: {
            select: { id: true, name: true, email: true },
          },
        },
      });

      await this.audit.record(
        {
          actorId: admin.id,
          action: "FUEL_REVERTED",
          entityType: "FuelEntry",
          entityId: row.id,
          metadata: {
            entryDate: entryIso,
            amountKobo: row.amountKobo,
            revertedFromId: target.id,
            note,
          },
        },
        tx
      );

      return row;
    });

    const dto: FuelEntryDto = {
      id: created.id,
      entryDate: entryIso,
      displayDate: formatDateDisplay(entryIso),
      amountKobo: created.amountKobo,
      formattedAmount: formatNairaFromKobo(created.amountKobo),
      note: created.note,
      revertedFromId: created.revertedFromId,
      recordedBy: created.recordedBy,
      createdAt: created.createdAt.toISOString(),
      isCurrentForDate: true,
    };

    realtimeBus.publish("fuel.reverted", {
      entryId: dto.id,
      entryDate: dto.entryDate,
      amountKobo: dto.amountKobo,
      revertedFromId: target.id,
    });

    return dto;
  }
}

export const fuelService = new FuelService();
