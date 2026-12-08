import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { UserRole, UserStatus } from "@prisma/client";
import { Errors } from "@/lib/errors";

const { mockRequireRole, mockRequireAuth, mockCreateTodayLog, mockGetLogById } =
  vi.hoisted(() => ({
    mockRequireRole: vi.fn(),
    mockRequireAuth: vi.fn(),
    mockCreateTodayLog: vi.fn(),
    mockGetLogById: vi.fn(),
  }));

vi.mock("@/modules/auth", async () => {
  const rbac = await import("@/modules/auth/rbac");
  return {
    ...rbac,
    requireRole: mockRequireRole,
    requireAuth: mockRequireAuth,
  };
});

vi.mock("@/modules/logs", async () => {
  const schemas = await import("@/modules/logs/logs.schemas");
  return {
    ...schemas,
    logsService: {
      createTodayLog: mockCreateTodayLog,
      getLogById: mockGetLogById,
      getTodayLogForRealtor: vi.fn(),
      listOwnLogs: vi.fn(),
      updateLog: vi.fn(),
    },
  };
});

describe("Stage 2 Daily Log API Routes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("rejects unknown fuel field on POST /api/v1/logs with 400 VALIDATION_ERROR", async () => {
    mockRequireRole.mockResolvedValueOnce({
      user: {
        id: "realtor_1",
        role: UserRole.REALTOR,
        status: UserStatus.ACTIVE,
        emailVerifiedAt: new Date(),
      },
      sessionToken: "tok",
    });

    const { POST } = await import("../logs/route");
    const req = new NextRequest("http://localhost:3000/api/v1/logs", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: "http://localhost:3000",
        "idempotency-key": "test-idem-key-1234",
      },
      body: JSON.stringify({
        locations: ["Lekki"],
        inspection: false,
        fuelAmount: 5000,
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.code).toBe("VALIDATION_ERROR");
  });

  it("forwards Idempotency-Key header and returns 201 on valid POST /api/v1/logs", async () => {
    mockRequireRole.mockResolvedValueOnce({
      user: {
        id: "realtor_1",
        role: UserRole.REALTOR,
        status: UserStatus.ACTIVE,
        emailVerifiedAt: new Date(),
      },
      sessionToken: "tok",
    });
    mockCreateTodayLog.mockResolvedValueOnce({
      statusCode: 201,
      body: {
        log: {
          id: "log_1",
          realtorId: "realtor_1",
          logDate: "2026-12-08",
          inspection: false,
          inspectionProperty: null,
          contacts: [],
          locations: [{ id: "l1", name: "Lekki" }],
        },
      },
    });

    const { POST } = await import("../logs/route");
    const req = new NextRequest("http://localhost:3000/api/v1/logs", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: "http://localhost:3000",
        "idempotency-key": "client-idem-uuid-1234",
      },
      body: JSON.stringify({
        locations: ["Lekki"],
        inspection: false,
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(201);
    expect(mockCreateTodayLog).toHaveBeenCalledWith(
      expect.objectContaining({ id: "realtor_1" }),
      expect.objectContaining({ locations: ["Lekki"], inspection: false }),
      "client-idem-uuid-1234"
    );
  });

  it("returns 403 FORBIDDEN when a realtor requests another realtor's log by ID", async () => {
    mockRequireAuth.mockResolvedValueOnce({
      user: {
        id: "realtor_b",
        role: UserRole.REALTOR,
        status: UserStatus.ACTIVE,
        emailVerifiedAt: new Date(),
      },
      sessionToken: "tok",
    });
    mockGetLogById.mockRejectedValueOnce(
      Errors.forbidden("You can only access your own daily logs.")
    );

    const { GET } = await import("../logs/[id]/route");
    const req = new NextRequest("http://localhost:3000/api/v1/logs/log_of_realtor_a");
    const res = await GET(req, { params: Promise.resolve({ id: "log_of_realtor_a" }) });

    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body).toEqual({
      code: "FORBIDDEN",
      message: "You can only access your own daily logs.",
    });
  });
});
