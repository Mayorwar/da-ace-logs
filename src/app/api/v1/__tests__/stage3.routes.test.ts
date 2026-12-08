import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { UserRole, UserStatus } from "@prisma/client";
import { Errors } from "@/lib/errors";

const { mockRequireRole, mockRevertLogToVersion, mockListAllLogs } = vi.hoisted(
  () => ({
    mockRequireRole: vi.fn(),
    mockRevertLogToVersion: vi.fn(),
    mockListAllLogs: vi.fn(),
  })
);

vi.mock("@/modules/auth", async () => {
  const rbac = await import("@/modules/auth/rbac");
  return {
    ...rbac,
    requireRole: mockRequireRole,
  };
});

vi.mock("@/modules/logs", async () => {
  const schemas = await import("@/modules/logs/logs.schemas");
  return {
    ...schemas,
    adminLogsService: {
      listAllLogs: mockListAllLogs,
      revertLogToVersion: mockRevertLogToVersion,
      getDashboard: vi.fn(),
      getLogVersions: vi.fn(),
    },
  };
});

describe("Stage 3 Super Admin Logs & Revert API Routes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("blocks REALTOR from GET /api/v1/admin/logs with 403 FORBIDDEN", async () => {
    mockRequireRole.mockRejectedValueOnce(Errors.forbidden());
    const { GET } = await import("../admin/logs/route");

    const req = new NextRequest("http://localhost:3000/api/v1/admin/logs");
    const res = await GET(req);
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.code).toBe("FORBIDDEN");
  });

  it("validates query filters and forwards them on GET /api/v1/admin/logs", async () => {
    mockRequireRole.mockResolvedValueOnce({
      user: {
        id: "admin_1",
        role: UserRole.SUPER_ADMIN,
        status: UserStatus.ACTIVE,
      },
      sessionToken: "tok",
    });
    mockListAllLogs.mockResolvedValueOnce({ items: [], nextCursor: null });

    const { GET } = await import("../admin/logs/route");
    const req = new NextRequest(
      "http://localhost:3000/api/v1/admin/logs?inspection=yes&location=Lekki&dateFrom=2026-12-01"
    );
    const res = await GET(req);

    expect(res.status).toBe(200);
    expect(mockListAllLogs).toHaveBeenCalledWith(
      expect.objectContaining({ id: "admin_1" }),
      expect.objectContaining({
        inspection: "yes",
        location: "Lekki",
        dateFrom: "2026-12-01",
      })
    );
  });

  it("reverts a log via POST /api/v1/admin/logs/[id]/revert for SUPER_ADMIN", async () => {
    mockRequireRole.mockResolvedValueOnce({
      user: {
        id: "admin_1",
        role: UserRole.SUPER_ADMIN,
        status: UserStatus.ACTIVE,
      },
      sessionToken: "tok",
    });
    mockRevertLogToVersion.mockResolvedValueOnce({
      log: { id: "log_1", versionCount: 3 },
      newVersion: 3,
      revertedToVersion: 1,
    });

    const { POST } = await import("../admin/logs/[id]/revert/route");
    const req = new NextRequest(
      "http://localhost:3000/api/v1/admin/logs/log_1/revert",
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "http://localhost:3000",
        },
        body: JSON.stringify({ targetVersion: 1, reason: "Undo mistake" }),
      }
    );

    const res = await POST(req, { params: Promise.resolve({ id: "log_1" }) });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.newVersion).toBe(3);
    expect(body.revertedToVersion).toBe(1);
  });
});
