"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Mail } from "lucide-react";
import { BrandHeader, GlassButton, GlassCard, GlassInput, useToast } from "@/components/ui";

export default function ForgotPasswordPage() {
  const { showToast } = useToast();
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const res = await fetch("/api/v1/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.message ?? "Could not process request.");
        return;
      }
      setSent(true);
      showToast("Reset link dispatched if your account exists.", "info");
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-center px-4 py-10">
      <BrandHeader subtitle="Password Recovery" />

      <GlassCard strong padding="lg" className="mt-6">
        {sent ? (
          <div className="flex flex-col items-center text-center">
            <div
              className="mb-4 flex h-14 w-14 items-center justify-center rounded-full"
              style={{
                background: "var(--accent-sky-soft)",
                color: "var(--accent-sky)",
              }}
            >
              <Mail className="h-7 w-7" />
            </div>
            <h2 className="text-xl font-bold text-[var(--text-primary)]">
              Check your email
            </h2>
            <p className="mt-2 text-sm text-[var(--text-secondary)]">
              If an active account exists for <strong>{email}</strong>, we sent a password reset link that expires in 1 hour.
            </p>
            <Link href="/login" className="mt-6 w-full">
              <GlassButton fullWidth>Return to Log In</GlassButton>
            </Link>
          </div>
        ) : (
          <>
            <h2 className="text-lg font-bold text-[var(--text-primary)]">
              Reset Password
            </h2>
            <p className="mt-1 mb-5 text-xs text-[var(--text-secondary)]">
              Enter the email address associated with your Da Ace Cribs account.
            </p>

            {error && (
              <div
                role="alert"
                className="mb-4 rounded-2xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs font-medium text-red-700 dark:text-red-300"
              >
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <GlassInput
                label="Email Address"
                type="email"
                required
                placeholder="you@daacecribs.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
              <GlassButton type="submit" fullWidth size="lg" loading={submitting}>
                Send Reset Link
              </GlassButton>
            </form>
          </>
        )}
      </GlassCard>

      <div className="mt-6 text-center text-sm text-[var(--text-secondary)]">
        Remembered your password?{" "}
        <Link
          href="/login"
          className="font-bold underline underline-offset-4"
          style={{ color: "var(--accent-emerald)" }}
        >
          Back to Log In
        </Link>
      </div>
    </main>
  );
}
