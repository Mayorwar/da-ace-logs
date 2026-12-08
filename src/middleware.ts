import { NextRequest, NextResponse } from "next/server";

export function middleware(req: NextRequest) {
  const requestHeaders = new Headers(req.headers);
  const requestId = requestHeaders.get("x-request-id") ?? crypto.randomUUID();
  requestHeaders.set("x-request-id", requestId);

  // Enforce HTTPS in production behind a reverse proxy (skip for local `next start` on localhost)
  if (process.env.NODE_ENV === "production") {
    const host = (req.headers.get("host") ?? "").split(":")[0].toLowerCase();
    const isLocalHost = host === "localhost" || host === "127.0.0.1";
    const proto = req.headers.get("x-forwarded-proto");
    if (!isLocalHost && proto && proto !== "https") {
      const httpsUrl = req.nextUrl.clone();
      httpsUrl.protocol = "https:";
      return NextResponse.redirect(httpsUrl, 308);
    }
  }

  const response = NextResponse.next({
    request: {
      headers: requestHeaders,
    },
  });
  response.headers.set("x-request-id", requestId);
  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|icons/.*|manifest.webmanifest).*)",
  ],
};
