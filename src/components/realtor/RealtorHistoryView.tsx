"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ClipboardEdit, History, RefreshCw } from "lucide-react";
import { GlassButton, GlassCard, StatTile } from "@/components/ui";
import type { RealtorDailyLogDto } from "@/modules/logs";
import { DailyLogForm } from "./DailyLogForm";
import { LogSummaryCard } from "./LogSummaryCard";

export function RealtorHistoryView() {
  const [logs, setLogs] = useState<RealtorDailyLogDto[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const fetchLogs = useCallback(async (cursor?: string | null) => {
    if (cursor) setLoadingMore(true);
    else setLoading(true);
    setError(null);

    try {
      const params = new URLSearchParams({ limit: "20" });
      if (cursor) params.set("cursor", cursor);

      const res = await fetch(`/api/v1/logs/mine?${params.toString()}`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.message ?? "Could not load your log history.");
        return;
      }

      setLogs((prev) =>
        cursor ? [...prev, ...(data.items ?? [])] : data.items ?? []
      );
      setNextCursor(data.nextCursor ?? null);
    } catch {
      setError("Network error while loading your history.");
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  }, []);

  useEffect(() => {
    fetchLogs(null);
  }, [fetchLogs]);

  const totalInspections = logs.filter((l) => l.inspection).length;
  const totalContacts = logs.reduce((sum, l) => sum + l.contacts.length, 0);

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-[var(--text-primary)]">
            My History
          </h1>
          <p className="text-xs text-[var(--text-secondary)]">
            Your submitted daily logs. Logs can be edited within 24 hours.
          </p>
        </div>
        <GlassButton
          variant="secondary"
          size="sm"
          onClick={() => fetchLogs(null)}
          loading={loading}
        >
          <RefreshCw className="h-4 w-4" />
          Refresh
        </GlassButton>
      </div>

      {!loading && !error && logs.length > 0 && (
        <div className="grid grid-cols-3 gap-2.5">
          <StatTile label="Logs" value={logs.length} accent="emerald" />
          <StatTile label="Inspections" value={totalInspections} accent="gold" />
          <StatTile label="Contacts" value={totalContacts} accent="sky" />
        </div>
      )}

      {error && (
        <GlassCard className="border-red-500/30 text-center">
          <p className="text-sm font-semibold text-red-600 dark:text-red-400">
            {error}
          </p>
          <GlassButton
            variant="secondary"
            size="sm"
            className="mt-3"
            onClick={() => fetchLogs(null)}
          >
            Try Again
          </GlassButton>
        </GlassCard>
      )}

      {loading && !error && (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <GlassCard key={i} className="space-y-3 animate-pulse">
              <div className="h-4 w-48 rounded-full bg-emerald-500/15" />
              <div className="h-3 w-full rounded-full bg-emerald-500/10" />
            </GlassCard>
          ))}
        </div>
      )}

      {!loading && !error && logs.length === 0 && (
        <GlassCard className="flex flex-col items-center py-12 text-center">
          <div
            className="mb-3 flex h-12 w-12 items-center justify-center rounded-full"
            style={{
              background: "var(--accent-sky-soft)",
              color: "var(--accent-sky)",
            }}
          >
            <History className="h-6 w-6" />
          </div>
          <h2 className="text-base font-bold text-[var(--text-primary)]">
            No daily logs yet
          </h2>
          <p className="mt-1 max-w-xs text-xs text-[var(--text-secondary)]">
            Once you submit your first daily log, it will appear right here.
          </p>
          <Link href="/realtor" className="mt-5">
            <GlassButton variant="primary" size="sm">
              <ClipboardEdit className="h-4 w-4" />
              Log Today&apos;s Activity
            </GlassButton>
          </Link>
        </GlassCard>
      )}

      {!loading && !error && logs.length > 0 && (
        <div className="space-y-4">
          {logs.map((log) =>
            editingId === log.id ? (
              <DailyLogForm
                key={log.id}
                mode="edit"
                logId={log.id}
                initialLog={log}
                onSuccess={(updated) => {
                  setLogs((prev) =>
                    prev.map((item) => (item.id === updated.id ? updated : item))
                  );
                  setEditingId(null);
                }}
                onCancel={() => setEditingId(null)}
              />
            ) : (
              <LogSummaryCard
                key={log.id}
                log={log}
                onEdit={log.canEdit ? () => setEditingId(log.id) : undefined}
              />
            )
          )}

          {nextCursor && (
            <div className="flex justify-center pt-2">
              <GlassButton
                variant="secondary"
                loading={loadingMore}
                onClick={() => fetchLogs(nextCursor)}
              >
                Load more logs
              </GlassButton>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
