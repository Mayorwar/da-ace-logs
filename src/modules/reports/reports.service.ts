import { Prisma, PrismaClient, UserRole } from "@prisma/client";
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
import { reduceEffectiveDailyFuel } from "@/modules/fuel/fuel.service";
import {
  renderDaAceCribsReportPdf,
  type PdfReportData,
} from "./pdf-renderer";
import type { ReportRangePreset, ReportRequestInput } from "./reports.schemas";

const ASYNC_LOG_THRESHOLD = 200;
const JOB_TTL_MS = 60 * 60 * 1000; // 1 hour

export interface ResolvedDateRange {
  preset: ReportRangePreset;
  dateFrom?: string;
  dateTo?: string;
  label: string;
}

export interface ReportPreviewDto {
  scopeLabel: string;
  rangeLabel: string;
  dateFrom: string | null;
  dateTo: string | null;
  summary: {
    logsCount: number;
    contactsCount: number;
    inspectionsCount: number;
    fuelTotalKobo: number;
    fuelDaysCount: number;
  };
  recommendedAsync: boolean;
}

export interface ReportJobStatusDto {
  jobId: string;
  status: "queued" | "processing" | "completed" | "failed";
  filename: string;
  createdAt: string;
  completedAt: string | null;
  error: string | null;
}

export interface ReportsServiceDeps {
  db?: PrismaClient;
  audit?: AuditService;
  now?: () => Date;
}

function formatDateHeading(iso: string): { dayOfWeek: string; displayDate: string } {
  const anchor = new Date(`${iso}T12:00:00.000Z`);
  return {
    dayOfWeek: new Intl.DateTimeFormat("en-NG", {
      timeZone: "Africa/Lagos",
      weekday: "long",
    }).format(anchor),
    displayDate: new Intl.DateTimeFormat("en-NG", {
      timeZone: "Africa/Lagos",
      day: "numeric",
      month: "short",
      year: "numeric",
    }).format(anchor),
  };
}

export function resolveReportDateRange(
  input: ReportRequestInput,
  now: Date = new Date()
): ResolvedDateRange {
  const today = getLagosDateInfo(now);

  if (input.range === "everything") {
    return {
      preset: "everything",
      label: "All Time (Everything)",
    };
  }

  if (input.range === "week") {
    const start = new Date(today.dbDate.getTime() - 6 * 24 * 60 * 60 * 1000);
    const fromIso = formatDbDateIso(start);
    return {
      preset: "week",
      dateFrom: fromIso,
      dateTo: today.isoDate,
      label: `Last 7 Days (${fromIso} to ${today.isoDate})`,
    };
  }

  if (input.range === "month") {
    const fromIso = `${today.isoDate.slice(0, 8)}01`;
    return {
      preset: "month",
      dateFrom: fromIso,
      dateTo: today.isoDate,
      label: `This Month (${fromIso} to ${today.isoDate})`,
    };
  }

  return {
    preset: "custom",
    dateFrom: input.dateFrom,
    dateTo: input.dateTo,
    label: `${input.dateFrom} to ${input.dateTo}`,
  };
}

function makeReportFilename(scopeSlug: string, range: ResolvedDateRange): string {
  const safeScope = scopeSlug
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40) || "all-realtors";
  const period =
    range.dateFrom && range.dateTo
      ? `${range.dateFrom}_to_${range.dateTo}`
      : "all-time";
  return `da-ace-cribs-report-${safeScope}-${period}.pdf`;
}

export class ReportsService {
  private readonly db: PrismaClient;
  private readonly audit: AuditService;
  private readonly now: () => Date;

  constructor(deps: ReportsServiceDeps = {}) {
    this.db = deps.db ?? defaultPrisma;
    this.audit = deps.audit ?? defaultAuditService;
    this.now = deps.now ?? (() => new Date());
  }

  private async assembleReportData(
    admin: PublicUser,
    input: ReportRequestInput
  ): Promise<{ data: PdfReportData; filename: string; resolved: ResolvedDateRange }> {
    assertRole(admin, UserRole.SUPER_ADMIN);

    const currentNow = this.now();
    const resolved = resolveReportDateRange(input, currentNow);

    let scopeLabel = "All Realtors";
    let scopeSlug = "all-realtors";

    if (input.realtorId) {
      const realtor = await this.db.user.findUnique({
        where: { id: input.realtorId },
        select: { id: true, name: true, role: true },
      });
      if (!realtor || realtor.role !== UserRole.REALTOR) {
        throw Errors.notFound("Selected realtor was not found.");
      }
      scopeLabel = realtor.name;
      scopeSlug = realtor.name;
    }

    const dateFilter: Prisma.DateTimeFilter = {};
    if (resolved.dateFrom) dateFilter.gte = parseIsoDateToDbDate(resolved.dateFrom);
    if (resolved.dateTo) dateFilter.lte = parseIsoDateToDbDate(resolved.dateTo);
    const hasDateFilter = Object.keys(dateFilter).length > 0;

    const [logRows, fuelRows] = await Promise.all([
      this.db.dailyLog.findMany({
        where: {
          ...(input.realtorId ? { realtorId: input.realtorId } : {}),
          ...(hasDateFilter ? { logDate: dateFilter } : {}),
        },
        orderBy: [{ logDate: "desc" }, { createdAt: "desc" }],
        include: {
          realtor: {
            select: { name: true, email: true, phone: true },
          },
          contacts: true,
          locations: true,
        },
      }),
      this.db.fuelEntry.findMany({
        where: hasDateFilter ? { entryDate: dateFilter } : undefined,
        orderBy: [{ entryDate: "desc" }, { createdAt: "desc" }],
        select: {
          id: true,
          entryDate: true,
          amountKobo: true,
          note: true,
          createdAt: true,
        },
      }),
    ]);

    const effectiveFuelDays = reduceEffectiveDailyFuel(fuelRows);
    const fuelTotalKobo = effectiveFuelDays.reduce(
      (sum, d) => sum + d.amountKobo,
      0
    );

    const contactsCount = logRows.reduce((sum, l) => sum + l.contacts.length, 0);
    const inspectionsCount = logRows.filter((l) => l.inspection).length;

    const generatedAtLagos =
      new Intl.DateTimeFormat("en-NG", {
        timeZone: "Africa/Lagos",
        dateStyle: "medium",
        timeStyle: "short",
      }).format(currentNow) + " WAT";

    const data: PdfReportData = {
      scopeLabel,
      rangeLabel: resolved.label,
      generatedAtLagos,
      summary: {
        logsCount: logRows.length,
        contactsCount,
        inspectionsCount,
        fuelTotalKobo,
      },
      logs: logRows.map((row) => {
        const iso = formatDbDateIso(row.logDate);
        const heading = formatDateHeading(iso);
        return {
          id: row.id,
          realtorName: row.realtor.name,
          realtorEmail: row.realtor.email,
          realtorPhone: row.realtor.phone,
          logDate: iso,
          dayOfWeek: heading.dayOfWeek,
          displayDate: heading.displayDate,
          locations: row.locations.map((l) => l.name),
          inspection: row.inspection,
          inspectionProperty: row.inspectionProperty,
          contacts: row.contacts.map((c) => ({ name: c.name, phone: c.phone })),
        };
      }),
      fuelRecords: effectiveFuelDays.map((d) => ({
        entryDate: d.entryDate,
        displayDate: d.displayDate,
        amountKobo: d.amountKobo,
        note: d.note,
      })),
    };

    return {
      data,
      filename: makeReportFilename(scopeSlug, resolved),
      resolved,
    };
  }

  /**
   * SUPER_ADMIN: Preview summary numbers before downloading PDF (and indicate if async job is recommended).
   */
  async getPreview(
    admin: PublicUser,
    input: ReportRequestInput
  ): Promise<ReportPreviewDto> {
    const { data, resolved } = await this.assembleReportData(admin, input);
    return {
      scopeLabel: data.scopeLabel,
      rangeLabel: data.rangeLabel,
      dateFrom: resolved.dateFrom ?? null,
      dateTo: resolved.dateTo ?? null,
      summary: {
        ...data.summary,
        fuelDaysCount: data.fuelRecords.length,
      },
      recommendedAsync: data.logs.length > ASYNC_LOG_THRESHOLD,
    };
  }

  /**
   * SUPER_ADMIN: Synchronously generate a branded Da Ace Cribs PDF (streamed by the route handler).
   */
  async generatePdf(
    admin: PublicUser,
    input: ReportRequestInput
  ): Promise<{ pdfBytes: Uint8Array; filename: string; summary: PdfReportData["summary"] }> {
    const { data, filename } = await this.assembleReportData(admin, input);
    const pdfBytes = await renderDaAceCribsReportPdf(data);

    await this.audit.record({
      actorId: admin.id,
      action: "REPORT_PDF_GENERATED",
      entityType: "Report",
      entityId: null,
      metadata: {
        scope: data.scopeLabel,
        range: data.rangeLabel,
        logsCount: data.summary.logsCount,
        fuelTotalKobo: data.summary.fuelTotalKobo,
        mode: "streamed",
      },
    });

    return { pdfBytes, filename, summary: data.summary };
  }

  /**
   * SUPER_ADMIN: Persist a serverless-safe report job record in PostgreSQL.
   * Works reliably across stateless Vercel Serverless Lambdas without in-memory state.
   */
  async enqueuePdfJob(
    admin: PublicUser,
    input: ReportRequestInput
  ): Promise<ReportJobStatusDto> {
    assertRole(admin, UserRole.SUPER_ADMIN);
    const currentNow = this.now();
    const resolved = resolveReportDateRange(input, currentNow);

    let scopeSlug = "all-realtors";
    if (input.realtorId) {
      const realtor = await this.db.user.findUnique({
        where: { id: input.realtorId },
        select: { id: true, name: true, role: true },
      });
      if (!realtor || realtor.role !== UserRole.REALTOR) {
        throw Errors.notFound("Selected realtor was not found.");
      }
      scopeSlug = realtor.name;
    }

    const filename = makeReportFilename(scopeSlug, resolved);
    const row = await this.db.reportJob.create({
      data: {
        requestedById: admin.id,
        status: "completed",
        filename,
        params: {
          realtorId: input.realtorId,
          range: input.range,
          dateFrom: input.dateFrom,
          dateTo: input.dateTo,
        } as Prisma.InputJsonValue,
        completedAt: currentNow,
        expiresAt: new Date(currentNow.getTime() + JOB_TTL_MS),
      },
    });

    return toJobStatusDto(row);
  }

  async getJobStatus(
    admin: PublicUser,
    jobId: string
  ): Promise<ReportJobStatusDto> {
    assertRole(admin, UserRole.SUPER_ADMIN);
    const job = await this.db.reportJob.findUnique({ where: { id: jobId } });
    if (
      !job ||
      job.requestedById !== admin.id ||
      job.expiresAt <= this.now()
    ) {
      throw Errors.notFound("Report job not found or expired.");
    }
    return toJobStatusDto(job);
  }

  async getJobDownload(
    admin: PublicUser,
    jobId: string
  ): Promise<{ pdfBytes: Uint8Array; filename: string }> {
    assertRole(admin, UserRole.SUPER_ADMIN);
    const job = await this.db.reportJob.findUnique({ where: { id: jobId } });
    if (
      !job ||
      job.requestedById !== admin.id ||
      job.expiresAt <= this.now()
    ) {
      throw Errors.notFound("Report job not found or expired.");
    }
    if (job.status !== "completed") {
      throw Errors.conflict("Report is not ready for download yet.", "JOB_NOT_READY");
    }

    const params = job.params as unknown as ReportRequestInput;
    const { pdfBytes, filename } = await this.generatePdf(admin, params);
    return { pdfBytes, filename: job.filename || filename };
  }
}

function toJobStatusDto(job: {
  id: string;
  status: string;
  filename: string;
  createdAt: Date;
  completedAt: Date | null;
  error: string | null;
}): ReportJobStatusDto {
  return {
    jobId: job.id,
    status: job.status as ReportJobStatusDto["status"],
    filename: job.filename,
    createdAt: job.createdAt.toISOString(),
    completedAt: job.completedAt ? job.completedAt.toISOString() : null,
    error: job.error,
  };
}

export const reportsService = new ReportsService();
