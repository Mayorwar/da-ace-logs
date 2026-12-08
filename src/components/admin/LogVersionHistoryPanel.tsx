"use client";

import React, { useCallback, useEffect, useState } from "react";
import { History, RotateCcw, Loader2, Shield, User } from "lucide-react";
import { GlassButton, useToast } from "@/components/ui";
import type { AdminLogDto, LogVersionDto } from "@/modules/logs";

interface LogVersionHistoryPanelProps {
  logId: string;
  onReverted: (updatedLog: AdminLogDto) => void;
}

export function LogVersionHistoryPanel({
  logId,
  onReverted,
}: LogVersionHistoryPanelProps) {
  const { showToast } = useToast();
  const [versions, setVersions] = useState<LogVersionDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [revertingVersion, setRevertingVersion] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadVersions = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/v1/admin/logs/${logId}/versions`, {
        cache: "no-store",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.message ?? "Could not load version history.");
        return;
      }
      setVersions(data.versions ?? []);
    } catch {
      setError("Network error while loading version history.");
    } finally {
      setLoading(false);
    }
  }, [logId]);

  useEffect(() => {
    loadVersions();
  }, [loadVersions]);

  async function handleRevert(targetVersion: number) {
    setRevertingVersion(targetVersion);
    try {
      const res = await fetch(`/api/v1/admin/logs/${logId}/revert`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ targetVersion }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(data.message ?? "Could not revert version.", "error");
        return;
      }
      showToast(
        data.message ?? `Reverted to version ${targetVersion}.`,
        "success"
      );
      onReverted(data.log);
      await loadVersions();
    } catch {
      showToast("Network error while reverting version.", "error");
    } finally {
      setRevertingVersion(null);
    }
  }

  const latestVersion = versions[0]?.version ?? 0;

  return (
    <div
      className="mt-4 rounded-2xl border border-[var(--glass-border)] p-4 space-y-3"
      style={{ background: "var(--segment-track-bg)" }}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <History className="h-4 w-4" style={{ color: "var(--accent-sky)" }} />
          <h4 className="text-xs font-bold uppercase tracking-wider text-[var(--text-primary)]">
            Immutable Version History
          </h4>
        </div>
        <span className="text-[11px] text-[var(--text-muted)]">
          Reverting adds a new version — history is never deleted
        </span>
      </div>

      {loading && (
        <div className="flex items-center justify-center py-6 text-xs text-[var(--text-secondary)] gap-2">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading versions...
        </div>
      )}

      {error && (
        <div className="text-xs font-semibold text-red-600 dark:text-red-400">
          {error}
        </div>
      )}

      {!loading && !error && versions.length > 0 && (
        <ol className="space-y-2.5">
          {versions.map((ver) => {
            const isLatest = ver.version === latestVersion;
            const after = ver.snapshot?.after;
            return (
              <li
                key={ver.id}
                className="rounded-2xl border border-[var(--glass-border-subtle)] p-3.5 space-y-2"
                style={{ background: "var(--glass-bg)" }}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className="rounded-full px-2.5 py-0.5 text-[11px] font-extrabold"
                      style={{
                        background: isLatest
                          ? "var(--accent-emerald-soft)"
                          : "var(--segment-track-bg)",
                        color: isLatest
                          ? "var(--accent-emerald)"
                          : "var(--text-secondary)",
                      }}
                    >
                      v{ver.version} {isLatest ? "· Current" : ""}
                    </span>
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--text-primary)]">
                      {ver.changedBy.role === "SUPER_ADMIN" ? (
                        <Shield className="h-3 w-3 text-amber-600 dark:text-amber-400" />
                      ) : (
                        <User className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
                      )}
                      {ver.changedBy.name}
                    </span>
                    <span className="text-[11px] text-[var(--text-muted)]">
                      {new Date(ver.changedAt).toLocaleString("en-NG", {
                        timeZone: "Africa/Lagos",
                      })}{" "}
                      WAT
                    </span>
                  </div>

                  {!isLatest && (
                    <GlassButton
                      size="sm"
                      variant="secondary"
                      loading={revertingVersion === ver.version}
                      onClick={() => handleRevert(ver.version)}
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Revert to v{ver.version}
                    </GlassButton>
                  )}
                </div>

                {ver.reason && (
                  <p className="text-xs italic text-[var(--text-secondary)]">
                    &ldquo;{ver.reason}&rdquo;
                  </p>
                )}

                {after && (
                  <div className="grid grid-cols-1 gap-2 pt-1 text-xs sm:grid-cols-3">
                    <div>
                      <span className="block text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                        Locations
                      </span>
                      <span className="text-[var(--text-primary)]">
                        {after.locations.join(", ") || "—"}
                      </span>
                    </div>
                    <div>
                      <span className="block text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                        Inspection
                      </span>
                      <span className="text-[var(--text-primary)]">
                        {after.inspection
                          ? `Yes — ${after.inspectionProperty ?? ""}`
                          : "No"}
                      </span>
                    </div>
                    <div>
                      <span className="block text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                        Contacts ({after.contacts.length})
                      </span>
                      <span className="text-[var(--text-primary)]">
                        {after.contacts.length > 0
                          ? after.contacts.map((c) => `${c.name} (${c.phone})`).join(", ")
                          : "None"}
                      </span>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
