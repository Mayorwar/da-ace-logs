import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { UserRole, UserStatus } from "@prisma/client";
import { Errors } from "@/lib/errors";

const { mockRequireRole, mockListRealtors } = vi.hoisted(() => ({
  mockRequireRole: vi.fn(),
  mockListRealtors: vi.fn(),
}));

vi.mock("@/modules/auth", async () => {
  const schemas = await import("@/modules/auth/auth.schemas");
  return {
    ...schemas,
    AUTH_COOKIE_NAME: "authjs.session-token",
    requireRole: mockRequireRole,
    encodeAuthSessionCookie: vi.fn(),
    authService: {
      listRealtors: mockListRealtors,
      registerRealtor: vi.fn(),
      authenticateCredentials: vi.fn(),
      createSession: vi.fn(),
    },
  };
});

describe("Stage 1 API Routes (Validation, CSRF, RBAC, Error Shape)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("blocks cross-origin POST requests with CSRF_INVALID_ORIGIN", async () => {
    const { POST } = await import("../auth/login/route");
    const req = new NextRequest("http://localhost:3000/api/v1/auth/login", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: "https://evil.example.com",
      },
      body: JSON.stringify({ email: "a@b.com", password: "password1234" }),
    });

    const res = await POST(req);
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body).toMatchObject({ code: "CSRF_INVALID_ORIGIN" });
    expect(typeof body.message).toBe("string");
  });

  it("returns consistent { code, message } validation error for short signup password", async () => {
    const { POST } = await import("../auth/signup/route");
    const req = new NextRequest("http://localhost:3000/api/v1/auth/signup", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: "http://localhost:3000",
      },
      body: JSON.stringify({
        name: "Jane Realtor",
        email: "jane@example.com",
        phone: "+2348011111111",
        password: "short",
        confirmPassword: "short",
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.code).toBe("VALIDATION_ERROR");
    expect(body.message).toMatch(/10 characters/i);
  });

  it("rejects REALTOR attempting to access GET /api/v1/admin/realtors with 403", async () => {
    mockRequireRole.mockRejectedValueOnce(Errors.forbidden());
    const { GET } = await import("../admin/realtors/route");

    const req = new NextRequest("http://localhost:3000/api/v1/admin/realtors?status=PENDING");
    const res = await GET(req);

    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body).toEqual({
      code: "FORBIDDEN",
      message: "You do not have permission to perform this action",
    });
  });

  it("allows SUPER_ADMIN to list pending realtors", async () => {
    mockRequireRole.mockResolvedValueOnce({
      user: {
        id: "admin_1",
        role: UserRole.SUPER_ADMIN,
        status: UserStatus.ACTIVE,
      },
      sessionToken: "tok",
    });
    mockListRealtors.mockResolvedValueOnce({
      items: [],
      nextCursor: null,
      counts: { PENDING: 0, ACTIVE: 0, REJECTED: 0, DEACTIVATED: 0 },
    });

    const { GET } = await import("../admin/realtors/route");
    const req = new NextRequest("http://localhost:3000/api/v1/admin/realtors?status=PENDING");
    const res = await GET(req);

    expect(res.status).toBe(200);
    expect(res.headers.get("x-request-id")).toBeTruthy();
    const body = await res.json();
    expect(body.items).toEqual([]);
    expect(body.counts.PENDING).toBe(0);
  });
});
