import { describe, it, expect } from "vitest";
import { getLagosDateInfo, formatDbDateIso } from "../time";
import { SlidingWindowRateLimiter } from "../rate-limit";

describe("Africa/Lagos time utilities", () => {
  it("resolves calendar date in Africa/Lagos (UTC+1) across midnight UTC", () => {
    // 2026-12-07T23:30:00Z is 2026-12-08 00:30 WAT (Africa/Lagos)
    const utcLateNight = new Date("2026-12-07T23:30:00.000Z");
    const info = getLagosDateInfo(utcLateNight);

    expect(info.isoDate).toBe("2026-12-08");
    expect(formatDbDateIso(info.dbDate)).toBe("2026-12-08");
    expect(info.dayOfWeek).toBe("Tuesday");
  });
});

describe("SlidingWindowRateLimiter", () => {
  it("allows requests within window and rejects once limit exceeded", () => {
    const limiter = new SlidingWindowRateLimiter();
    const t0 = 1_700_000_000_000;

    expect(limiter.check("k1", { limit: 2, windowMs: 10_000 }, t0).allowed).toBe(true);
    expect(limiter.check("k1", { limit: 2, windowMs: 10_000 }, t0 + 1000).allowed).toBe(true);
    expect(limiter.check("k1", { limit: 2, windowMs: 10_000 }, t0 + 2000).allowed).toBe(false);

    // After window passes, allowed again
    expect(limiter.check("k1", { limit: 2, windowMs: 10_000 }, t0 + 10_001).allowed).toBe(true);
  });
});
