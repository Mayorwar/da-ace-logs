import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { z, ZodError } from "zod";
import { AppError, Errors } from "./errors";
import { logger } from "./logger";
import { env } from "./env";

export interface RequestContext {
  requestId: string;
  ipAddress: string;
  userAgent: string;
}

export function getRequestContext(req: NextRequest): RequestContext {
  const requestId = req.headers.get("x-request-id") ?? crypto.randomUUID();
  const forwarded = req.headers.get("x-forwarded-for");
  const ipAddress =
    forwarded?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip") ||
    "unknown";
  const userAgent = req.headers.get("user-agent") ?? "unknown";
  return { requestId, ipAddress, userAgent };
}

/**
 * Origin / CSRF protection for state-changing requests (POST, PUT, PATCH, DELETE).
 * Verifies same-origin via Origin or Referer header when present.
 */
export function verifyCsrfOrigin(req: NextRequest): void {
  const method = req.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") {
    return;
  }

  const origin = req.headers.get("origin");
  const host = req.headers.get("host");
  const expectedOrigins = new Set<string>([env.appUrl]);

  if (host) {
    expectedOrigins.add(`https://${host}`);
    if (!env.isProduction) {
      expectedOrigins.add(`http://${host}`);
    }
  }

  if (origin) {
    if (!expectedOrigins.has(origin)) {
      throw Errors.forbidden("Cross-site request blocked (invalid Origin)", "CSRF_INVALID_ORIGIN");
    }
    return;
  }

  const referer = req.headers.get("referer");
  if (referer) {
    try {
      const refOrigin = new URL(referer).origin;
      if (!expectedOrigins.has(refOrigin)) {
        throw Errors.forbidden("Cross-site request blocked (invalid Referer)", "CSRF_INVALID_REFERER");
      }
      return;
    } catch (err) {
      if (err instanceof AppError) throw err;
      throw Errors.forbidden("Cross-site request blocked", "CSRF_INVALID_REFERER");
    }
  }

  // In production, require Origin or Referer on cookie-authenticated state-changing requests
  if (env.isProduction && req.headers.get("cookie")) {
    throw Errors.forbidden(
      "Cross-site request blocked (missing Origin/Referer header)",
      "CSRF_MISSING_ORIGIN"
    );
  }
}

export async function parseJsonBody<S extends z.ZodTypeAny>(
  req: NextRequest,
  schema: S
): Promise<z.output<S>> {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    throw Errors.badRequest("Invalid JSON payload", "INVALID_JSON");
  }

  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    throw Errors.validation(formatZodError(parsed.error));
  }
  return parsed.data;
}

export function parseQueryParams<S extends z.ZodTypeAny>(
  req: NextRequest,
  schema: S
): z.output<S> {
  const obj: Record<string, string> = {};
  req.nextUrl.searchParams.forEach((value, key) => {
    obj[key] = value;
  });

  const parsed = schema.safeParse(obj);
  if (!parsed.success) {
    throw Errors.validation(formatZodError(parsed.error));
  }
  return parsed.data;
}

function formatZodError(error: ZodError): string {
  const first = error.errors[0];
  if (!first) return "Validation failed";
  const path = first.path.join(".");
  return path ? `${path}: ${first.message}` : first.message;
}

export function jsonOk<T>(
  data: T,
  status = 200,
  requestId?: string
): NextResponse {
  const res = NextResponse.json(data, { status });
  if (requestId) {
    res.headers.set("x-request-id", requestId);
  }
  return res;
}

export function handleApiError(err: unknown, ctx: RequestContext, path: string): NextResponse {
  if (err instanceof AppError) {
    if (err.statusCode >= 500) {
      logger.error("api.error", {
        requestId: ctx.requestId,
        path,
        statusCode: err.statusCode,
        code: err.code,
        message: err.message,
      });
    } else {
      logger.warn("api.client_error", {
        requestId: ctx.requestId,
        path,
        statusCode: err.statusCode,
        code: err.code,
        message: err.message,
      });
    }

    const res = NextResponse.json(
      { code: err.code, message: err.message },
      { status: err.statusCode }
    );
    res.headers.set("x-request-id", ctx.requestId);
    return res;
  }

  logger.error("api.unhandled_error", {
    requestId: ctx.requestId,
    path,
    error: err instanceof Error ? err.message : String(err),
  });

  const res = NextResponse.json(
    { code: "INTERNAL_ERROR", message: "An unexpected error occurred" },
    { status: 500 }
  );
  res.headers.set("x-request-id", ctx.requestId);
  return res;
}

export function withApiHandler(
  handler: (req: NextRequest, ctx: RequestContext) => Promise<NextResponse>
) {
  return async (req: NextRequest): Promise<NextResponse> => {
    const ctx = getRequestContext(req);
    const started = Date.now();
    const path = req.nextUrl.pathname;

    try {
      verifyCsrfOrigin(req);
      const response = await handler(req, ctx);
      response.headers.set("x-request-id", ctx.requestId);
      if (!response.headers.has("cache-control")) {
        response.headers.set("Cache-Control", "no-store, private");
      }

      logger.info("api.request", {
        requestId: ctx.requestId,
        method: req.method,
        path,
        statusCode: response.status,
        durationMs: Date.now() - started,
      });

      return response;
    } catch (err) {
      return handleApiError(err, ctx, path);
    }
  };
}

export function withDynamicApiHandler<P extends Record<string, string>>(
  handler: (
    req: NextRequest,
    params: P,
    ctx: RequestContext
  ) => Promise<NextResponse>
) {
  return async (
    req: NextRequest,
    routeContext: { params: Promise<P> }
  ): Promise<NextResponse> => {
    const ctx = getRequestContext(req);
    const started = Date.now();
    const path = req.nextUrl.pathname;

    try {
      verifyCsrfOrigin(req);
      const params = await routeContext.params;
      const response = await handler(req, params, ctx);
      response.headers.set("x-request-id", ctx.requestId);
      if (!response.headers.has("cache-control")) {
        response.headers.set("Cache-Control", "no-store, private");
      }

      logger.info("api.request", {
        requestId: ctx.requestId,
        method: req.method,
        path,
        statusCode: response.status,
        durationMs: Date.now() - started,
      });

      return response;
    } catch (err) {
      return handleApiError(err, ctx, path);
    }
  };
}
