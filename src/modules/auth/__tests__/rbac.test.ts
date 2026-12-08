import { describe, it, expect } from "vitest";
import { UserRole, UserStatus } from "@prisma/client";
import {
  assertAuthenticated,
  assertRealtorEditWindow,
  assertRealtorOwnership,
  assertRole,
} from "../rbac";
import type { PublicUser } from "../auth.service";

const realtorA: PublicUser = {
  id: "realtor_a",
  name: "Realtor A",
  email: "a@example.com",
  phone: "+2348011111111",
  role: UserRole.REALTOR,
  status: UserStatus.ACTIVE,
  emailVerifiedAt: new Date(),
  createdAt: new Date(),
};

const pendingRealtor: PublicUser = {
  ...realtorA,
  id: "realtor_pending",
  status: UserStatus.PENDING,
};

const superAdmin: PublicUser = {
  id: "admin_1",
  name: "Super Admin",
  email: "admin@example.com",
  phone: "+2348000000000",
  role: UserRole.SUPER_ADMIN,
  status: UserStatus.ACTIVE,
  emailVerifiedAt: new Date(),
  createdAt: new Date(),
};

describe("RBAC Guards", () => {
  it("rejects unauthenticated and non-ACTIVE users", () => {
    expect(() => assertAuthenticated(null)).toThrowError(/signed in/i);
    expect(() => assertAuthenticated(pendingRealtor)).toThrowError(/not active/i);
    expect(assertAuthenticated(realtorA).id).toBe("realtor_a");
  });

  it("blocks REALTOR from SUPER_ADMIN-only routes", () => {
    expect(() => assertRole(realtorA, UserRole.SUPER_ADMIN)).toThrowError(
      /permission/i
    );
    expect(assertRole(superAdmin, UserRole.SUPER_ADMIN).id).toBe("admin_1");
  });

  it("blocks REALTOR from reading or editing another realtor's log", () => {
    expect(() => assertRealtorOwnership(realtorA, "realtor_b")).toThrowError(
      /own daily logs/i
    );
    expect(() => assertRealtorOwnership(realtorA, "realtor_a")).not.toThrow();
    expect(() => assertRealtorOwnership(superAdmin, "realtor_b")).not.toThrow();
  });

  it("enforces 24-hour edit window for REALTOR but allows SUPER_ADMIN anytime", () => {
    const now = new Date("2026-12-08T12:00:00Z");
    const within24h = new Date("2026-12-07T15:00:00Z");
    const olderThan24h = new Date("2026-12-07T11:59:59Z");

    expect(() => assertRealtorEditWindow(realtorA, within24h, now)).not.toThrow();
    expect(() => assertRealtorEditWindow(realtorA, olderThan24h, now)).toThrowError(
      /24 hours/i
    );
    expect(() =>
      assertRealtorEditWindow(superAdmin, olderThan24h, now)
    ).not.toThrow();
  });
});
