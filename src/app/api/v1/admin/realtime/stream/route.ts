import { NextRequest } from "next/server";
import { UserRole } from "@prisma/client";
import { getRequestContext, handleApiError } from "@/lib/http";
import { requireRole } from "@/modules/auth";
import { realtimeBus, type RealtimeEvent } from "@/modules/realtime";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const HEARTBEAT_INTERVAL_MS = 20_000;

function formatSseFrame(event: RealtimeEvent): string {
  return `id: ${event.id}\nevent: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`;
}

export async function GET(req: NextRequest): Promise<Response> {
  const ctx = getRequestContext(req);

  try {
    await requireRole(UserRole.SUPER_ADMIN);
  } catch (err) {
    return handleApiError(err, ctx, req.nextUrl.pathname);
  }

  const encoder = new TextEncoder();
  const lastEventHeader =
    req.headers.get("last-event-id") ?? req.nextUrl.searchParams.get("sinceId");
  const sinceId = lastEventHeader ? Number.parseInt(lastEventHeader, 10) : NaN;

  let cleanup: (() => void) | null = null;

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let closed = false;

      const safeEnqueue = (text: string) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(text));
        } catch {
          closed = true;
          cleanup?.();
        }
      };

      const latestEventId = realtimeBus.getLatestEventId();
      safeEnqueue(
        `event: connected\ndata: ${JSON.stringify({
          latestEventId,
          timestamp: new Date().toISOString(),
        })}\n\n`
      );

      // Replay buffered events missed during reconnect
      if (Number.isFinite(sinceId) && sinceId >= 0) {
        for (const missed of realtimeBus.getEventsSince(sinceId)) {
          safeEnqueue(formatSseFrame(missed));
        }
      }

      const unsubscribe = realtimeBus.subscribe((event) => {
        safeEnqueue(formatSseFrame(event));
      });

      const heartbeat = setInterval(() => {
        safeEnqueue(`: heartbeat ${Date.now()}\n\n`);
      }, HEARTBEAT_INTERVAL_MS);

      // On Vercel Serverless, gracefully close before function maxDuration so EventSource
      // cleanly transitions to PostgreSQL watermark polling without triggering 504 timeouts
      const vercelMaxMs = process.env.VERCEL === "1" ? 25_000 : 0;
      const serverlessCloseTimer =
        vercelMaxMs > 0
          ? setTimeout(() => {
              safeEnqueue(`retry: 4000\n\n`);
              onAbort();
            }, vercelMaxMs)
          : null;

      const onAbort = () => {
        if (closed) return;
        closed = true;
        cleanup?.();
        try {
          controller.close();
        } catch {
          // Stream already closed
        }
      };

      cleanup = () => {
        clearInterval(heartbeat);
        if (serverlessCloseTimer) clearTimeout(serverlessCloseTimer);
        unsubscribe();
        req.signal.removeEventListener("abort", onAbort);
      };

      req.signal.addEventListener("abort", onAbort);
    },
    cancel() {
      cleanup?.();
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
      "x-request-id": ctx.requestId,
    },
  });
}
