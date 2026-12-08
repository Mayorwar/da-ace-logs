"use client";

import React, { useCallback, useRef, useState } from "react";
import {
  Fuel,
  ChevronDown,
  ChevronUp,
  History,
  RotateCcw,
  RefreshCw,
  ShieldCheck,
  CalendarDays,
} from "lucide-react";
import {
  GlassButton,
  GlassCard,
  GlassInput,
  StatTile,
  useToast,
} from "@/components/ui";
import { formatNairaFromKobo, parseNairaStringToKobo } from "@/lib/currency";
import type { FuelEntryDto, FuelOverviewDto } from "@/modules/fuel";
import { useAdminRealtime } from "./AdminRealtimeProvider";

function makeUuid(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `fuel-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

export function AdminFuelManager({
  initialOverview,
}: {
  initialOverview: FuelOverviewDto;
}) {
  const { showToast } = useToast();
  const idempotencyKeyRef = useRef<string>(makeUuid());

  const [overview, setOverview] = useState<FuelOverviewDto>(initialOverview);
  const [refreshing, setRefreshing] = useState(false);

  // Record fuel form state
  const [entryDate, setEntryDate] = useState<string>(initialOverview.today.isoDate);
  const [amountNaira, setAmountNaira] = useState<string>("");
  const [note, setNote] = useState<string>("");
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Fuel history is HIDDEN BY DEFAULT and opens only when tapped
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyDateFilter, setHistoryDateFilter] = useState("");
  const [historyItems, setHistoryItems] = useState<FuelEntryDto[]>([]);
  const [historyNextCursor, setHistoryNextCursor] = useState<string | null>(null);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyLoadingMore, setHistoryLoadingMore] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [revertingId, setRevertingId] = useState<string | null>(null);

  const parsedPreviewKobo =
    amountNaira.trim().length > 0 ? parseNairaStringToKobo(amountNaira) : null;

  const refreshOverview = useCallback(async () => {
    setRefreshing(true);
    try {
      const res = await fetch("/api/v1/admin/fuel", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setOverview(data);
      }
    } finally {
      setRefreshing(false);
    }
  }, []);

  const fetchHistory = useCallback(
    async (cursor?: string | null, dateOverride?: string) => {
      if (cursor) setHistoryLoadingMore(true);
      else setHistoryLoading(true);
      setHistoryError(null);

      try {
        const params = new URLSearchParams({ limit: "25" });
        const effectiveDate =
          dateOverride !== undefined ? dateOverride : historyDateFilter;
        if (effectiveDate) params.set("entryDate", effectiveDate);
        if (cursor) params.set("cursor", cursor);

        const res = await fetch(`/api/v1/admin/fuel/history?${params.toString()}`, {
          cache: "no-store",
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setHistoryError(data.message ?? "Could not load fuel history.");
          return;
        }

        setHistoryItems((prev) =>
          cursor ? [...prev, ...(data.items ?? [])] : data.items ?? []
        );
        setHistoryNextCursor(data.nextCursor ?? null);
      } catch {
        setHistoryError("Network error while loading fuel history.");
      } finally {
        setHistoryLoading(false);
        setHistoryLoadingMore(false);
      }
    },
    [historyDateFilter]
  );

  function handleToggleHistory() {
    const next = !historyOpen;
    setHistoryOpen(next);
    if (next) {
      fetchHistory(null);
    }
  }

  useAdminRealtime(["fuel.created", "fuel.reverted"], () => {
    refreshOverview();
    if (historyOpen) {
      fetchHistory(null);
    }
  });

  async function handleRecordFuel(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setFormError(null);

    const kobo = parseNairaStringToKobo(amountNaira);
    if (kobo === null) {
      setFormError(
        "Enter a valid non-negative Naira amount (e.g. 25000 or 12500.50)."
      );
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/v1/admin/fuel", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": idempotencyKeyRef.current,
        },
        body: JSON.stringify({
          entryDate,
          amountKobo: kobo,
          note: note.trim() || null,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (data.code === "IDEMPOTENCY_KEY_CONFLICT") {
          idempotencyKeyRef.current = makeUuid();
        }
        setFormError(data.message ?? "Could not record fuel entry.");
        return;
      }

      // Reset key for next distinct fuel entry
      idempotencyKeyRef.current = makeUuid();
      setAmountNaira("");
      setNote("");
      showToast(
        `Recorded ${formatNairaFromKobo(kobo)} for ${data.entry?.displayDate ?? entryDate}.`,
        "success"
      );

      await refreshOverview();
      if (historyOpen) {
        await fetchHistory(null);
      }
    } catch {
      setFormError(
        "Network error — tap Record again safely (duplicate protection active)."
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRevert(entryId: string) {
    setRevertingId(entryId);
    try {
      const res = await fetch(`/api/v1/admin/fuel/${entryId}/revert`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(data.message ?? "Could not revert fuel entry.", "error");
        return;
      }

      showToast(data.message ?? "Fuel reverted via new entry.", "success");
      await refreshOverview();
      await fetchHistory(null);
    } catch {
      showToast("Network error while reverting fuel entry.", "error");
    } finally {
      setRevertingId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="glass-label !mb-1">
            Super Admin Only · Company-Wide · Stored in Integer Kobo
          </p>
          <h1 className="text-2xl font-extrabold tracking-tight text-[var(--text-primary)]">
            Fuel Spend
          </h1>
        </div>
        <GlassButton
          variant="secondary"
          size="sm"
          loading={refreshing}
          onClick={refreshOverview}
        >
          <RefreshCw className="h-4 w-4" />
          Refresh
        </GlassButton>
      </div>

      {/* Stat Tiles */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <StatTile
          label="Fuel Today"
          value={formatNairaFromKobo(overview.totals.todayKobo)}
          subtext={overview.today.displayDate}
          accent="gold"
          icon={<Fuel className="h-4 w-4" />}
        />
        <StatTile
          label="Last 7 Days"
          value={formatNairaFromKobo(overview.totals.weekKobo)}
          subtext="Effective daily sum"
          accent="emerald"
          icon={<CalendarDays className="h-4 w-4" />}
        />
        <StatTile
          label="This Month"
          value={formatNairaFromKobo(overview.totals.monthKobo)}
          subtext="Current calendar month"
          accent="sky"
          icon={<ShieldCheck className="h-4 w-4" />}
        />
      </div>

      {/* Record Daily Fuel Form */}
      <GlassCard strong padding="lg">
        <div className="mb-5">
          <h2 className="text-lg font-bold text-[var(--text-primary)]">
            Record Daily Fuel Spend
          </h2>
          <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
            Company-wide daily total (not visible to realtors). Recording a new amount for the same day appends a new entry and keeps full history.
          </p>
        </div>

        {formError && (
          <div
            role="alert"
            className="mb-4 rounded-2xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs font-medium text-red-700 dark:text-red-300"
          >
            {formError}
          </div>
        )}

        <form onSubmit={handleRecordFuel} className="space-y-4" noValidate>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="fuel-date" className="glass-label">
                Date (Africa/Lagos)
              </label>
              <input
                id="fuel-date"
                type="date"
                required
                value={entryDate}
                onChange={(e) => {
                  setEntryDate(e.target.value);
                  idempotencyKeyRef.current = makeUuid();
                }}
                className="glass-input min-h-[48px] w-full px-4 py-3 text-[15px]"
              />
            </div>

            <GlassInput
              label="Amount Spent (₦ Naira)"
              type="text"
              inputMode="decimal"
              required
              placeholder="e.g. 25000 or 12500.50"
              value={amountNaira}
              onChange={(e) => {
                setAmountNaira(e.target.value);
                idempotencyKeyRef.current = makeUuid();
              }}
              hint={
                parsedPreviewKobo !== null
                  ? `Stored as ${parsedPreviewKobo.toLocaleString("en-NG")} kobo (${formatNairaFromKobo(parsedPreviewKobo)})`
                  : "Converted to exact integer kobo (no floating-point rounding)"
              }
            />
          </div>

          <GlassInput
            label="Note (Optional)"
            type="text"
            placeholder="e.g. Office generator + field vehicle refill"
            value={note}
            onChange={(e) => {
              setNote(e.target.value);
              idempotencyKeyRef.current = makeUuid();
            }}
          />

          <GlassButton
            type="submit"
            size="lg"
            loading={submitting}
            className="w-full sm:w-auto"
          >
            <Fuel className="h-4 w-4" />
            Record Fuel Entry
          </GlassButton>
        </form>
      </GlassCard>

      {/* Fuel History — HIDDEN BY DEFAULT, opens only when tapped */}
      <GlassCard padding="md">
        <button
          type="button"
          onClick={handleToggleHistory}
          aria-expanded={historyOpen}
          className="flex w-full items-center justify-between gap-3 text-left min-h-[48px]"
        >
          <div className="flex items-center gap-3">
            <div
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl"
              style={{
                background: "var(--accent-gold-soft)",
                color: "var(--accent-gold)",
              }}
            >
              <History className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-[var(--text-primary)]">
                Fuel History ({overview.totals.totalEntries})
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                {historyOpen
                  ? "Showing append-only fuel audit log. Tap to hide."
                  : "Hidden by default — tap to view full append-only history & revert."}
              </p>
            </div>
          </div>

          <span
            className="inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-bold"
            style={{
              background: "var(--segment-track-bg)",
              color: "var(--text-primary)",
            }}
          >
            {historyOpen ? "Hide" : "Open"}
            {historyOpen ? (
              <ChevronUp className="h-4 w-4" />
            ) : (
              <ChevronDown className="h-4 w-4" />
            )}
          </span>
        </button>

        {historyOpen && (
          <div className="mt-5 space-y-4 border-t border-[var(--glass-border-subtle)] pt-4">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <label htmlFor="fuel-history-date" className="glass-label">
                  Filter History by Date
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id="fuel-history-date"
                    type="date"
                    value={historyDateFilter}
                    onChange={(e) => {
                      const val = e.target.value;
                      setHistoryDateFilter(val);
                      fetchHistory(null, val);
                    }}
                    className="glass-input min-h-[42px] px-3 py-2 text-sm"
                  />
                  {historyDateFilter && (
                    <GlassButton
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setHistoryDateFilter("");
                        fetchHistory(null, "");
                      }}
                    >
                      Clear
                    </GlassButton>
                  )}
                </div>
              </div>

              <span className="text-[11px] text-[var(--text-muted)]">
                Append-only · Reverting appends a new row
              </span>
            </div>

            {historyError && (
              <p className="text-xs font-semibold text-red-600 dark:text-red-400">
                {historyError}
              </p>
            )}

            {historyLoading && (
              <div className="space-y-2.5 animate-pulse">
                {[1, 2, 3].map((i) => (
                  <div
                    key={i}
                    className="h-16 rounded-2xl bg-emerald-500/10"
                  />
                ))}
              </div>
            )}

            {!historyLoading && !historyError && historyItems.length === 0 && (
              <p className="py-6 text-center text-sm text-[var(--text-secondary)]">
                No fuel entries recorded yet.
              </p>
            )}

            {!historyLoading && !historyError && historyItems.length > 0 && (
              <div className="space-y-2.5">
                {historyItems.map((item) => (
                  <div
                    key={item.id}
                    className="flex flex-col gap-3 rounded-2xl border border-[var(--glass-border-subtle)] p-4 sm:flex-row sm:items-center sm:justify-between"
                    style={{ background: "var(--glass-bg-subtle)" }}
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-base font-extrabold text-[var(--text-primary)]">
                          {item.formattedAmount}
                        </span>
                        <span className="text-xs font-semibold text-[var(--text-secondary)]">
                          · {item.displayDate}
                        </span>
                        {item.isCurrentForDate ? (
                          <span
                            className="rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider"
                            style={{
                              background: "var(--accent-emerald-soft)",
                              color: "var(--accent-emerald)",
                            }}
                          >
                            Active for day
                          </span>
                        ) : (
                          <span
                            className="rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider"
                            style={{
                              background: "var(--segment-track-bg)",
                              color: "var(--text-muted)",
                            }}
                          >
                            Superseded
                          </span>
                        )}
                        {item.revertedFromId && (
                          <span
                            className="rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider"
                            style={{
                              background: "var(--accent-sky-soft)",
                              color: "var(--accent-sky)",
                            }}
                          >
                            Revert entry
                          </span>
                        )}
                      </div>

                      {item.note && (
                        <p className="text-xs text-[var(--text-secondary)]">
                          {item.note}
                        </p>
                      )}

                      <p className="text-[11px] text-[var(--text-muted)]">
                        Recorded by {item.recordedBy.name} on{" "}
                        {new Date(item.createdAt).toLocaleString("en-NG", {
                          timeZone: "Africa/Lagos",
                        })}{" "}
                        WAT ({item.amountKobo.toLocaleString("en-NG")} kobo)
                      </p>
                    </div>

                    {!item.isCurrentForDate && (
                      <GlassButton
                        variant="secondary"
                        size="sm"
                        loading={revertingId === item.id}
                        onClick={() => handleRevert(item.id)}
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Revert to this
                      </GlassButton>
                    )}
                  </div>
                ))}

                {historyNextCursor && (
                  <div className="flex justify-center pt-2">
                    <GlassButton
                      variant="secondary"
                      size="sm"
                      loading={historyLoadingMore}
                      onClick={() => fetchHistory(historyNextCursor)}
                    >
                      Load more history
                    </GlassButton>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </GlassCard>
    </div>
  );
}
