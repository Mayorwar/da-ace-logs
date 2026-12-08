"use client";

import React, { useCallback, useEffect, useState } from "react";
import { CalendarDays, CheckCircle2, RefreshCw } from "lucide-react";
import { GlassButton, GlassCard } from "@/components/ui";
import type { RealtorDailyLogDto } from "@/modules/logs";
import { DailyLogForm } from "./DailyLogForm";
import { LogSummaryCard } from "./LogSummaryCard";

interface TodayDateBanner {
  isoDate: string;
  dayOfWeek: string;
  displayDate: string;
}

export function DailyLogWorkspace({
  initialToday,
}: {
  initialToday: TodayDateBanner;
}) {
  const [today, setToday] = useState<TodayDateBanner>(initialToday);
  const [log, setLog] = useState<RealtorDailyLogDto | null>(null);
  const [editing, setEditing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadToday = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/v1/logs/today");
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.message ?? "Could not load today's log status.");
        return;
      }
      if (data.today) setToday(data.today);
      setLog(data.log ?? null);
    } catch {
      setError("Network error while checking today's daily log.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadToday();
  }, [loadToday]);

  return (
    <div className="space-y-4">
      {/* Server-filled Africa/Lagos Date Header (read-only) */}
      <GlassCard strong padding="md">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl"
              style={{
                background: "var(--accent-emerald-soft)",
                color: "var(--accent-emerald)",
              }}
            >
              <CalendarDays className="h-5 w-5" />
            </div>
            <div>
              <p className="glass-label !mb-0">
                Today · Africa/Lagos (Auto-filled)
              </p>
              <h1 className="text-lg sm:text-xl font-extrabold text-[var(--text-primary)]">
                {today.dayOfWeek}, {today.displayDate}
              </h1>
            </div>
          </div>

          {log && !editing && (
            <span
              className="inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-bold"
              style={{
                background: "var(--accent-emerald-soft)",
                color: "var(--accent-emerald)",
              }}
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              Logged
            </span>
          )}
        </div>
      </GlassCard>

      {error && (
        <GlassCard className="border-red-500/30 text-center">
          <p className="text-sm font-semibold text-red-600 dark:text-red-400">
            {error}
          </p>
          <GlassButton
            variant="secondary"
            size="sm"
            className="mt-3"
            onClick={loadToday}
          >
            <RefreshCw className="h-4 w-4" />
            Retry
          </GlassButton>
        </GlassCard>
      )}

      {loading && !error && (
        <GlassCard strong className="space-y-4 animate-pulse">
          <div className="h-4 w-36 rounded-full bg-emerald-500/15" />
          <div className="h-12 w-full rounded-2xl bg-emerald-500/10" />
          <div className="h-12 w-full rounded-2xl bg-emerald-500/10" />
        </GlassCard>
      )}

      {!loading && !error && !log && (
        <DailyLogForm
          mode="create"
          onSuccess={(created) => {
            setLog(created);
            setEditing(false);
          }}
        />
      )}

      {!loading && !error && log && !editing && (
        <LogSummaryCard
          log={log}
          highlightToday
          onEdit={log.canEdit ? () => setEditing(true) : undefined}
        />
      )}

      {!loading && !error && log && editing && (
        <DailyLogForm
          mode="edit"
          logId={log.id}
          initialLog={log}
          onSuccess={(updated) => {
            setLog(updated);
            setEditing(false);
          }}
          onCancel={() => setEditing(false)}
        />
      )}
    </div>
  );
}
