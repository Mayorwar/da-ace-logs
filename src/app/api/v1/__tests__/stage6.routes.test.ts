import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { UserRole, UserStatus } from "@prisma/client";
import { Errors } from "@/lib/errors";
import { realtimeBus } from "@/modules/realtime";

const { mockRequireRole, mockPrismaCount, mockPrismaFindFirst } = vi.hoisted(
  () => ({
    mockRequireRole: vi.fn(),
    mockPrismaCount: vi.fn(),
    mockPrismaFindFirst: vi.fn(),
  })
);

vi.mock("@/modules/auth", async () => {
  const rbac = await import("@/modules/auth/rbac");
  return {
    ...rbac,
    requireRole: mockRequireRole,
  };
});

vi.mock("@/lib/prisma", () => ({
  prisma: {
    user: { count: mockPrismaCount },
    auditEvent: { findFirst: mockPrismaFindFirst },
  },
}));

describe("Stage 6 Realtime SSE & Short-Polling Routes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    realtimeBus.reset();
  });

  it("blocks REALTOR from SSE stream and short-polling endpoints with 403 FORBIDDEN", async () => {
    mockRequireRole.mockRejectedValue(Errors.forbidden());

    const streamRoute = await import("../admin/realtime/stream/route");
    const pollRoute = await import("../admin/realtime/poll/route");

    const streamRes = await streamRoute.GET(
      new NextRequest("http://localhost:3000/api/v1/admin/realtime/stream")
    );
    expect(streamRes.status).toBe(403);
    expect((await streamRes.json()).code).toBe("FORBIDDEN");

    const pollRes = await pollRoute.GET(
      new NextRequest("http://localhost:3000/api/v1/admin/realtime/poll")
    );
    expect(pollRes.status).toBe(403);
    expect((await pollRes.json()).code).toBe("FORBIDDEN");
  });

  it("streams SSE connected frame and live events to SUPER_ADMIN", async () => {
    mockRequireRole.mockResolvedValueOnce({
      user: {
        id: "admin_1",
        role: UserRole.SUPER_ADMIN,
        status: UserStatus.ACTIVE,
      },
      sessionToken: "tok",
    });

    const controller = new AbortController();
    const { GET } = await import("../admin/realtime/stream/route");
    const req = new NextRequest(
      "http://localhost:3000/api/v1/admin/realtime/stream",
      { signal: controller.signal }
    );

    const res = await GET(req);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/event-stream");

    const reader = res.body!.getReader();
    const decoder = new TextDecoder();

    // 1. Initial connected frame
    const first = await reader.read();
    expect(decoder.decode(first.value)).toContain("event: connected");

    // 2. Publish a live log event and verify it streams immediately
    realtimeBus.publish("log.created", { logId: "log_live_1" });
    const second = await reader.read();
    const chunkText = decoder.decode(second.value);
    expect(chunkText).toContain("event: log.created");
    expect(chunkText).toContain("log_live_1");

    controller.abort();
    await reader.cancel();
  });

  it("returns buffered events and DB watermark on short-polling fallback for SUPER_ADMIN", async () => {
    mockRequireRole.mockResolvedValueOnce({
      user: {
        id: "admin_1",
        role: UserRole.SUPER_ADMIN,
        status: UserStatus.ACTIVE,
      },
      sessionToken: "tok",
    });
    mockPrismaCount.mockResolvedValueOnce(2);
    mockPrismaFindFirst.mockResolvedValueOnce({
      id: "aud_99",
      action: "LOG_CREATED",
      createdAt: new Date("2026-12-08T12:00:00Z"),
    });

    realtimeBus.publish("signup.created", { userId: "u_new" });
    realtimeBus.publish("fuel.created", { entryId: "f_new" });

    const { GET } = await import("../admin/realtime/poll/route");
    const res = await GET(
      new NextRequest(
        "http://localhost:3000/api/v1/admin/realtime/poll?sinceId=0"
      )
    );

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.latestEventId).toBe(2);
    expect(body.events).toHaveLength(2);
    expect(body.pendingCount).toBe(2);
    expect(body.watermark).toContain("aud_99:");
  });
});
