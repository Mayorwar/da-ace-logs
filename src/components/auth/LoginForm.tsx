"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Eye, EyeOff, MailCheck, Clock, Lock } from "lucide-react";
import { BrandHeader, GlassButton, GlassCard, GlassInput, useToast } from "@/components/ui";

export function LoginForm() {
  const router = useRouter();
  const { showToast } = useToast();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorCode(null);
    setErrorMessage(null);
    setSubmitting(true);

    try {
      const res = await fetch("/api/v1/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorCode(data.code ?? "LOGIN_FAILED");
        setErrorMessage(data.message ?? "Unable to sign in. Please verify your credentials.");
        return;
      }

      showToast(`Welcome back, ${data.user?.name ?? ""}!`, "success");
      router.push(data.redirectTo ?? "/realtor");
      router.refresh();
    } catch {
      setErrorCode("NETWORK_ERROR");
      setErrorMessage("Network error. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleResendVerification() {
    if (!email) return;
    setResending(true);
    try {
      const res = await fetch("/api/v1/auth/resend-verification", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        showToast(data.message ?? "Verification email sent.", "info");
      } else {
        showToast(data.message ?? "Could not resend verification email.", "error");
      }
    } finally {
      setResending(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-center px-4 py-10">
      <BrandHeader subtitle="Sign in to access your workspace" />

      <GlassCard strong padding="lg" className="mt-6">
        <div className="mb-5">
          <h2 className="text-lg font-bold text-[var(--text-primary)]">Log In</h2>
          <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
            Realtors and Super Admin sign in with their approved email and password.
          </p>
        </div>

        {errorMessage && (
          <div
            role="alert"
            className="mb-4 rounded-2xl border p-3.5 text-xs leading-relaxed"
            style={
              errorCode === "ACCOUNT_PENDING"
                ? {
                    borderColor: "rgba(217, 119, 6, 0.35)",
                    background: "var(--accent-gold-soft)",
                    color: "var(--text-primary)",
                  }
                : {
                    borderColor: "rgba(220, 38, 38, 0.35)",
                    background: "var(--accent-danger-soft)",
                    color: "var(--text-primary)",
                  }
            }
          >
            <div className="flex items-start gap-2.5">
              {errorCode === "ACCOUNT_PENDING" ? (
                <Clock className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              ) : errorCode === "EMAIL_NOT_VERIFIED" ? (
                <MailCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <Lock className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
              )}
              <div className="flex-1">
                <p className="font-semibold">{errorMessage}</p>
                {errorCode === "EMAIL_NOT_VERIFIED" && (
                  <button
                    type="button"
                    disabled={resending}
                    onClick={handleResendVerification}
                    className="mt-2 font-bold underline underline-offset-2"
                    style={{ color: "var(--accent-emerald)" }}
                  >
                    {resending ? "Sending..." : "Resend verification email"}
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <GlassInput
            label="Email Address"
            name="email"
            type="email"
            autoComplete="email"
            required
            placeholder="you@daacecribs.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />

          <GlassInput
            label="Password"
            name="password"
            type={showPassword ? "text" : "password"}
            autoComplete="current-password"
            required
            placeholder="Enter your password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            rightSlot={
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                className="rounded-full p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            }
          />

          <div className="flex justify-end">
            <Link
              href="/forgot-password"
              className="text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--accent-emerald)]"
            >
              Forgot password?
            </Link>
          </div>

          <GlassButton type="submit" fullWidth size="lg" loading={submitting}>
            Sign In
          </GlassButton>
        </form>
      </GlassCard>

      <div className="mt-6 text-center text-sm text-[var(--text-secondary)]">
        New realtor?{" "}
        <Link
          href="/"
          className="font-bold underline decoration-emerald-500/50 underline-offset-4"
          style={{ color: "var(--accent-emerald)" }}
        >
          Register here
        </Link>
      </div>
    </main>
  );
}
