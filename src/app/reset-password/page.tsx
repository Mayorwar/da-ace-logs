"use client";

import React, { Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { CheckCircle2 } from "lucide-react";
import { BrandHeader, GlassButton, GlassCard, GlassInput, useToast } from "@/components/ui";

function ResetPasswordInner() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token") ?? "";
  const { showToast } = useToast();

  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (!token) {
      setError("Reset token is missing from the link.");
      return;
    }
    if (password.length < 10) {
      setError("Password must be at least 10 characters.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/v1/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, password, confirmPassword }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.message ?? "Could not reset password.");
        return;
      }
      setDone(true);
      showToast("Password updated! Please sign in.", "success");
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <GlassCard strong padding="lg" className="mt-6">
      {done ? (
        <div className="flex flex-col items-center text-center">
          <div
            className="mb-4 flex h-14 w-14 items-center justify-center rounded-full"
            style={{
              background: "var(--accent-emerald-soft)",
              color: "var(--accent-emerald)",
            }}
          >
            <CheckCircle2 className="h-8 w-8" />
          </div>
          <h2 className="text-xl font-bold text-[var(--text-primary)]">
            Password Updated
          </h2>
          <p className="mt-2 text-sm text-[var(--text-secondary)]">
            All previous sessions have been signed out. You can now log in with your new password.
          </p>
          <Link href="/login" className="mt-6 w-full">
            <GlassButton fullWidth>Go to Log In</GlassButton>
          </Link>
        </div>
      ) : (
        <>
          <h2 className="text-lg font-bold text-[var(--text-primary)]">
            Choose a New Password
          </h2>
          <p className="mt-1 mb-5 text-xs text-[var(--text-secondary)]">
            Minimum 10 characters. Updating your password revokes all active sessions.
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
              label="New Password"
              type="password"
              required
              minLength={10}
              placeholder="Minimum 10 characters"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <GlassInput
              label="Confirm New Password"
              type="password"
              required
              minLength={10}
              placeholder="Re-enter new password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
            />
            <GlassButton type="submit" fullWidth size="lg" loading={submitting}>
              Update Password
            </GlassButton>
          </form>
        </>
      )}
    </GlassCard>
  );
}

export default function ResetPasswordPage() {
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-center px-4 py-10">
      <BrandHeader subtitle="Set a New Password" />
      <Suspense
        fallback={
          <GlassCard strong padding="lg" className="mt-6 text-center text-sm">
            Loading...
          </GlassCard>
        }
      >
        <ResetPasswordInner />
      </Suspense>
    </main>
  );
}
