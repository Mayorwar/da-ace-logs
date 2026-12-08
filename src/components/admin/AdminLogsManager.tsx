"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Search,
  MapPin,
  Home,
  Phone,
  Pencil,
  History,
  ClipboardList,
  RefreshCw,
  X,
} from "lucide-react";
import {
  GlassButton,
  GlassCard,
  SegmentedControl,
} from "@/components/ui";
import { DailyLogForm } from "@/components/realtor/DailyLogForm";
import type { AdminLogDto, RealtorDailyLogDto } from "@/modules/logs";
import { LogVersionHistoryPanel } from "./LogVersionHistoryPanel";
import { useAdminRealtime } from "./AdminRealtimeProvider";

interface RealtorOption {
  id: string;
  name: string;
  email: string;
}

type InspectionFilter = "all" | "yes" | "no";

export function AdminLogsManager({
  realtors,
}: {
  realtors: RealtorOption[];
}) {
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [realtorId, setRealtorId] = useState("");
  const [location, setLocation] = useState("");
  const [debouncedLocation, setDebouncedLocation] = useState("");
  const [inspection, setInspection] = useState<InspectionFilter>("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  const [logs, setLogs] = useState<AdminLogDto[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [openHistoryId, setOpenHistoryId] = useState<string | null>(null);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(search.trim());
      setDebouncedLocation(location.trim());
    }, 250);
    return () => clearTimeout(t);
  }, [search, location]);

  const fetchLogs = useCallback(
    async (cursor?: string | null) => {
      if (cursor) setLoadingMore(true);
      else setLoading(true);
      setError(null);

      try {
        const params = new URLSearchParams({ limit: "25" });
        if (realtorId) params.set("realtorId", realtorId);
        if (dateFrom) params.set("dateFrom", dateFrom);
        if (dateTo) params.set("dateTo", dateTo);
        if (debouncedLocation) params.set("location", debouncedLocation);
        if (inspection !== "all") params.set("inspection", inspection);
        if (debouncedSearch) params.set("search", debouncedSearch);
        if (cursor) params.set("cursor", cursor);

        const res = await fetch(`/api/v1/admin/logs?${params.toString()}`, {
          cache: "no-store",
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setError(data.message ?? "Could not load logs.");
          return;
        }

        setLogs((prev) =>
          cursor ? [...prev, ...(data.items ?? [])] : data.items ?? []
        );
        setNextCursor(data.nextCursor ?? null);
      } catch {
        setError("Network error while loading logs.");
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [realtorId, dateFrom, dateTo, debouncedLocation, inspection, debouncedSearch]
  );

  useEffect(() => {
    fetchLogs(null);
  }, [fetchLogs]);

  useAdminRealtime(["log.created", "log.updated", "log.reverted"], () => {
    // Avoid disrupting an in-progress inline edit
    if (!editingId) {
      fetchLogs(null);
    }
  });

  const hasFilters = Boolean(
    search || realtorId || location || inspection !== "all" || dateFrom || dateTo
  );

  function clearFilters() {
    setSearch("");
    setRealtorId("");
    setLocation("");
    setInspection("all");
    setDateFrom("");
    setDateTo("");
  }

  function toEditableLog(log: AdminLogDto): RealtorDailyLogDto {
    return {
      id: log.id,
      realtorId: log.realtorId,
      logDate: log.logDate,
      dayOfWeek: log.dayOfWeek,
      displayDate: log.displayDate,
      inspection: log.inspection,
      inspectionProperty: log.inspectionProperty,
      contacts: log.contacts,
      locations: log.locations,
      createdAt: log.createdAt,
      updatedAt: log.updatedAt,
      canEdit: true,
      editExpiresAt: log.updatedAt,
    };
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-[var(--text-primary)]">
            All Daily Logs
          </h1>
          <p className="mt-0.5 text-sm text-[var(--text-secondary)]">
            Filter, search, edit any realtor&apos;s log, and revert to any previous immutable version.
          </p>
        </div>
        <GlassButton
          variant="secondary"
          size="sm"
          loading={loading}
          onClick={() => fetchLogs(null)}
        >
          <RefreshCw className="h-4 w-4" />
          Refresh
        </GlassButton>
      </div>

      {/* Filter Bar */}
      <GlassCard padding="md" className="space-y-4">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <div className="relative">
            <label className="glass-label" htmlFor="logs-search">
              Search
            </label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
              <input
                id="logs-search"
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Realtor, property, contact..."
                className="glass-input min-h-[46px] w-full py-2.5 pl-10 pr-4 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="glass-label" htmlFor="logs-realtor">
              Realtor
            </label>
            <select
              id="logs-realtor"
              value={realtorId}
              onChange={(e) => setRealtorId(e.target.value)}
              className="glass-input min-h-[46px] w-full px-3.5 py-2.5 text-sm"
            >
              <option value="">All realtors</option>
              {realtors.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="glass-label" htmlFor="logs-location">
              Location
            </label>
            <input
              id="logs-location"
              type="text"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="e.g. Lekki, Ikoyi"
              className="glass-input min-h-[46px] w-full px-3.5 py-2.5 text-sm"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="flex flex-wrap items-end gap-3">
            <div>
              <label className="glass-label" htmlFor="logs-date-from">
                From Date
              </label>
              <input
                id="logs-date-from"
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                className="glass-input min-h-[44px] px-3.5 py-2 text-sm"
              />
            </div>
            <div>
              <label className="glass-label" htmlFor="logs-date-to">
                To Date
              </label>
              <input
                id="logs-date-to"
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                className="glass-input min-h-[44px] px-3.5 py-2 text-sm"
              />
            </div>
            <div>
              <span className="glass-label">Inspection</span>
              <SegmentedControl<InspectionFilter>
                ariaLabel="Filter by inspection"
                value={inspection}
                onChange={setInspection}
                options={[
                  { value: "all", label: "All" },
                  { value: "yes", label: "Yes" },
                  { value: "no", label: "No" },
                ]}
              />
            </div>
          </div>

          {hasFilters && (
            <GlassButton variant="ghost" size="sm" onClick={clearFilters}>
              <X className="h-4 w-4" />
              Clear filters
            </GlassButton>
          )}
        </div>
      </GlassCard>

      {/* Error State */}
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
            Retry
          </GlassButton>
        </GlassCard>
      )}

      {/* Loading Skeleton */}
      {loading && !error && (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <GlassCard key={i} className="space-y-3 animate-pulse">
              <div className="h-4 w-52 rounded-full bg-emerald-500/15" />
              <div className="h-3 w-full rounded-full bg-emerald-500/10" />
            </GlassCard>
          ))}
        </div>
      )}

      {/* Empty State */}
      {!loading && !error && logs.length === 0 && (
        <GlassCard className="flex flex-col items-center py-12 text-center">
          <div
            className="mb-3 flex h-12 w-12 items-center justify-center rounded-full"
            style={{
              background: "var(--accent-emerald-soft)",
              color: "var(--accent-emerald)",
            }}
          >
            <ClipboardList className="h-6 w-6" />
          </div>
          <h2 className="text-base font-bold text-[var(--text-primary)]">
            No daily logs match your filters
          </h2>
          <p className="mt-1 max-w-sm text-xs text-[var(--text-secondary)]">
            {hasFilters
              ? "Try broadening your date range, location, or search query."
              : "Daily logs submitted by realtors will appear here."}
          </p>
        </GlassCard>
      )}

      {/* Log Cards */}
      {!loading && !error && logs.length > 0 && (
        <div className="space-y-4">
          {logs.map((log) => {
            const isEditing = editingId === log.id;
            const isHistoryOpen = openHistoryId === log.id;

            if (isEditing) {
              return (
                <div key={log.id} className="space-y-2">
                  <div className="px-2 text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                    Editing {log.realtor.name}&apos;s log · {log.dayOfWeek},{" "}
                    {log.displayDate}
                  </div>
                  <DailyLogForm
                    mode="edit"
                    logId={log.id}
                    initialLog={toEditableLog(log)}
                    onSuccess={(updated) => {
                      setLogs((prev) =>
                        prev.map((item) =>
                          item.id === updated.id
                            ? {
                                ...item,
                                inspection: updated.inspection,
                                inspectionProperty: updated.inspectionProperty,
                                contacts: updated.contacts,
                                locations: updated.locations,
                                updatedAt: updated.updatedAt,
                                versionCount: item.versionCount + 1,
                              }
                            : item
                        )
                      );
                      setEditingId(null);
                    }}
                    onCancel={() => setEditingId(null)}
                  />
                </div>
              );
            }

            return (
              <GlassCard key={log.id} padding="md">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-extrabold text-[var(--text-primary)]">
                        {log.realtor.name}
                      </h3>
                      <span
                        className="rounded-full px-2.5 py-0.5 text-[11px] font-bold"
                        style={{
                          background: "var(--accent-emerald-soft)",
                          color: "var(--accent-emerald)",
                        }}
                      >
                        {log.dayOfWeek}, {log.displayDate}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                      {log.realtor.email} · {log.realtor.phone}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <GlassButton
                      variant="secondary"
                      size="sm"
                      onClick={() =>
                        setOpenHistoryId(isHistoryOpen ? null : log.id)
                      }
                    >
                      <History className="h-3.5 w-3.5" />
                      History (v{log.versionCount})
                    </GlassButton>
                    <GlassButton
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        setOpenHistoryId(null);
                        setEditingId(log.id);
                      }}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      Edit
                    </GlassButton>
                  </div>
                </div>

                <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-3">
                  <div>
                    <p className="glass-label flex items-center gap-1">
                      <MapPin
                        className="h-3 w-3"
                        style={{ color: "var(--accent-emerald)" }}
                      />
                      Locations ({log.locations.length})
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {log.locations.map((loc) => (
                        <span
                          key={loc.id}
                          className="rounded-full border border-[var(--glass-border)] px-2.5 py-1 text-xs font-semibold text-[var(--text-primary)]"
                          style={{ background: "var(--segment-track-bg)" }}
                        >
                          {loc.name}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div>
                    <p className="glass-label flex items-center gap-1">
                      <Home
                        className="h-3 w-3"
                        style={{ color: "var(--accent-gold)" }}
                      />
                      Inspection
                    </p>
                    {log.inspection ? (
                      <p className="text-sm font-semibold text-[var(--text-primary)]">
                        Yes — {log.inspectionProperty}
                      </p>
                    ) : (
                      <p className="text-sm text-[var(--text-secondary)]">No</p>
                    )}
                  </div>

                  <div>
                    <p className="glass-label flex items-center gap-1">
                      <Phone
                        className="h-3 w-3"
                        style={{ color: "var(--accent-sky)" }}
                      />
                      Contacts ({log.contacts.length})
                    </p>
                    {log.contacts.length === 0 ? (
                      <p className="text-xs text-[var(--text-muted)]">None</p>
                    ) : (
                      <ul className="space-y-1 text-xs">
                        {log.contacts.map((c) => (
                          <li key={c.id} className="text-[var(--text-primary)]">
                            <strong>{c.name}</strong> · {c.phone}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>

                {isHistoryOpen && (
                  <LogVersionHistoryPanel
                    logId={log.id}
                    onReverted={(revertedLog) => {
                      setLogs((prev) =>
                        prev.map((item) =>
                          item.id === revertedLog.id ? revertedLog : item
                        )
                      );
                    }}
                  />
                )}
              </GlassCard>
            );
          })}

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
