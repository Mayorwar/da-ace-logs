import { Prisma, PrismaClient, UserRole, UserStatus } from "@prisma/client";
import { prisma as defaultPrisma } from "@/lib/prisma";
import { Errors } from "@/lib/errors";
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
  AdminListLogsQuery,
  RevertLogVersionInput,
} from "./logs.schemas";
import type {
  DailyLogSnapshot,
  LogContactDto,
  LogLocationDto,
  LogVersionSnapshotRecord,
} from "./logs.service";

export interface AdminLogDto {
  id: string;
  realtorId: string;
  realtor: {
    id: string;
    name: string;
    email: string;
    phone: string;
    status: UserStatus;
  };
  logDate: string;
  dayOfWeek: string;
  displayDate: string;
  inspection: boolean;
  inspectionProperty: string | null;
  contacts: LogContactDto[];
  locations: LogLocationDto[];
  versionCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface LogVersionDto {
  id: string;
  logId: string;
  version: number;
  snapshot: LogVersionSnapshotRecord;
  changedBy: {
    id: string;
    name: string;
    email: string;
    role: UserRole;
  };
  changedAt: string;
  reason: string | null;
}

export interface AdminDashboardDto {
  today: {
    isoDate: string;
    dayOfWeek: string;
    displayDate: string;
  };
  stats: {
    logsToday: number;
    activeRealtors: number;
    missingTodayCount: number;
    fuelTodayKobo: number;
    pendingSignups: number;
  };
  missingRealtors: Array<{
    id: string;
    name: string;
    email: string;
    phone: string;
  }>;
  recentLogsToday: AdminLogDto[];
}

export interface AdminLogsServiceDeps {
  db?: PrismaClient;
  audit?: AuditService;
  now?: () => Date;
}

function formatDateLabels(dbDate: Date): {
  logDate: string;
  dayOfWeek: string;
  displayDate: string;
} {
  const iso = formatDbDateIso(dbDate);
  const anchor = new Date(`${iso}T12:00:00.000Z`);
  return {
    logDate: iso,
    dayOfWeek: new Intl.DateTimeFormat("en-NG", {
      timeZone: "Africa/Lagos",
      weekday: "long",
    }).format(anchor),
    displayDate: new Intl.DateTimeFormat("en-NG", {
      timeZone: "Africa/Lagos",
      day: "numeric",
      month: "long",
      year: "numeric",
    }).format(anchor),
  };
}

type AdminLogRow = {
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
  _count?: { versions: number };
};

function toAdminLogDto(row: AdminLogRow): AdminLogDto {
  const labels = formatDateLabels(row.logDate);
  return {
    id: row.id,
    realtorId: row.realtorId,
    realtor: row.realtor,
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
    versionCount: row._count?.versions ?? 1,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function buildSnapshotFromRow(row: {
  logDate: Date;
  inspection: boolean;
  inspectionProperty: string | null;
  contacts: Array<{ name: string; phone: string }>;
  locations: Array<{ name: string }>;
}): DailyLogSnapshot {
  return {
    logDate: formatDbDateIso(row.logDate),
    inspection: row.inspection,
    inspectionProperty: row.inspectionProperty,
    contacts: row.contacts.map((c) => ({ name: c.name, phone: c.phone })),
    locations: row.locations.map((l) => l.name),
  };
}

export class AdminLogsService {
  private readonly db: PrismaClient;
  private readonly audit: AuditService;
  private readonly now: () => Date;

  constructor(deps: AdminLogsServiceDeps = {}) {
    this.db = deps.db ?? defaultPrisma;
    this.audit = deps.audit ?? defaultAuditService;
    this.now = deps.now ?? (() => new Date());
  }

  /**
   * SUPER_ADMIN: Dashboard overview (Africa/Lagos today).
   * - Logs today
   * - Active realtors who haven't submitted today
   * - Fuel spent today (latest append-only entry for today, in kobo)
   * - Pending sign-ups
   */
  async getDashboard(admin: PublicUser): Promise<AdminDashboardDto> {
    assertRole(admin, UserRole.SUPER_ADMIN);
    const today = getLagosDateInfo(this.now());

    const [activeRealtors, logsTodayRows, pendingSignups, latestFuelToday] =
      await Promise.all([
        this.db.user.findMany({
          where: { role: UserRole.REALTOR, status: UserStatus.ACTIVE },
          orderBy: { name: "asc" },
          select: { id: true, name: true, email: true, phone: true },
        }),
        this.db.dailyLog.findMany({
          where: { logDate: today.dbDate },
          orderBy: { createdAt: "desc" },
          include: {
            realtor: {
              select: {
                id: true,
                name: true,
                email: true,
                phone: true,
                status: true,
              },
            },
            contacts: true,
            locations: true,
            _count: { select: { versions: true } },
          },
        }),
        this.db.user.count({
          where: { role: UserRole.REALTOR, status: UserStatus.PENDING },
        }),
        this.db.fuelEntry.findFirst({
          where: { entryDate: today.dbDate },
          orderBy: { createdAt: "desc" },
          select: { amountKobo: true },
        }),
      ]);

    const submittedRealtorIds = new Set(logsTodayRows.map((l) => l.realtorId));
    const missingRealtors = activeRealtors.filter(
      (r) => !submittedRealtorIds.has(r.id)
    );

    return {
      today: {
        isoDate: today.isoDate,
        dayOfWeek: today.dayOfWeek,
        displayDate: today.displayDate,
      },
      stats: {
        logsToday: logsTodayRows.length,
        activeRealtors: activeRealtors.length,
        missingTodayCount: missingRealtors.length,
        fuelTodayKobo: latestFuelToday?.amountKobo ?? 0,
        pendingSignups,
      },
      missingRealtors,
      recentLogsToday: logsTodayRows.slice(0, 10).map(toAdminLogDto),
    };
  }

  /**
   * SUPER_ADMIN: Query all logs with filters, full-text-like search, and cursor pagination.
   */
  async listAllLogs(
    admin: PublicUser,
    query: AdminListLogsQuery
  ): Promise<{
    items: AdminLogDto[];
    nextCursor: string | null;
  }> {
    assertRole(admin, UserRole.SUPER_ADMIN);

    const logDateFilter: Prisma.DateTimeFilter = {};
    if (query.dateFrom) {
      logDateFilter.gte = parseIsoDateToDbDate(query.dateFrom);
    }
    if (query.dateTo) {
      logDateFilter.lte = parseIsoDateToDbDate(query.dateTo);
    }

    const where: Prisma.DailyLogWhereInput = {
      ...(query.realtorId ? { realtorId: query.realtorId } : {}),
      ...(Object.keys(logDateFilter).length > 0 ? { logDate: logDateFilter } : {}),
      ...(query.inspection ? { inspection: query.inspection === "yes" } : {}),
      ...(query.location
        ? {
            locations: {
              some: {
                name: { contains: query.location, mode: "insensitive" },
              },
            },
          }
        : {}),
      ...(query.search
        ? {
            OR: [
              {
                realtor: {
                  name: { contains: query.search, mode: "insensitive" },
                },
              },
              {
                realtor: {
                  email: { contains: query.search, mode: "insensitive" },
                },
              },
              {
                inspectionProperty: {
                  contains: query.search,
                  mode: "insensitive",
                },
              },
              {
                locations: {
                  some: {
                    name: { contains: query.search, mode: "insensitive" },
                  },
                },
              },
              {
                contacts: {
                  some: {
                    OR: [
                      { name: { contains: query.search, mode: "insensitive" } },
                      { phone: { contains: query.search, mode: "insensitive" } },
                    ],
                  },
                },
              },
            ],
          }
        : {}),
    };

    const rows = await this.db.dailyLog.findMany({
      where,
      orderBy: [{ logDate: "desc" }, { createdAt: "desc" }, { id: "desc" }],
      take: query.limit + 1,
      ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
      include: {
        realtor: {
          select: {
            id: true,
            name: true,
            email: true,
            phone: true,
            status: true,
          },
        },
        contacts: true,
        locations: true,
        _count: { select: { versions: true } },
      },
    });

    const hasMore = rows.length > query.limit;
    const sliced = hasMore ? rows.slice(0, query.limit) : rows;
    const nextCursor = hasMore ? sliced[sliced.length - 1]?.id ?? null : null;

    return {
      items: sliced.map(toAdminLogDto),
      nextCursor,
    };
  }

  /**
   * SUPER_ADMIN: Fetch full immutable version history for a log (newest first).
   */
  async getLogVersions(
    admin: PublicUser,
    logId: string
  ): Promise<LogVersionDto[]> {
    assertRole(admin, UserRole.SUPER_ADMIN);

    const logExists = await this.db.dailyLog.findUnique({
      where: { id: logId },
      select: { id: true },
    });
    if (!logExists) {
      throw Errors.notFound("Daily log not found.");
    }

    const versions = await this.db.logVersion.findMany({
      where: { logId },
      orderBy: { version: "desc" },
      include: {
        changedBy: {
          select: {
            id: true,
            name: true,
            email: true,
            role: true,
          },
        },
      },
    });

    return versions.map((v) => ({
      id: v.id,
      logId: v.logId,
      version: v.version,
      snapshot: v.snapshot as unknown as LogVersionSnapshotRecord,
      changedBy: v.changedBy,
      changedAt: v.changedAt.toISOString(),
      reason: v.reason,
    }));
  }

  /**
   * SUPER_ADMIN: Revert a log to any previous immutable version.
   * NEVER deletes version history — creates a NEW LogVersion (latest + 1) whose `after`
   * matches the target version's `after` snapshot.
   */
  async revertLogToVersion(
    admin: PublicUser,
    logId: string,
    input: RevertLogVersionInput
  ): Promise<{ log: AdminLogDto; newVersion: number; revertedToVersion: number }> {
    assertRole(admin, UserRole.SUPER_ADMIN);

    const existing = await this.db.dailyLog.findUnique({
      where: { id: logId },
      include: {
        realtor: {
          select: {
            id: true,
            name: true,
            email: true,
            phone: true,
            status: true,
          },
        },
        contacts: true,
        locations: true,
      },
    });

    if (!existing) {
      throw Errors.notFound("Daily log not found.");
    }

    const targetRow = await this.db.logVersion.findUnique({
      where: {
        logId_version: {
          logId,
          version: input.targetVersion,
        },
      },
    });

    if (!targetRow) {
      throw Errors.notFound(
        `Version ${input.targetVersion} was not found for this log.`
      );
    }

    const targetRecord = targetRow.snapshot as unknown as LogVersionSnapshotRecord;
    const targetState = targetRecord?.after;
    if (!targetState) {
      throw Errors.badRequest("Target version snapshot is malformed.");
    }

    const beforeSnapshot = buildSnapshotFromRow(existing);

    const result = await this.db.$transaction(async (tx) => {
      await tx.logContact.deleteMany({ where: { logId: existing.id } });
      await tx.logLocation.deleteMany({ where: { logId: existing.id } });

      const restored = await tx.dailyLog.update({
        where: { id: existing.id },
        data: {
          inspection: targetState.inspection,
          inspectionProperty: targetState.inspection
            ? targetState.inspectionProperty
            : null,
          contacts:
            targetState.contacts.length > 0
              ? {
                  create: targetState.contacts.map((c) => ({
                    name: c.name,
                    phone: c.phone,
                  })),
                }
              : undefined,
          locations: {
            create: targetState.locations.map((name) => ({ name })),
          },
        },
        include: {
          realtor: {
            select: {
              id: true,
              name: true,
              email: true,
              phone: true,
              status: true,
            },
          },
          contacts: true,
          locations: true,
          _count: { select: { versions: true } },
        },
      });

      const latest = await tx.logVersion.findFirst({
        where: { logId: existing.id },
        orderBy: { version: "desc" },
        select: { version: true },
      });
      const nextVersion = (latest?.version ?? 0) + 1;

      const snapshotRecord: LogVersionSnapshotRecord = {
        before: beforeSnapshot,
        after: buildSnapshotFromRow(restored),
      };

      const reason = input.reason?.trim()
        ? `Reverted to v${input.targetVersion}: ${input.reason.trim()}`
        : `Reverted to v${input.targetVersion}`;

      await tx.logVersion.create({
        data: {
          logId: existing.id,
          version: nextVersion,
          snapshot: snapshotRecord as unknown as Prisma.InputJsonValue,
          changedById: admin.id,
          reason,
        },
      });

      await this.audit.record(
        {
          actorId: admin.id,
          action: "LOG_REVERTED",
          entityType: "DailyLog",
          entityId: existing.id,
          metadata: {
            targetVersion: input.targetVersion,
            newVersion: nextVersion,
            reason,
          },
        },
        tx
      );

      return {
        restored: {
          ...restored,
          _count: { versions: nextVersion },
        },
        nextVersion,
      };
    });

    const dto = toAdminLogDto(result.restored);

    realtimeBus.publish("log.reverted", {
      logId: dto.id,
      realtorId: dto.realtorId,
      newVersion: result.nextVersion,
      revertedToVersion: input.targetVersion,
    });

    return {
      log: dto,
      newVersion: result.nextVersion,
      revertedToVersion: input.targetVersion,
    };
  }
}

export const adminLogsService = new AdminLogsService();
