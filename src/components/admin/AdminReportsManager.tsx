"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  FileText,
  Download,
  Clock,
  ClipboardList,
  Users,
  Home,
  Fuel,
  CheckCircle2,
  Loader2,
} from "lucide-react";
import {
  GlassButton,
  GlassCard,
  SegmentedControl,
  StatTile,
  useToast,
} from "@/components/ui";
import { formatNairaFromKobo } from "@/lib/currency";
import type {
  ReportJobStatusDto,
  ReportPreviewDto,
  ReportRangePreset,
} from "@/modules/reports";

interface RealtorOption {
  id: string;
  name: string;
  email: string;
}

export function AdminReportsManager({
  realtors,
  todayIso,
}: {
  realtors: RealtorOption[];
  todayIso: string;
}) {
  const { showToast } = useToast();

  const [realtorId, setRealtorId] = useState<string>("all");
  const [range, setRange] = useState<ReportRangePreset>("week");
  const [dateFrom, setDateFrom] = useState<string>(todayIso);
  const [dateTo, setDateTo] = useState<string>(todayIso);

  const [preview, setPreview] = useState<ReportPreviewDto | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(true);
  const [previewError, setPreviewError] = useState<string | null>(null);

  const [downloading, setDownloading] = useState(false);
  const [activeJob, setActiveJob] = useState<ReportJobStatusDto | null>(null);

  const buildQueryParams = useCallback(() => {
    const params = new URLSearchParams({ range });
    if (realtorId && realtorId !== "all") {
      params.set("realtorId", realtorId);
    }
    if (range === "custom") {
      if (dateFrom) params.set("dateFrom", dateFrom);
      if (dateTo) params.set("dateTo", dateTo);
    }
    return params;
  }, [range, realtorId, dateFrom, dateTo]);

  const loadPreview = useCallback(async () => {
    if (range === "custom" && (!dateFrom || !dateTo || dateFrom > dateTo)) {
      setPreview(null);
      setPreviewError(
        dateFrom && dateTo && dateFrom > dateTo
          ? "End date must be on or after start date."
          : "Choose both start and end dates for a custom range."
      );
      setLoadingPreview(false);
      return;
    }

    setLoadingPreview(true);
    setPreviewError(null);

    try {
      const params = buildQueryParams();
      const res = await fetch(
        `/api/v1/admin/reports/preview?${params.toString()}`,
        { cache: "no-store" }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setPreviewError(data.message ?? "Could not load report preview.");
        return;
      }
      setPreview(data);
    } catch {
      setPreviewError("Network error while loading report preview.");
    } finally {
      setLoadingPreview(false);
    }
  }, [buildQueryParams, range, dateFrom, dateTo]);

  useEffect(() => {
    loadPreview();
  }, [loadPreview]);

  // Poll active background report job until completed or failed
  useEffect(() => {
    if (
      !activeJob ||
      activeJob.status === "completed" ||
      activeJob.status === "failed"
    ) {
      return;
    }

    const timer = setInterval(async () => {
      try {
        const res = await fetch(`/api/v1/admin/reports/jobs/${activeJob.jobId}`, {
          cache: "no-store",
        });
        if (!res.ok) return;
        const data = await res.json();
        if (data.job) {
          setActiveJob(data.job);
          if (data.job.status === "completed") {
            showToast("Background PDF report is ready to download!", "success");
          } else if (data.job.status === "failed") {
            showToast(data.job.error ?? "Background PDF generation failed.", "error");
          }
        }
      } catch {
        // Retry next tick
      }
    }, 1000);

    return () => clearInterval(timer);
  }, [activeJob, showToast]);

  async function handleStartBackgroundJob() {
    setDownloading(true);
    try {
      const res = await fetch("/api/v1/admin/reports/jobs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          realtorId: realtorId === "all" ? undefined : realtorId,
          range,
          ...(range === "custom" ? { dateFrom, dateTo } : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(data.message ?? "Could not queue background report.", "error");
        return;
      }
      setActiveJob(data.job);
      showToast("Report queued in background...", "info");
    } catch {
      showToast("Network error while queueing report.", "error");
    } finally {
      setDownloading(false);
    }
  }

  async function handleDownloadPdf() {
    if (preview?.recommendedAsync) {
      await handleStartBackgroundJob();
      return;
    }

    setDownloading(true);
    try {
      const params = buildQueryParams();
      const res = await fetch(`/api/v1/admin/reports/pdf?${params.toString()}`);
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        showToast(err.message ?? "Could not generate PDF report.", "error");
        return;
      }

      const blob = await res.blob();
      const disposition = res.headers.get("content-disposition") ?? "";
      const filenameMatch = disposition.match(/filename="?([^"]+)"?/);
      const filename = filenameMatch?.[1] ?? "da-ace-cribs-report.pdf";

      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);

      showToast("Branded Da Ace Cribs PDF downloaded!", "success");
    } catch {
      showToast("Network error while downloading PDF.", "error");
    } finally {
      setDownloading(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <p className="glass-label !mb-1">
          Super Admin Only · Server-Side Streamed PDF
        </p>
        <h1 className="text-2xl font-extrabold tracking-tight text-[var(--text-primary)]">
          Branded PDF Reports
        </h1>
        <p className="mt-0.5 text-sm text-[var(--text-secondary)]">
          Export Da Ace Cribs branded reports for one realtor or all realtors across any period.
        </p>
      </div>

      {/* Report Configuration Card */}
      <GlassCard strong padding="lg" className="space-y-5">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div>
            <label htmlFor="report-realtor" className="glass-label">
              Scope (Realtor)
            </label>
            <select
              id="report-realtor"
              value={realtorId}
              onChange={(e) => {
                setRealtorId(e.target.value);
                setActiveJob(null);
              }}
              className="glass-input min-h-[48px] w-full px-4 py-2.5 text-sm"
            >
              <option value="all">All Realtors (Company-Wide)</option>
              {realtors.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name} ({r.email})
                </option>
              ))}
            </select>
          </div>

          <div>
            <span className="glass-label">Date Range</span>
            <SegmentedControl<ReportRangePreset>
              ariaLabel="Report date range preset"
              value={range}
              onChange={(val) => {
                setRange(val);
                setActiveJob(null);
              }}
              options={[
                { value: "week", label: "Week" },
                { value: "month", label: "Month" },
                { value: "custom", label: "Custom" },
                { value: "everything", label: "Everything" },
              ]}
            />
          </div>
        </div>

        {range === "custom" && (
          <div className="grid grid-cols-1 gap-4 border-t border-[var(--glass-border-subtle)] pt-4 sm:grid-cols-2">
            <div>
              <label htmlFor="report-from" className="glass-label">
                Start Date
              </label>
              <input
                id="report-from"
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                className="glass-input min-h-[46px] w-full px-3.5 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="report-to" className="glass-label">
                End Date
              </label>
              <input
                id="report-to"
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                className="glass-input min-h-[46px] w-full px-3.5 py-2 text-sm"
              />
            </div>
          </div>
        )}

        {/* Live Preview Summary */}
        {previewError ? (
          <div className="rounded-2xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs font-semibold text-red-700 dark:text-red-300">
            {previewError}
          </div>
        ) : loadingPreview ? (
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 animate-pulse">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-24 rounded-2xl bg-emerald-500/10" />
            ))}
          </div>
        ) : preview ? (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-secondary)]">
              <span>
                Preview for{" "}
                <strong className="text-[var(--text-primary)]">
                  {preview.scopeLabel}
                </strong>{" "}
                · {preview.rangeLabel}
              </span>
              {preview.recommendedAsync && (
                <span
                  className="rounded-full px-2.5 py-0.5 text-[11px] font-bold"
                  style={{
                    background: "var(--accent-gold-soft)",
                    color: "var(--accent-gold)",
                  }}
                >
                  Large export — will run as background job
                </span>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <StatTile
                label="Logs"
                value={preview.summary.logsCount}
                accent="emerald"
                icon={<ClipboardList className="h-4 w-4" />}
              />
              <StatTile
                label="Contacts"
                value={preview.summary.contactsCount}
                accent="sky"
                icon={<Users className="h-4 w-4" />}
              />
              <StatTile
                label="Inspections"
                value={preview.summary.inspectionsCount}
                accent="gold"
                icon={<Home className="h-4 w-4" />}
              />
              <StatTile
                label="Fuel Total"
                value={formatNairaFromKobo(preview.summary.fuelTotalKobo)}
                subtext={`${preview.summary.fuelDaysCount} fuel day(s)`}
                accent="gold"
                icon={<Fuel className="h-4 w-4" />}
              />
            </div>
          </div>
        ) : null}

        {/* Actions */}
        <div className="flex flex-wrap items-center gap-3 pt-2">
          <GlassButton
            size="lg"
            variant="primary"
            loading={downloading}
            disabled={loadingPreview || Boolean(previewError)}
            onClick={handleDownloadPdf}
          >
            <Download className="h-4 w-4" />
            {preview?.recommendedAsync
              ? "Queue Background PDF"
              : "Download Branded PDF"}
          </GlassButton>

          {!preview?.recommendedAsync && (
            <GlassButton
              size="lg"
              variant="secondary"
              disabled={downloading || loadingPreview || Boolean(previewError)}
              onClick={handleStartBackgroundJob}
            >
              <Clock className="h-4 w-4" />
              Generate in Background
            </GlassButton>
          )}
        </div>

        {/* Active Background Job Status Banner */}
        {activeJob && (
          <div
            className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--glass-border)] p-4"
            style={{ background: "var(--segment-track-bg)" }}
          >
            <div className="flex items-center gap-3">
              {activeJob.status === "completed" ? (
                <CheckCircle2
                  className="h-5 w-5"
                  style={{ color: "var(--accent-emerald)" }}
                />
              ) : (
                <Loader2
                  className="h-5 w-5 animate-spin"
                  style={{ color: "var(--accent-gold)" }}
                />
              )}
              <div>
                <p className="text-sm font-bold text-[var(--text-primary)]">
                  {activeJob.status === "completed"
                    ? "PDF Report Ready"
                    : activeJob.status === "failed"
                      ? "Report Generation Failed"
                      : "Generating Branded PDF in Background..."}
                </p>
                <p className="text-xs text-[var(--text-secondary)]">
                  {activeJob.error ?? activeJob.filename}
                </p>
              </div>
            </div>

            {activeJob.status === "completed" && (
              <a
                href={`/api/v1/admin/reports/jobs/${activeJob.jobId}/download`}
                download={activeJob.filename}
              >
                <GlassButton size="sm" variant="primary">
                  <Download className="h-4 w-4" />
                  Download File
                </GlassButton>
              </a>
            )}
          </div>
        )}
      </GlassCard>

      {/* PDF Contents Summary Card */}
      <GlassCard padding="md">
        <div className="flex items-start gap-3">
          <div
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl"
            style={{
              background: "var(--accent-emerald-soft)",
              color: "var(--accent-emerald)",
            }}
          >
            <FileText className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-[var(--text-primary)]">
              Included in every Da Ace Cribs PDF
            </h2>
            <ul className="mt-1.5 grid grid-cols-1 gap-1 text-xs text-[var(--text-secondary)] sm:grid-cols-2">
              <li>• Dark green &amp; gold branded Da Ace Cribs header band</li>
              <li>• Summary stat boxes (Logs, Contacts, Inspections, Fuel)</li>
              <li>• One formatted card per daily log with contacts &amp; locations</li>
              <li>• Company-wide daily fuel record table with total row</li>
              <li>• Automatic pagination with Page X of Y numbering</li>
              <li>• Confidential internal report footer on every page</li>
            </ul>
          </div>
        </div>
      </GlassCard>
    </div>
  );
}
