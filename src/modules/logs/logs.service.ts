import { Prisma, PrismaClient, UserRole } from "@prisma/client";
import { prisma as defaultPrisma } from "@/lib/prisma";
import { Errors } from "@/lib/errors";
import { hashRequestPayload } from "@/lib/crypto";
import { formatDbDateIso, getLagosDateInfo, type LagosDateInfo } from "@/lib/time";
import { auditService as defaultAuditService, type AuditService } from "@/modules/audit";
import {
  assertRealtorEditWindow,
  assertRealtorOwnership,
  assertRole,
} from "@/modules/auth/rbac";
import type { PublicUser } from "@/modules/auth/auth.service";
import { realtimeBus } from "@/modules/realtime";
import type {
  CreateDailyLogInput,
  ListMyLogsQuery,
  UpdateDailyLogInput,
} from "./logs.schemas";

const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;
const IDEMPOTENCY_TTL_MS = 24 * 60 * 60 * 1000;

export interface LogContactDto {
  id: string;
  name: string;
  phone: string;
}

export interface LogLocationDto {
  id: string;
  name: string;
}

export interface DailyLogSnapshot {
  logDate: string;
  inspection: boolean;
  inspectionProperty: string | null;
  contacts: Array<{ name: string; phone: string }>;
  locations: string[];
}

export interface LogVersionSnapshotRecord {
  before: DailyLogSnapshot | null;
  after: DailyLogSnapshot;
}

export interface RealtorDailyLogDto {
  id: string;
  realtorId: string;
  logDate: string;
  dayOfWeek: string;
  displayDate: string;
  inspection: boolean;
  inspectionProperty: string | null;
  contacts: LogContactDto[];
  locations: LogLocationDto[];
  createdAt: string;
  updatedAt: string;
  canEdit: boolean;
  editExpiresAt: string;
}

type FullLogRow = {
  id: string;
  realtorId: string;
  logDate: Date;
  inspection: boolean;
  inspectionProperty: string | null;
  createdAt: Date;
  updatedAt: Date;
  contacts: Array<{ id: string; name: string; phone: string }>;
  locations: Array<{ id: string; name: string }>;
};

export interface LogsServiceDeps {
  db?: PrismaClient;
  audit?: AuditService;
  now?: () => Date;
}

function normalizeLocations(locations: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const loc of locations) {
    const trimmed = loc.trim();
    const key = trimmed.toLowerCase();
    if (trimmed && !seen.has(key)) {
      seen.add(key);
      out.push(trimmed);
    }
  }
  return out;
}

function buildSnapshot(row: FullLogRow): DailyLogSnapshot {
  return {
    logDate: formatDbDateIso(row.logDate),
    inspection: row.inspection,
    inspectionProperty: row.inspectionProperty,
    contacts: row.contacts.map((c) => ({ name: c.name, phone: c.phone })),
    locations: row.locations.map((l) => l.name),
  };
}

function formatLogDateLabels(dbDate: Date): {
  logDate: string;
  dayOfWeek: string;
  displayDate: string;
} {
  const iso = formatDbDateIso(dbDate);
  // Use UTC noon so formatting in Africa/Lagos always preserves the exact calendar date
  const anchor = new Date(`${iso}T12:00:00.000Z`);
  const dayOfWeek = new Intl.DateTimeFormat("en-NG", {
    timeZone: "Africa/Lagos",
    weekday: "long",
  }).format(anchor);
  const displayDate = new Intl.DateTimeFormat("en-NG", {
    timeZone: "Africa/Lagos",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(anchor);

  return { logDate: iso, dayOfWeek, displayDate };
}

function toRealtorLogDto(
  row: FullLogRow,
  viewerRole: UserRole,
  now: Date
): RealtorDailyLogDto {
  const labels = formatLogDateLabels(row.logDate);
  const editExpiresMs = row.createdAt.getTime() + TWENTY_FOUR_HOURS_MS;
  const canEdit =
    viewerRole === UserRole.SUPER_ADMIN || now.getTime() <= editExpiresMs;

  return {
    id: row.id,
    realtorId: row.realtorId,
    logDate: labels.logDate,
    dayOfWeek: labels.dayOfWeek,
    displayDate: labels.displayDate,
    inspection: row.inspection,
    inspectionProperty: row.inspectionProperty,
    contacts: row.contacts.map((c) => ({
      id: c.id,
      name: c.name,
      phone: c.phone,
    })),
    locations: row.locations.map((l) => ({
      id: l.id,
      name: l.name,
    })),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    canEdit,
    editExpiresAt: new Date(editExpiresMs).toISOString(),
  };
}

export class LogsService {
  private readonly db: PrismaClient;
  private readonly audit: AuditService;
  private readonly now: () => Date;

  constructor(deps: LogsServiceDeps = {}) {
    this.db = deps.db ?? defaultPrisma;
    this.audit = deps.audit ?? defaultAuditService;
    this.now = deps.now ?? (() => new Date());
  }

  /**
   * Returns current Africa/Lagos date metadata and the realtor's log for today (if submitted).
   */
  async getTodayLogForRealtor(user: PublicUser): Promise<{
    today: LagosDateInfo;
    log: RealtorDailyLogDto | null;
  }> {
    assertRole(user, UserRole.REALTOR);
    const currentNow = this.now();
    const today = getLagosDateInfo(currentNow);

    const existing = await this.db.dailyLog.findUnique({
      where: {
        realtorId_logDate: {
          realtorId: user.id,
          logDate: today.dbDate,
        },
      },
      include: {
        contacts: true,
        locations: true,
      },
    });

    return {
      today,
      log: existing ? toRealtorLogDto(existing, user.role, currentNow) : null,
    };
  }

  /**
   * Create today's daily log for the authenticated REALTOR.
   * - Date is ALWAYS computed server-side in Africa/Lagos.
   * - Enforces one log per realtor per day via unique (realtorId, logDate).
   * - Enforces Idempotency-Key so double-taps & retries return the original response without duplicates.
   * - Creates immutable LogVersion v1 + AuditEvent + realtime broadcast.
   */
  async createTodayLog(
    user: PublicUser,
    input: CreateDailyLogInput,
    idempotencyKey: string
  ): Promise<{
    statusCode: number;
    body: { log: RealtorDailyLogDto; replayed?: boolean };
  }> {
    assertRole(user, UserRole.REALTOR);

    const trimmedKey = idempotencyKey.trim();
    if (!trimmedKey || trimmedKey.length < 8 || trimmedKey.length > 128) {
      throw Errors.badRequest(
        "A valid Idempotency-Key header (8–128 characters) is required.",
        "IDEMPOTENCY_KEY_REQUIRED"
      );
    }

    const currentNow = this.now();
    const today = getLagosDateInfo(currentNow);
    const normalizedLocations = normalizeLocations(input.locations);
    if (normalizedLocations.length === 0) {
      throw Errors.validation("locations: Add at least one marketing location");
    }

    const normalizedContacts = (input.contacts ?? []).map((c) => ({
      name: c.name.trim(),
      phone: c.phone.trim(),
    }));
    const inspectionProperty = input.inspection
      ? (input.inspectionProperty?.trim() ?? null)
      : null;

    if (input.inspection && !inspectionProperty) {
      throw Errors.validation(
        "inspectionProperty: Specify the property inspected when inspection is Yes"
      );
    }

    const scope = "POST:/api/v1/logs";
    const requestHash = hashRequestPayload({
      logDate: today.isoDate,
      inspection: input.inspection,
      inspectionProperty,
      contacts: normalizedContacts,
      locations: normalizedLocations,
    });

    // 1. Check existing idempotency record before creating
    const existingIdem = await this.db.idempotencyKey.findUnique({
      where: {
        key_scope_userId: {
          key: trimmedKey,
          scope,
          userId: user.id,
        },
      },
    });

    if (existingIdem) {
      if (existingIdem.requestHash !== requestHash) {
        throw Errors.conflict(
          "This Idempotency-Key was already used with a different log payload.",
          "IDEMPOTENCY_KEY_CONFLICT"
        );
      }
      const cached = existingIdem.responseBody as unknown as {
        log: RealtorDailyLogDto;
      };
      return {
        statusCode: existingIdem.statusCode,
        body: { ...cached, replayed: true },
      };
    }

    // 2. Check one-log-per-day constraint cleanly
    const existingLog = await this.db.dailyLog.findUnique({
      where: {
        realtorId_logDate: {
          realtorId: user.id,
          logDate: today.dbDate,
        },
      },
      select: { id: true },
    });

    if (existingLog) {
      throw Errors.conflict(
        `You have already submitted your daily log for ${today.displayDate}. You can edit it within 24 hours.`,
        "DAILY_LOG_ALREADY_EXISTS"
      );
    }

    try {
      const created = await this.db.$transaction(async (tx) => {
        const log = await tx.dailyLog.create({
          data: {
            realtorId: user.id,
            logDate: today.dbDate,
            inspection: input.inspection,
            inspectionProperty,
            contacts:
              normalizedContacts.length > 0
                ? { create: normalizedContacts }
                : undefined,
            locations: {
              create: normalizedLocations.map((name) => ({ name })),
            },
          },
          include: {
            contacts: true,
            locations: true,
          },
        });

        const snapshotRecord: LogVersionSnapshotRecord = {
          before: null,
          after: buildSnapshot(log),
        };

        await tx.logVersion.create({
          data: {
            logId: log.id,
            version: 1,
            snapshot: snapshotRecord as unknown as Prisma.InputJsonValue,
            changedById: user.id,
            reason: "Initial submission",
          },
        });

        await this.audit.record(
          {
            actorId: user.id,
            action: "LOG_CREATED",
            entityType: "DailyLog",
            entityId: log.id,
            metadata: {
              logDate: today.isoDate,
              contactsCount: log.contacts.length,
              locationsCount: log.locations.length,
              inspection: log.inspection,
            },
          },
          tx
        );

        const dto = toRealtorLogDto(log, user.role, currentNow);

        await tx.idempotencyKey.create({
          data: {
            key: trimmedKey,
            scope,
            userId: user.id,
            requestHash,
            statusCode: 201,
            responseBody: { log: dto } as unknown as Prisma.InputJsonValue,
            expiresAt: new Date(currentNow.getTime() + IDEMPOTENCY_TTL_MS),
          },
        });

        return dto;
      });

      realtimeBus.publish("log.created", {
        logId: created.id,
        realtorId: user.id,
        logDate: created.logDate,
      });

      return {
        statusCode: 201,
        body: { log: created },
      };
    } catch (err) {
      // Handle race-condition unique constraint violation on (realtorId, logDate) or idempotency key
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === "P2002"
      ) {
        const racedIdem = await this.db.idempotencyKey.findUnique({
          where: {
            key_scope_userId: {
              key: trimmedKey,
              scope,
              userId: user.id,
            },
          },
        });
        if (racedIdem && racedIdem.requestHash === requestHash) {
          const cached = racedIdem.responseBody as unknown as {
            log: RealtorDailyLogDto;
          };
          return {
            statusCode: racedIdem.statusCode,
            body: { ...cached, replayed: true },
          };
        }
        throw Errors.conflict(
          `You have already submitted your daily log for ${today.displayDate}.`,
          "DAILY_LOG_ALREADY_EXISTS"
        );
      }
      throw err;
    }
  }

  /**
   * Cursor-paginated history of ONLY the authenticated realtor's own logs.
   */
  async listOwnLogs(
    user: PublicUser,
    query: ListMyLogsQuery
  ): Promise<{
    items: RealtorDailyLogDto[];
    nextCursor: string | null;
  }> {
    assertRole(user, UserRole.REALTOR);
    const currentNow = this.now();

    const rows = await this.db.dailyLog.findMany({
      where: { realtorId: user.id },
      orderBy: [{ logDate: "desc" }, { id: "desc" }],
      take: query.limit + 1,
      ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
      include: {
        contacts: true,
        locations: true,
      },
    });

    const hasMore = rows.length > query.limit;
    const sliced = hasMore ? rows.slice(0, query.limit) : rows;
    const nextCursor = hasMore ? sliced[sliced.length - 1]?.id ?? null : null;

    return {
      items: sliced.map((r) => toRealtorLogDto(r, user.role, currentNow)),
      nextCursor,
    };
  }

  /**
   * View a single daily log.
   * Enforces ownership: a REALTOR can ONLY read their own log; SUPER_ADMIN can read any.
   */
  async getLogById(
    user: PublicUser,
    logId: string
  ): Promise<RealtorDailyLogDto> {
    const currentNow = this.now();
    const log = await this.db.dailyLog.findUnique({
      where: { id: logId },
      include: {
        contacts: true,
        locations: true,
      },
    });

    if (!log) {
      throw Errors.notFound("Daily log not found.");
    }

    assertRealtorOwnership(user, log.realtorId);
    return toRealtorLogDto(log, user.role, currentNow);
  }

  /**
   * Edit an existing daily log.
   * - REALTOR: must own the log AND be within 24 hours of submission.
   * - SUPER_ADMIN: can edit any log at any time.
   * - logDate is NEVER modified.
   * - Every edit appends an immutable LogVersion (version + 1) with before & after snapshots.
   */
  async updateLog(
    user: PublicUser,
    logId: string,
    input: UpdateDailyLogInput
  ): Promise<RealtorDailyLogDto> {
    const currentNow = this.now();
    const existing = await this.db.dailyLog.findUnique({
      where: { id: logId },
      include: {
        contacts: true,
        locations: true,
      },
    });

    if (!existing) {
      throw Errors.notFound("Daily log not found.");
    }

    assertRealtorOwnership(user, existing.realtorId);
    assertRealtorEditWindow(user, existing.createdAt, currentNow);

    const normalizedLocations = normalizeLocations(input.locations);
    if (normalizedLocations.length === 0) {
      throw Errors.validation("locations: Add at least one marketing location");
    }

    const normalizedContacts = (input.contacts ?? []).map((c) => ({
      name: c.name.trim(),
      phone: c.phone.trim(),
    }));
    const inspectionProperty = input.inspection
      ? (input.inspectionProperty?.trim() ?? null)
      : null;

    if (input.inspection && !inspectionProperty) {
      throw Errors.validation(
        "inspectionProperty: Specify the property inspected when inspection is Yes"
      );
    }

    const beforeSnapshot = buildSnapshot(existing);

    const updated = await this.db.$transaction(async (tx) => {
      await tx.logContact.deleteMany({ where: { logId: existing.id } });
      await tx.logLocation.deleteMany({ where: { logId: existing.id } });

      const saved = await tx.dailyLog.update({
        where: { id: existing.id },
        data: {
          inspection: input.inspection,
          inspectionProperty,
          contacts:
            normalizedContacts.length > 0
              ? { create: normalizedContacts }
              : undefined,
          locations: {
            create: normalizedLocations.map((name) => ({ name })),
          },
        },
        include: {
          contacts: true,
          locations: true,
        },
      });

      const latestVersion = await tx.logVersion.findFirst({
        where: { logId: existing.id },
        orderBy: { version: "desc" },
        select: { version: true },
      });
      const nextVersion = (latestVersion?.version ?? 0) + 1;

      const snapshotRecord: LogVersionSnapshotRecord = {
        before: beforeSnapshot,
        after: buildSnapshot(saved),
      };

      await tx.logVersion.create({
        data: {
          logId: existing.id,
          version: nextVersion,
          snapshot: snapshotRecord as unknown as Prisma.InputJsonValue,
          changedById: user.id,
          reason:
            input.reason?.trim() ||
            (user.role === UserRole.SUPER_ADMIN
              ? "Super Admin edit"
              : "Realtor edit within 24h"),
        },
      });

      await this.audit.record(
        {
          actorId: user.id,
          action: "LOG_UPDATED",
          entityType: "DailyLog",
          entityId: existing.id,
          metadata: {
            version: nextVersion,
            logDate: formatDbDateIso(existing.logDate),
            editedByRole: user.role,
          },
        },
        tx
      );

      return saved;
    });

    const dto = toRealtorLogDto(updated, user.role, currentNow);

    realtimeBus.publish("log.updated", {
      logId: dto.id,
      realtorId: dto.realtorId,
      logDate: dto.logDate,
    });

    return dto;
  }
}

export const logsService = new LogsService();
