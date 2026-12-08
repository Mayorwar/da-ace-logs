"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Eye, EyeOff, CheckCircle2, ArrowRight, ShieldCheck } from "lucide-react";
import { BrandHeader, GlassButton, GlassCard, GlassInput, useToast } from "@/components/ui";

interface SignupResult {
  email: string;
  requiresApproval: boolean;
  requiresEmailVerification: boolean;
  message: string;
}

declare global {
  interface Window {
    turnstile?: {
      render: (
        container: HTMLElement,
        options: {
          sitekey: string;
          callback: (token: string) => void;
          "expired-callback"?: () => void;
        }
      ) => string;
      reset?: (widgetId: string) => void;
    };
  }
}

const TURNSTILE_SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? "";

export function SignupForm() {
  const { showToast } = useToast();
  const formStartedAtRef = useRef<number>(Date.now());
  const turnstileRef = useRef<HTMLDivElement | null>(null);
  const widgetIdRef = useRef<string | null>(null);

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [website, setWebsite] = useState(""); // Honeypot field
  const [turnstileToken, setTurnstileToken] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<SignupResult | null>(null);

  useEffect(() => {
    if (!TURNSTILE_SITE_KEY || !turnstileRef.current) return;

    const mountWidget = () => {
      if (!window.turnstile || !turnstileRef.current || widgetIdRef.current) return;
      widgetIdRef.current = window.turnstile.render(turnstileRef.current, {
        sitekey: TURNSTILE_SITE_KEY,
        callback: (token) => setTurnstileToken(token),
        "expired-callback": () => setTurnstileToken(""),
      });
    };

    if (window.turnstile) {
      mountWidget();
      return;
    }

    const script = document.createElement("script");
    script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    script.async = true;
    script.defer = true;
    script.onload = mountWidget;
    document.head.appendChild(script);
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (password.length < 10) {
      setError("Password must be at least 10 characters long.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/v1/auth/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          email,
          phone,
          password,
          confirmPassword,
          website,
          formDurationMs: Math.max(0, Date.now() - formStartedAtRef.current),
          ...(turnstileToken ? { turnstileToken } : {}),
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.message ?? "Could not complete registration. Please check your details.");
        return;
      }

      const requiresEmailVerification = Boolean(data.requiresEmailVerification);
      showToast(
        requiresEmailVerification
          ? "Registration submitted! Check your email to verify."
          : "Registration submitted! Awaiting Super Admin approval.",
        "success"
      );
      setDone({
        email: data.user?.email ?? email,
        requiresApproval: Boolean(data.requiresApproval),
        requiresEmailVerification,
        message: data.message,
      });
    } catch {
      setError("Network error. Please check your connection and try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-center px-4 py-10">
      <BrandHeader subtitle="Realtor Registration — Submit daily field activity & inspections" />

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
              {done.requiresEmailVerification
                ? "Check your inbox"
                : "Registration submitted"}
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">
              {done.requiresEmailVerification ? (
                <>
                  We sent a verification link to{" "}
                  <strong className="text-[var(--text-primary)]">{done.email}</strong>.
                </>
              ) : (
                <>
                  Your realtor registration for{" "}
                  <strong className="text-[var(--text-primary)]">{done.email}</strong> has
                  been received.
                </>
              )}
            </p>
            <div
              className="mt-4 w-full rounded-2xl p-3.5 text-left text-xs leading-relaxed"
              style={{
                background: "var(--segment-track-bg)",
                color: "var(--text-secondary)",
              }}
            >
              <p className="font-semibold text-[var(--text-primary)]">Next steps:</p>
              <ol className="mt-1.5 list-decimal space-y-1 pl-4">
                {done.requiresEmailVerification && (
                  <li>Open the verification email and confirm your address.</li>
                )}
                {done.requiresApproval && (
                  <li>
                    Wait for the Super Admin to approve your realtor account before your first login.
                  </li>
                )}
                <li>Log in to submit your daily field log.</li>
              </ol>
            </div>

            <Link href="/login" className="mt-6 w-full">
              <GlassButton fullWidth variant="primary">
                Go to Log In <ArrowRight className="h-4 w-4" />
              </GlassButton>
            </Link>
          </div>
        ) : (
          <>
            <div className="mb-5">
              <h2 className="text-lg font-bold text-[var(--text-primary)]">
                Create Realtor Account
              </h2>
              <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                Self-register below. Super Admin approval is required before your first login.
              </p>
            </div>

            {error && (
              <div
                role="alert"
                className="mb-4 rounded-2xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs font-medium text-red-700 dark:text-red-300"
              >
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4" noValidate>
              {/* Hidden honeypot against automated bots */}
              <div className="hidden" aria-hidden="true">
                <label htmlFor="website">Website</label>
                <input
                  id="website"
                  name="website"
                  type="text"
                  tabIndex={-1}
                  autoComplete="off"
                  value={website}
                  onChange={(e) => setWebsite(e.target.value)}
                />
              </div>

              <GlassInput
                label="Full Name"
                name="name"
                type="text"
                autoComplete="name"
                required
                placeholder="e.g. Chinedu Okafor"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />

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
                label="Phone Number"
                name="phone"
                type="tel"
                autoComplete="tel"
                required
                placeholder="+234 800 000 0000"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
              />

              <GlassInput
                label="Password"
                name="password"
                type={showPassword ? "text" : "password"}
                autoComplete="new-password"
                required
                minLength={10}
                placeholder="Minimum 10 characters"
                hint="Use at least 10 characters with a mix of letters, numbers, or symbols."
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

              <GlassInput
                label="Confirm Password"
                name="confirmPassword"
                type={showPassword ? "text" : "password"}
                autoComplete="new-password"
                required
                minLength={10}
                placeholder="Re-enter your password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
              />

              {TURNSTILE_SITE_KEY && (
                <div ref={turnstileRef} className="flex justify-center pt-1" />
              )}

              <GlassButton
                type="submit"
                fullWidth
                size="lg"
                loading={submitting}
                className="mt-2"
              >
                Register as Realtor
              </GlassButton>
            </form>

            <div className="mt-5 flex items-center justify-center gap-1.5 text-xs text-[var(--text-muted)]">
              <ShieldCheck className="h-3.5 w-3.5" style={{ color: "var(--accent-emerald)" }} />
              <span>Protected with Argon2 encryption &amp; admin approval</span>
            </div>
          </>
        )}
      </GlassCard>

      <div className="mt-6 text-center text-sm text-[var(--text-secondary)]">
        Already registered?{" "}
        <Link
          href="/login"
          className="font-bold underline decoration-emerald-500/50 underline-offset-4 transition-colors hover:text-[var(--accent-emerald)]"
          style={{ color: "var(--accent-emerald)" }}
        >
          Log in
        </Link>
      </div>
    </main>
  );
}
