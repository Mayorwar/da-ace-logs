import { describe, it, expect, beforeEach } from "vitest";
import { PDFDocument } from "pdf-lib";
import { UserRole, UserStatus, type PrismaClient } from "@prisma/client";
import {
  ReportsService,
  resolveReportDateRange,
} from "../reports.service";
import { renderDaAceCribsReportPdf } from "../pdf-renderer";
import { AuditService } from "@/modules/audit";
import type { PublicUser } from "@/modules/auth/auth.service";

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

function createReportsMockDb() {
  const audits: Array<Record<string, unknown>> = [];

  const db = {
    user: {
      findUnique: async ({ where }: { where: { id: string } }) =>
        where.id === "realtor_1"
          ? { id: "realtor_1", name: "Realtor One", role: UserRole.REALTOR }
          : null,
    },
    dailyLog: {
      findMany: async () => [
        {
          id: "log_1",
          realtorId: "realtor_1",
          logDate: new Date("2026-12-08T00:00:00.000Z"),
          inspection: true,
          inspectionProperty: "4-Bedroom Terrace, Lekki Phase 1",
          createdAt: new Date("2026-12-08T10:00:00.000Z"),
          realtor: {
            name: "Realtor One",
            email: "r1@example.com",
            phone: "+2348011111111",
          },
          contacts: [
            { id: "c1", name: "Mrs. Adeyemi", phone: "+2348099999999" },
            { id: "c2", name: "Mr. Okafor", phone: "+2348088888888" },
          ],
          locations: [
            { id: "l1", name: "Lekki Phase 1" },
            { id: "l2", name: "Ikoyi" },
          ],
        },
        {
          id: "log_2",
          realtorId: "realtor_1",
          logDate: new Date("2026-12-07T00:00:00.000Z"),
          inspection: false,
          inspectionProperty: null,
          createdAt: new Date("2026-12-07T14:00:00.000Z"),
          realtor: {
            name: "Realtor One",
            email: "r1@example.com",
            phone: "+2348011111111",
          },
          contacts: [],
          locations: [{ id: "l3", name: "Victoria Island" }],
        },
      ],
    },
    fuelEntry: {
      findMany: async () => [
        // Older superseded entry for 2026-12-08 (should NOT be double-counted!)
        {
          id: "fuel_old",
          entryDate: new Date("2026-12-08T00:00:00.000Z"),
          amountKobo: 1_000_000,
          note: "Initial wrong amount",
          createdAt: new Date("2026-12-08T09:00:00.000Z"),
        },
        // Newer effective entry for 2026-12-08
        {
          id: "fuel_new",
          entryDate: new Date("2026-12-08T00:00:00.000Z"),
          amountKobo: 2_500_000,
          note: "Corrected fuel receipt",
          createdAt: new Date("2026-12-08T11:00:00.000Z"),
        },
        // Effective entry for 2026-12-07
        {
          id: "fuel_prev",
          entryDate: new Date("2026-12-07T00:00:00.000Z"),
          amountKobo: 1_500_000,
          note: "Office generator",
          createdAt: new Date("2026-12-07T16:00:00.000Z"),
        },
      ],
    },
    auditEvent: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        audits.push(data);
        return data;
      },
    },
  };

  return { db: db as unknown as PrismaClient, audits };
}

describe("ReportsService & Branded PDF Renderer (Stage 5)", () => {
  let state: ReturnType<typeof createReportsMockDb>;
  let service: ReportsService;

  beforeEach(() => {
    state = createReportsMockDb();
    service = new ReportsService({
      db: state.db,
      audit: new AuditService(state.db),
      now: () => new Date("2026-12-08T12:00:00.000Z"),
    });
  });

  it("resolves week, month, custom, and everything date presets in Africa/Lagos", () => {
    const now = new Date("2026-12-08T12:00:00.000Z");
    expect(resolveReportDateRange({ range: "week" }, now)).toMatchObject({
      dateFrom: "2026-12-02",
      dateTo: "2026-12-08",
    });
    expect(resolveReportDateRange({ range: "month" }, now)).toMatchObject({
      dateFrom: "2026-12-01",
      dateTo: "2026-12-08",
    });
    const everything = resolveReportDateRange({ range: "everything" }, now);
    expect(everything.preset).toBe("everything");
    expect(everything.dateFrom).toBeUndefined();
    expect(everything.dateTo).toBeUndefined();
    expect(
      resolveReportDateRange(
        { range: "custom", dateFrom: "2026-11-01", dateTo: "2026-11-30" },
        now
      )
    ).toMatchObject({
      dateFrom: "2026-11-01",
      dateTo: "2026-11-30",
    });
  });

  it("generates a valid Da Ace Cribs branded PDF with accurate deduplicated fuel totals and audit log", async () => {
    const preview = await service.getPreview(superAdmin, { range: "week" });
    expect(preview.summary.logsCount).toBe(2);
    expect(preview.summary.contactsCount).toBe(2);
    expect(preview.summary.inspectionsCount).toBe(1);
    // Only effective fuel entries summed: 2,500,000 + 1,500,000 = 4,000,000 kobo (not 5,000,000)
    expect(preview.summary.fuelTotalKobo).toBe(4_000_000);

    const generated = await service.generatePdf(superAdmin, { range: "week" });
    expect(generated.filename).toMatch(/^da-ace-cribs-report-all-realtors-.*\.pdf$/);

    // Valid PDF header & structure parsed back via pdf-lib
    const header = Buffer.from(generated.pdfBytes.slice(0, 5)).toString("ascii");
    expect(header).toBe("%PDF-");

    const parsedPdf = await PDFDocument.load(generated.pdfBytes);
    expect(parsedPdf.getPageCount()).toBeGreaterThanOrEqual(1);
    expect(parsedPdf.getTitle()).toContain("Da Ace Cribs");

    expect(state.audits.some((a) => a.action === "REPORT_PDF_GENERATED")).toBe(
      true
    );
  });

  it("paginates cleanly across multiple pages when rendering many log cards", async () => {
    const manyLogs = Array.from({ length: 24 }, (_, idx) => ({
      id: `l_${idx}`,
      realtorName: `Realtor ${idx + 1}`,
      realtorEmail: `r${idx + 1}@example.com`,
      realtorPhone: "+2348000000000",
      logDate: "2026-12-08",
      dayOfWeek: "Tuesday",
      displayDate: "8 Dec 2026",
      locations: ["Lekki Phase 1", "Victoria Island", "Ikoyi"],
      inspection: idx % 2 === 0,
      inspectionProperty: idx % 2 === 0 ? `Luxury Duplex #${idx + 1}` : null,
      contacts: [{ name: "Prospective Buyer", phone: "+2348012345678" }],
    }));

    const bytes = await renderDaAceCribsReportPdf({
      scopeLabel: "All Realtors",
      rangeLabel: "Last 7 Days",
      generatedAtLagos: "8 Dec 2026, 12:00 WAT",
      summary: {
        logsCount: manyLogs.length,
        contactsCount: manyLogs.length,
        inspectionsCount: 12,
        fuelTotalKobo: 3_500_000,
      },
      logs: manyLogs,
      fuelRecords: [
        {
          entryDate: "2026-12-08",
          displayDate: "Tue, 8 Dec 2026",
          amountKobo: 3_500_000,
          note: "Company fleet",
        },
      ],
    });

    const parsedPdf = await PDFDocument.load(bytes);
    expect(parsedPdf.getPageCount()).toBeGreaterThan(2);
  });

  it("blocks REALTOR from previewing, generating, or queueing PDF reports", async () => {
    await expect(
      service.getPreview(realtorUser, { range: "week" })
    ).rejects.toMatchObject({ statusCode: 403, code: "FORBIDDEN" });

    await expect(
      service.generatePdf(realtorUser, { range: "week" })
    ).rejects.toMatchObject({ statusCode: 403, code: "FORBIDDEN" });

    await expect(
      service.enqueuePdfJob(realtorUser, { range: "week" })
    ).rejects.toMatchObject({ statusCode: 403, code: "FORBIDDEN" });
  });
});
