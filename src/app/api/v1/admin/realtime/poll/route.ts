import { UserRole, UserStatus } from "@prisma/client";
import { withApiHandler, jsonOk } from "@/lib/http";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/modules/auth";
import { realtimeBus } from "@/modules/realtime";

export const dynamic = "force-dynamic";

export const GET = withApiHandler(async (req, ctx) => {
  await requireRole(UserRole.SUPER_ADMIN);

  const rawSince = req.nextUrl.searchParams.get("sinceId");
  const sinceId = rawSince ? Number.parseInt(rawSince, 10) : NaN;
  const events =
    Number.isFinite(sinceId) && sinceId >= 0
      ? realtimeBus.getEventsSince(sinceId)
      : [];

  const [pendingCount, latestAudit] = await Promise.all([
    prisma.user.count({
      where: { role: UserRole.REALTOR, status: UserStatus.PENDING },
    }),
    prisma.auditEvent.findFirst({
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      select: { id: true, action: true, createdAt: true },
    }),
  ]);

  return jsonOk(
    {
      latestEventId: realtimeBus.getLatestEventId(),
      events,
      pendingCount,
      watermark: latestAudit
        ? `${latestAudit.id}:${latestAudit.createdAt.getTime()}`
        : "empty",
      latestAction: latestAudit?.action ?? null,
    },
    200,
    ctx.requestId
  );
});
