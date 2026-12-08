"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  ClipboardList,
  Fuel,
  UserCheck,
  Users,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  MapPin,
  Home,
} from "lucide-react";
import { GlassButton, GlassCard, StatTile } from "@/components/ui";
import { formatNairaFromKobo } from "@/lib/currency";
import type { AdminDashboardDto } from "@/modules/logs";
import { useAdminRealtime } from "./AdminRealtimeProvider";

export function AdminDashboardClient({
  initialData,
}: {
  initialData: AdminDashboardDto | null;
}) {
  const [data, setData] = useState<AdminDashboardDto | null>(initialData);
  const [loading, setLoading] = useState(!initialData);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError(null);

    try {
      const res = await fetch("/api/v1/admin/dashboard", { cache: "no-store" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.message ?? "Could not load dashboard.");
        return;
      }
      setData(json);
    } catch {
      setError("Network error while loading dashboard.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    if (!initialData) {
      loadDashboard(false);
    }
  }, [initialData, loadDashboard]);

  useAdminRealtime(
    [
      "log.created",
      "log.updated",
      "log.reverted",
      "fuel.created",
      "fuel.reverted",
      "signup.created",
      "realtor.status_changed",
    ],
    () => {
      loadDashboard(true);
    }
  );

  if (loading && !data) {
    return (
      <div className="space-y-4 animate-pulse">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <GlassCard key={i} className="h-28" />
          ))}
        </div>
        <GlassCard className="h-44" />
      </div>
    );
  }

  if (error && !data) {
    return (
      <GlassCard className="border-red-500/30 text-center">
        <p className="text-sm font-semibold text-red-600 dark:text-red-400">
          {error}
        </p>
        <GlassButton
          variant="secondary"
          size="sm"
          className="mt-3"
          onClick={() => loadDashboard(false)}
        >
          Retry
        </GlassButton>
      </GlassCard>
    );
  }

  if (!data) return null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="glass-label !mb-1">
            {data.today.dayOfWeek}, {data.today.displayDate} · Africa/Lagos
          </p>
          <h1 className="text-2xl font-extrabold tracking-tight text-[var(--text-primary)]">
            Super Admin Dashboard
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <GlassButton
            variant="secondary"
            size="sm"
            loading={refreshing}
            onClick={() => loadDashboard(true)}
          >
            <RefreshCw className="h-4 w-4" />
            Refresh
          </GlassButton>
          {data.stats.pendingSignups > 0 && (
            <Link href="/admin/realtors">
              <GlassButton variant="primary" size="sm">
                Pending Approvals ({data.stats.pendingSignups})
                <ArrowRight className="h-4 w-4" />
              </GlassButton>
            </Link>
          )}
        </div>
      </div>

      {/* 4 Core Dashboard Stat Tiles */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile
          label="Logs Today"
          value={data.stats.logsToday}
          subtext={`of ${data.stats.activeRealtors} active realtors`}
          accent="emerald"
          icon={<ClipboardList className="h-4 w-4" />}
        />
        <StatTile
          label="Haven't Submitted"
          value={data.stats.missingTodayCount}
          subtext="Active realtors pending today"
          accent="sky"
          icon={<UserCheck className="h-4 w-4" />}
        />
        <StatTile
          label="Fuel Spent Today"
          value={formatNairaFromKobo(data.stats.fuelTodayKobo)}
          subtext="Company-wide total"
          accent="gold"
          icon={<Fuel className="h-4 w-4" />}
        />
        <StatTile
          label="Pending Sign-Ups"
          value={data.stats.pendingSignups}
          subtext="Awaiting your approval"
          accent="gold"
          icon={<Users className="h-4 w-4" />}
        />
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* Realtors who haven't submitted today */}
        <GlassCard strong className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-[var(--text-primary)]">
                Haven&apos;t Submitted Today
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Active realtors without a daily log for {data.today.displayDate}
              </p>
            </div>
            <span
              className="rounded-full px-2.5 py-1 text-xs font-bold"
              style={{
                background:
                  data.missingRealtors.length > 0
                    ? "var(--accent-gold-soft)"
                    : "var(--accent-emerald-soft)",
                color:
                  data.missingRealtors.length > 0
                    ? "var(--accent-gold)"
                    : "var(--accent-emerald)",
              }}
            >
              {data.missingRealtors.length}
            </span>
          </div>

          {data.stats.activeRealtors === 0 ? (
            <div className="rounded-2xl p-6 text-center" style={{ background: "var(--segment-track-bg)" }}>
              <AlertCircle className="mx-auto mb-2 h-6 w-6 text-[var(--text-muted)]" />
              <p className="text-sm font-semibold text-[var(--text-primary)]">
                No active realtors yet
              </p>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                Approve pending sign-ups in the Realtors tab to start tracking submissions.
              </p>
            </div>
          ) : data.missingRealtors.length === 0 ? (
            <div className="rounded-2xl p-6 text-center" style={{ background: "var(--accent-emerald-soft)" }}>
              <CheckCircle2
                className="mx-auto mb-2 h-6 w-6"
                style={{ color: "var(--accent-emerald)" }}
              />
              <p className="text-sm font-semibold text-[var(--text-primary)]">
                100% submitted today!
              </p>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                Every active realtor has submitted their daily log.
              </p>
            </div>
          ) : (
            <ul className="space-y-2">
              {data.missingRealtors.map((r) => (
                <li
                  key={r.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--glass-border-subtle)] px-3.5 py-2.5"
                  style={{ background: "var(--glass-bg-subtle)" }}
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-[var(--text-primary)]">
                      {r.name}
                    </p>
                    <p className="truncate text-xs text-[var(--text-secondary)]">
                      {r.email}
                    </p>
                  </div>
                  <span className="text-xs font-semibold text-[var(--text-muted)]">
                    {r.phone}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </GlassCard>

        {/* Latest logs submitted today */}
        <GlassCard strong className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-[var(--text-primary)]">
                Today&apos;s Logs
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Most recent submissions for {data.today.displayDate}
              </p>
            </div>
            <Link href="/admin/logs">
              <GlassButton variant="secondary" size="sm">
                View All <ArrowRight className="h-3.5 w-3.5" />
              </GlassButton>
            </Link>
          </div>

          {data.recentLogsToday.length === 0 ? (
            <div className="rounded-2xl p-6 text-center" style={{ background: "var(--segment-track-bg)" }}>
              <ClipboardList className="mx-auto mb-2 h-6 w-6 text-[var(--text-muted)]" />
              <p className="text-sm font-semibold text-[var(--text-primary)]">
                No logs submitted yet today
              </p>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                Submitted realtor logs for today will appear here immediately.
              </p>
            </div>
          ) : (
            <ul className="space-y-2.5">
              {data.recentLogsToday.map((log) => (
                <li
                  key={log.id}
                  className="rounded-2xl border border-[var(--glass-border-subtle)] p-3.5"
                  style={{ background: "var(--glass-bg-subtle)" }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-bold text-sm text-[var(--text-primary)]">
                      {log.realtor.name}
                    </p>
                    <span className="text-[11px] font-semibold text-[var(--text-muted)]">
                      v{log.versionCount} ·{" "}
                      {new Date(log.createdAt).toLocaleTimeString("en-NG", {
                        timeZone: "Africa/Lagos",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </span>
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-[var(--text-secondary)]">
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="h-3 w-3" style={{ color: "var(--accent-emerald)" }} />
                      {log.locations.map((l) => l.name).join(", ")}
                    </span>
                    {log.inspection && (
                      <span
                        className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold"
                        style={{
                          background: "var(--accent-gold-soft)",
                          color: "var(--accent-gold)",
                        }}
                      >
                        <Home className="h-3 w-3" />
                        {log.inspectionProperty}
                      </span>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </GlassCard>
      </div>
    </div>
  );
}
