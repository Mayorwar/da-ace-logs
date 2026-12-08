import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { UserRole, UserStatus } from "@prisma/client";
import { Errors } from "@/lib/errors";

const { mockRequireRole, mockGeneratePdf, mockGetPreview } = vi.hoisted(() => ({
  mockRequireRole: vi.fn(),
  mockGeneratePdf: vi.fn(),
  mockGetPreview: vi.fn(),
}));

vi.mock("@/modules/auth", async () => {
  const rbac = await import("@/modules/auth/rbac");
  return {
    ...rbac,
    requireRole: mockRequireRole,
  };
});

vi.mock("@/modules/reports", async () => {
  const schemas = await import("@/modules/reports/reports.schemas");
  return {
    ...schemas,
    reportsService: {
      generatePdf: mockGeneratePdf,
      getPreview: mockGetPreview,
      enqueuePdfJob: vi.fn(),
      getJobStatus: vi.fn(),
      getJobDownload: vi.fn(),
    },
  };
});

describe("Stage 5 Branded PDF Report API Routes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("blocks REALTOR from downloading PDF reports with 403 FORBIDDEN", async () => {
    mockRequireRole.mockRejectedValueOnce(Errors.forbidden());
    const { GET } = await import("../admin/reports/pdf/route");

    const req = new NextRequest(
      "http://localhost:3000/api/v1/admin/reports/pdf?range=week"
    );
    const res = await GET(req);
    expect(res.status).toBe(403);
    expect((await res.json()).code).toBe("FORBIDDEN");
  });

  it("streams application/pdf attachment with x-request-id for SUPER_ADMIN", async () => {
    mockRequireRole.mockResolvedValueOnce({
      user: {
        id: "admin_1",
        role: UserRole.SUPER_ADMIN,
        status: UserStatus.ACTIVE,
      },
      sessionToken: "tok",
    });

    const samplePdf = new TextEncoder().encode("%PDF-1.7\n%mock\n%%EOF");
    mockGeneratePdf.mockResolvedValueOnce({
      pdfBytes: samplePdf,
      filename: "da-ace-cribs-report-all-realtors-week.pdf",
      summary: {
        logsCount: 1,
        contactsCount: 1,
        inspectionsCount: 1,
        fuelTotalKobo: 100_000,
      },
    });

    const { GET } = await import("../admin/reports/pdf/route");
    const req = new NextRequest(
      "http://localhost:3000/api/v1/admin/reports/pdf?range=week"
    );
    const res = await GET(req);

    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/pdf");
    expect(res.headers.get("content-disposition")).toContain(
      'attachment; filename="da-ace-cribs-report-all-realtors-week.pdf"'
    );
    expect(res.headers.get("x-request-id")).toBeTruthy();

    const buf = new Uint8Array(await res.arrayBuffer());
    expect(new TextDecoder().decode(buf.slice(0, 5))).toBe("%PDF-");
  });

  it("rejects custom range without dateFrom/dateTo with 400 VALIDATION_ERROR", async () => {
    mockRequireRole.mockResolvedValueOnce({
      user: {
        id: "admin_1",
        role: UserRole.SUPER_ADMIN,
        status: UserStatus.ACTIVE,
      },
      sessionToken: "tok",
    });

    const { GET } = await import("../admin/reports/preview/route");
    const req = new NextRequest(
      "http://localhost:3000/api/v1/admin/reports/preview?range=custom"
    );
    const res = await GET(req);
    expect(res.status).toBe(400);
    expect((await res.json()).code).toBe("VALIDATION_ERROR");
  });
});
