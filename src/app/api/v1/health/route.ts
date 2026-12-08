import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { withApiHandler } from "@/lib/http";
import { getLagosDateInfo } from "@/lib/time";

export const GET = withApiHandler(async (_req, ctx) => {
  const started = Date.now();
  try {
    await prisma.$queryRaw`SELECT 1`;
    const lagos = getLagosDateInfo();
    return NextResponse.json(
      {
        status: "ok",
        database: "connected",
        latencyMs: Date.now() - started,
        lagosDate: lagos.isoDate,
        timestamp: new Date().toISOString(),
        requestId: ctx.requestId,
      },
      { status: 200 }
    );
  } catch {
    return NextResponse.json(
      {
        code: "SERVICE_UNAVAILABLE",
        message: "Database health check failed",
      },
      { status: 503 }
    );
  }
});
