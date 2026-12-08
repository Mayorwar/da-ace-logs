import { UserRole, UserStatus } from "@prisma/client";
import { Errors } from "@/lib/errors";
import type { PublicUser } from "./auth.service";

const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;

export function assertAuthenticated(user: PublicUser | null | undefined): PublicUser {
  if (!user) {
    throw Errors.unauthorized("You must be signed in to access this resource.");
  }
  if (user.status !== UserStatus.ACTIVE || !user.emailVerifiedAt) {
    throw Errors.forbidden("Your account is not active.");
  }
  return user;
}

export function assertRole(user: PublicUser, allowedRoles: UserRole | UserRole[]): PublicUser {
  const roles = Array.isArray(allowedRoles) ? allowedRoles : [allowedRoles];
  if (!roles.includes(user.role)) {
    throw Errors.forbidden("You do not have permission to perform this action.");
  }
  return user;
}

export function assertRealtorOwnership(user: PublicUser, ownerRealtorId: string): void {
  if (user.role === UserRole.SUPER_ADMIN) {
    return;
  }
  if (user.role === UserRole.REALTOR && user.id === ownerRealtorId) {
    return;
  }
  throw Errors.forbidden("You can only access your own daily logs.");
}

export function assertRealtorEditWindow(
  user: PublicUser,
  logCreatedAt: Date,
  now: Date = new Date()
): void {
  if (user.role === UserRole.SUPER_ADMIN) {
    return;
  }
  const ageMs = now.getTime() - logCreatedAt.getTime();
  if (ageMs > TWENTY_FOUR_HOURS_MS) {
    throw Errors.forbidden(
      "Realtors can only edit their own logs within 24 hours of submission.",
      "EDIT_WINDOW_EXPIRED"
    );
  }
}
