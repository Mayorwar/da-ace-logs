export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;

  constructor(statusCode: number, code: string, message: string) {
    super(message);
    this.name = "AppError";
    this.statusCode = statusCode;
    this.code = code;
  }
}

export const Errors = {
  badRequest: (message: string, code = "BAD_REQUEST") =>
    new AppError(400, code, message),
  validation: (message: string) =>
    new AppError(400, "VALIDATION_ERROR", message),
  unauthorized: (message = "Authentication required", code = "UNAUTHORIZED") =>
    new AppError(401, code, message),
  forbidden: (message = "You do not have permission to perform this action", code = "FORBIDDEN") =>
    new AppError(403, code, message),
  notFound: (message = "Resource not found", code = "NOT_FOUND") =>
    new AppError(404, code, message),
  conflict: (message: string, code = "CONFLICT") =>
    new AppError(409, code, message),
  tooManyRequests: (message = "Too many requests. Please try again later.", code = "RATE_LIMITED") =>
    new AppError(429, code, message),
  locked: (message: string, code = "ACCOUNT_LOCKED") =>
    new AppError(423, code, message),
  internal: (message = "An unexpected error occurred") =>
    new AppError(500, "INTERNAL_ERROR", message),
};
