import { env } from "@/lib/env";
import { Errors } from "@/lib/errors";
import { logger } from "@/lib/logger";

export interface BotCheckInput {
  website?: string;
  formStartedAt?: number;
  formDurationMs?: number;
  turnstileToken?: string;
  ipAddress: string;
  requestId?: string;
}

const MIN_HUMAN_FILL_MS = 1200;
const TURNSTILE_TIMEOUT_MS = 5000;

export async function verifySignupBotProtection(input: BotCheckInput): Promise<void> {
  // 1. Honeypot field must remain blank
  if (input.website && input.website.trim().length > 0) {
    logger.warn("auth.bot_honeypot_triggered", {
      requestId: input.requestId,
      ipAddress: input.ipAddress,
    });
    throw Errors.badRequest("Unable to complete registration.", "BOT_DETECTED");
  }

  // 2. Minimum form fill duration
  // Prefer client-measured duration (immune to client/server clock skew).
  if (typeof input.formDurationMs === "number" && Number.isFinite(input.formDurationMs)) {
    if (input.formDurationMs >= 0 && input.formDurationMs < MIN_HUMAN_FILL_MS) {
      logger.warn("auth.bot_timing_triggered", {
        requestId: input.requestId,
        ipAddress: input.ipAddress,
        elapsed: input.formDurationMs,
      });
      throw Errors.badRequest(
        "Please take a moment to complete the form and try again.",
        "BOT_DETECTED"
      );
    }
  } else if (typeof input.formStartedAt === "number" && Number.isFinite(input.formStartedAt)) {
    // Legacy timestamp check: ignore negative elapsed values caused by client clock skew ahead of UTC.
    const elapsed = Date.now() - input.formStartedAt;
    if (elapsed >= 0 && elapsed < MIN_HUMAN_FILL_MS) {
      logger.warn("auth.bot_timing_triggered", {
        requestId: input.requestId,
        ipAddress: input.ipAddress,
        elapsed,
      });
      throw Errors.badRequest(
        "Please take a moment to complete the form and try again.",
        "BOT_DETECTED"
      );
    }
  }

  // 3. Optional Cloudflare Turnstile verification when configured
  const secretKey = env.turnstileSecretKey;
  if (!secretKey) {
    return;
  }

  if (!input.turnstileToken) {
    throw Errors.badRequest("Please complete the human verification check.", "BOT_CHECK_REQUIRED");
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), TURNSTILE_TIMEOUT_MS);

  try {
    const body = new URLSearchParams({
      secret: secretKey,
      response: input.turnstileToken,
      remoteip: input.ipAddress,
    });

    const response = await fetch(
      "https://challenges.cloudflare.com/turnstile/v0/siteverify",
      {
        method: "POST",
        body,
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        signal: controller.signal,
      }
    );

    if (!response.ok) {
      throw Errors.badRequest("Verification service unavailable. Please retry.", "BOT_CHECK_FAILED");
    }

    const result = (await response.json()) as { success?: boolean };
    if (!result.success) {
      logger.warn("auth.turnstile_failed", {
        requestId: input.requestId,
        ipAddress: input.ipAddress,
      });
      throw Errors.badRequest("Human verification failed. Please retry.", "BOT_CHECK_FAILED");
    }
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      logger.error("auth.turnstile_timeout", { requestId: input.requestId });
      throw Errors.badRequest("Verification timed out. Please retry.", "BOT_CHECK_TIMEOUT");
    }
    throw err;
  } finally {
    clearTimeout(timeout);
  }
}
