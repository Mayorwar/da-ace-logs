import { Errors } from "./errors";

export interface RateLimitConfig {
  limit: number;
  windowMs: number;
}

interface Bucket {
  timestamps: number[];
}

export class SlidingWindowRateLimiter {
  private readonly store = new Map<string, Bucket>();

  check(key: string, config: RateLimitConfig, now = Date.now()): {
    allowed: boolean;
    remaining: number;
    retryAfterSec: number;
  } {
    const cutoff = now - config.windowMs;
    const bucket = this.store.get(key) ?? { timestamps: [] };
    bucket.timestamps = bucket.timestamps.filter((ts) => ts > cutoff);

    if (bucket.timestamps.length >= config.limit) {
      const oldest = bucket.timestamps[0] ?? now;
      const retryAfterSec = Math.max(1, Math.ceil((oldest + config.windowMs - now) / 1000));
      this.store.set(key, bucket);
      return {
        allowed: false,
        remaining: 0,
        retryAfterSec,
      };
    }

    bucket.timestamps.push(now);
    this.store.set(key, bucket);

    // Periodic cleanup to prevent unbounded memory growth
    if (this.store.size > 5000) {
      for (const [k, b] of this.store.entries()) {
        if (b.timestamps.every((ts) => ts <= cutoff)) {
          this.store.delete(k);
        }
      }
    }

    return {
      allowed: true,
      remaining: Math.max(0, config.limit - bucket.timestamps.length),
      retryAfterSec: 0,
    };
  }

  enforce(key: string, config: RateLimitConfig, now = Date.now()): void {
    const result = this.check(key, config, now);
    if (!result.allowed) {
      throw Errors.tooManyRequests(
        `Too many requests. Please retry in ${result.retryAfterSec} seconds.`
      );
    }
  }

  reset(key?: string): void {
    if (key) {
      this.store.delete(key);
    } else {
      this.store.clear();
    }
  }
}

const globalForRateLimiter = globalThis as unknown as {
  rateLimiter: SlidingWindowRateLimiter | undefined;
};

export const rateLimiter =
  globalForRateLimiter.rateLimiter ?? new SlidingWindowRateLimiter();

if (process.env.NODE_ENV !== "production") {
  globalForRateLimiter.rateLimiter = rateLimiter;
}

export const RATE_LIMITS = {
  signup: { limit: 5, windowMs: 15 * 60 * 1000 },
  login: { limit: 15, windowMs: 15 * 60 * 1000 },
  passwordReset: { limit: 5, windowMs: 15 * 60 * 1000 },
  verifyEmail: { limit: 10, windowMs: 15 * 60 * 1000 },
  write: { limit: 60, windowMs: 60 * 1000 },
} as const;
