export {
  AuthService,
  authService,
  type PublicUser,
  type AuthServiceDeps,
} from "./auth.service";
export {
  AUTH_COOKIE_NAME,
  auth,
  handlers,
  signIn,
  signOut,
  encodeAuthSessionCookie,
} from "./auth.config";
export {
  getActiveSession,
  getCurrentUser,
  requireAuth,
  requireRole,
  type ActiveSession,
} from "./session";
export {
  assertAuthenticated,
  assertRole,
  assertRealtorOwnership,
  assertRealtorEditWindow,
} from "./rbac";
export {
  signupSchema,
  loginSchema,
  verifyEmailSchema,
  resendVerificationSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
  listRealtorsQuerySchema,
  realtorDecisionReasonSchema,
} from "./auth.schemas";
export { hashPassword, verifyPassword } from "./auth.password";
