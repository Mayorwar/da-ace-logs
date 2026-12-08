"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { CheckCircle2, AlertTriangle, Loader2, Clock } from "lucide-react";
import { BrandHeader, GlassButton, GlassCard } from "@/components/ui";

export function VerifyEmailView({ token }: { token: string }) {
  const [state, setState] = useState<"loading" | "success" | "error">(
    token ? "loading" : "error"
  );
  const [message, setMessage] = useState<string>(
    token ? "Verifying your email address..." : "Missing verification token."
  );
  const [requiresApproval, setRequiresApproval] = useState(false);

  useEffect(() => {
    if (!token) return;
    let active = true;

    async function verify() {
      try {
        const res = await fetch("/api/v1/auth/verify-email", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token }),
        });
        const data = await res.json().catch(() => ({}));
        if (!active) return;

        if (!res.ok) {
          setState("error");
          setMessage(data.message ?? "This verification link is invalid or expired.");
          return;
        }

        setState("success");
        setRequiresApproval(Boolean(data.requiresApproval));
        setMessage(data.message ?? "Email verified successfully.");
      } catch {
        if (!active) return;
        setState("error");
        setMessage("Network error while verifying your email. Please refresh.");
      }
    }

    verify();
    return () => {
      active = false;
    };
  }, [token]);

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-center px-4 py-10">
      <BrandHeader subtitle="Email Verification" />

      <GlassCard strong padding="lg" className="mt-6 text-center">
        {state === "loading" && (
          <div className="flex flex-col items-center py-6">
            <Loader2
              className="h-10 w-10 animate-spin"
              style={{ color: "var(--accent-emerald)" }}
            />
            <p className="mt-4 text-sm text-[var(--text-secondary)]">{message}</p>
          </div>
        )}

        {state === "success" && (
          <div className="flex flex-col items-center">
            <div
              className="mb-4 flex h-14 w-14 items-center justify-center rounded-full"
              style={{
                background: requiresApproval
                  ? "var(--accent-gold-soft)"
                  : "var(--accent-emerald-soft)",
                color: requiresApproval
                  ? "var(--accent-gold)"
                  : "var(--accent-emerald)",
              }}
            >
              {requiresApproval ? (
                <Clock className="h-8 w-8" />
              ) : (
                <CheckCircle2 className="h-8 w-8" />
              )}
            </div>
            <h2 className="text-xl font-bold text-[var(--text-primary)]">
              Email Verified
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">
              {message}
            </p>
            <Link href="/login" className="mt-6 w-full">
              <GlassButton fullWidth>Continue to Log In</GlassButton>
            </Link>
          </div>
        )}

        {state === "error" && (
          <div className="flex flex-col items-center">
            <div
              className="mb-4 flex h-14 w-14 items-center justify-center rounded-full"
              style={{
                background: "var(--accent-danger-soft)",
                color: "var(--accent-danger)",
              }}
            >
              <AlertTriangle className="h-8 w-8" />
            </div>
            <h2 className="text-xl font-bold text-[var(--text-primary)]">
              Verification Failed
            </h2>
            <p className="mt-2 text-sm text-[var(--text-secondary)]">{message}</p>
            <div className="mt-6 flex w-full flex-col gap-2">
              <Link href="/login" className="w-full">
                <GlassButton fullWidth variant="primary">
                  Back to Log In
                </GlassButton>
              </Link>
              <Link href="/" className="w-full">
                <GlassButton fullWidth variant="secondary">
                  Realtor Sign-Up
                </GlassButton>
              </Link>
            </div>
          </div>
        )}
      </GlassCard>
    </main>
  );
}
