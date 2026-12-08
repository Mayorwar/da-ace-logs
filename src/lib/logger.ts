type LogLevel = "debug" | "info" | "warn" | "error";

const REDACTED_KEYS = new Set([
  "password",
  "confirmPassword",
  "passwordHash",
  "token",
  "tokenHash",
  "sessionToken",
  "authorization",
  "cookie",
  "secret",
  "smtpPass",
]);

function sanitize(value: unknown, depth = 0): unknown {
  if (depth > 5) return "[TRUNCATED]";
  if (value === null || value === undefined) return value;
  if (value instanceof Error) {
    return {
      name: value.name,
      message: value.message,
    };
  }
  if (Array.isArray(value)) {
    return value.map((item) => sanitize(item, depth + 1));
  }
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      if (REDACTED_KEYS.has(key) || /password|secret|token|cookie|auth/i.test(key)) {
        out[key] = "[REDACTED]";
      } else {
        out[key] = sanitize(val, depth + 1);
      }
    }
    return out;
  }
  return value;
}

export function logJson(
  level: LogLevel,
  event: string,
  meta: Record<string, unknown> = {}
): void {
  const payload = {
    timestamp: new Date().toISOString(),
    level,
    event,
    ...(sanitize(meta) as Record<string, unknown>),
  };

  const line = JSON.stringify(payload);
  if (level === "error") {
    console.error(line);
  } else if (level === "warn") {
    console.warn(line);
  } else {
    console.log(line);
  }
}

export const logger = {
  debug: (event: string, meta?: Record<string, unknown>) => logJson("debug", event, meta),
  info: (event: string, meta?: Record<string, unknown>) => logJson("info", event, meta),
  warn: (event: string, meta?: Record<string, unknown>) => logJson("warn", event, meta),
  error: (event: string, meta?: Record<string, unknown>) => logJson("error", event, meta),
};
