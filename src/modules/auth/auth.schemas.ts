import { z } from "zod";
import { UserStatus } from "@prisma/client";

const phoneRegex = /^[+\d][\d\s\-()]{6,24}$/;

export const signupSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, "Full name must be at least 2 characters")
      .max(120, "Full name must be 120 characters or fewer"),
    email: z
      .string()
      .trim()
      .toLowerCase()
      .email("Enter a valid email address")
      .max(254, "Email address is too long"),
    phone: z
      .string()
      .trim()
      .regex(phoneRegex, "Enter a valid phone number (7–25 digits)"),
    password: z
      .string()
      .min(10, "Password must be at least 10 characters")
      .max(128, "Password must be 128 characters or fewer"),
    confirmPassword: z.string(),
    // Bot protection fields
    website: z.string().optional().default(""),
    formStartedAt: z.number().optional(),
    formDurationMs: z.number().optional(),
    turnstileToken: z.string().optional(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email address"),
  password: z.string().min(1, "Password is required").max(128),
});

export const verifyEmailSchema = z.object({
  token: z.string().trim().min(16, "Verification token is invalid"),
});

export const resendVerificationSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email address"),
});

export const forgotPasswordSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email address"),
});

export const resetPasswordSchema = z
  .object({
    token: z.string().trim().min(16, "Reset token is invalid"),
    password: z
      .string()
      .min(10, "Password must be at least 10 characters")
      .max(128, "Password must be 128 characters or fewer"),
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });

export const listRealtorsQuerySchema = z.object({
  status: z.nativeEnum(UserStatus).optional(),
  search: z.string().trim().max(120).optional(),
  cursor: z.string().trim().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});

export const realtorDecisionReasonSchema = z.object({
  reason: z.string().trim().max(300).optional(),
});

export type SignupInput = z.infer<typeof signupSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type VerifyEmailInput = z.infer<typeof verifyEmailSchema>;
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
export type ListRealtorsQuery = z.infer<typeof listRealtorsQuerySchema>;
