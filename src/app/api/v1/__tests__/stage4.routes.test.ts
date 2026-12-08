import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { UserRole, UserStatus } from "@prisma/client";
import { Errors } from "@/lib/errors";

const { mockRequireRole, mockRecordEntry, mockListHistory, mockRevertEntry } =
  vi.hoisted(() => ({
    mockRequireRole: vi.fn(),
    mockRecordEntry: vi.fn(),
    mockListHistory: vi.fn(),
    mockRevertEntry: vi.fn(),
  }));

vi.mock("@/modules/auth", async () => {
  const rbac = await import("@/modules/auth/rbac");
  return {
    ...rbac,
    requireRole: mockRequireRole,
  };
});

vi.mock("@/modules/fuel", async () => {
  const schemas = await import("@/modules/fuel/fuel.schemas");
  return {
    ...schemas,
    fuelService: {
      getOverview: vi.fn(),
      recordEntry: mockRecordEntry,
      listHistory: mockListHistory,
      revertEntry: mockRevertEntry,
    },
  };
});

describe("Stage 4 Fuel API Routes (RBAC & Append-Only Endpoints)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("blocks REALTOR from GET /api/v1/admin/fuel and /api/v1/admin/fuel/history with 403", async () => {
    mockRequireRole.mockRejectedValue(Errors.forbidden());

    const fuelRoute = await import("../admin/fuel/route");
    const historyRoute = await import("../admin/fuel/history/route");

    const resOverview = await fuelRoute.GET(
      new NextRequest("http://localhost:3000/api/v1/admin/fuel")
    );
    expect(resOverview.status).toBe(403);
    expect((await resOverview.json()).code).toBe("FORBIDDEN");

    const resHistory = await historyRoute.GET(
      new NextRequest("http://localhost:3000/api/v1/admin/fuel/history")
    );
    expect(resHistory.status).toBe(403);
    expect((await resHistory.json()).code).toBe("FORBIDDEN");
  });

  it("records integer kobo via POST /api/v1/admin/fuel for SUPER_ADMIN", async () => {
    mockRequireRole.mockResolvedValueOnce({
      user: {
        id: "admin_1",
        role: UserRole.SUPER_ADMIN,
        status: UserStatus.ACTIVE,
      },
      sessionToken: "tok",
    });
    mockRecordEntry.mockResolvedValueOnce({
      statusCode: 201,
      body: {
        entry: {
          id: "fuel_1",
          entryDate: "2026-12-08",
          amountKobo: 2_500_000,
          formattedAmount: "₦25,000.00",
        },
      },
    });

    const { POST } = await import("../admin/fuel/route");
    const req = new NextRequest("http://localhost:3000/api/v1/admin/fuel", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: "http://localhost:3000",
        "idempotency-key": "admin-fuel-uuid-001",
      },
      body: JSON.stringify({
        entryDate: "2026-12-08",
        amountNaira: "25000",
        note: "Fleet fuel",
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(201);
    expect(mockRecordEntry).toHaveBeenCalledWith(
      expect.objectContaining({ id: "admin_1" }),
      expect.objectContaining({
        entryDate: "2026-12-08",
        amountKobo: 2_500_000,
        note: "Fleet fuel",
      }),
      "admin-fuel-uuid-001"
    );
  });

  it("rejects negative fuel amounts with 400 VALIDATION_ERROR", async () => {
    mockRequireRole.mockResolvedValueOnce({
      user: {
        id: "admin_1",
        role: UserRole.SUPER_ADMIN,
        status: UserStatus.ACTIVE,
      },
      sessionToken: "tok",
    });

    const { POST } = await import("../admin/fuel/route");
    const req = new NextRequest("http://localhost:3000/api/v1/admin/fuel", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: "http://localhost:3000",
        "idempotency-key": "admin-fuel-uuid-002",
      },
      body: JSON.stringify({
        entryDate: "2026-12-08",
        amountKobo: -100,
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(400);
    expect((await res.json()).code).toBe("VALIDATION_ERROR");
  });
});
