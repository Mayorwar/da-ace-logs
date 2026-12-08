"use client";

import React, { useCallback, useEffect, useState } from "react";
import { UserStatus } from "@prisma/client";
import {
  Check,
  X,
  UserX,
  UserCheck,
  Search,
  MailCheck,
  MailWarning,
  Users,
  RefreshCw,
} from "lucide-react";
import {
  GlassButton,
  GlassCard,
  SegmentedControl,
  StatusBadge,
  StatTile,
  useToast,
} from "@/components/ui";
import { useAdminRealtime } from "./AdminRealtimeProvider";

interface RealtorRow {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: "REALTOR" | "SUPER_ADMIN";
  status: UserStatus;
  emailVerifiedAt: string | null;
  createdAt: string;
}

type StatusTab = "PENDING" | "ACTIVE" | "REJECTED" | "DEACTIVATED" | "ALL";

export function RealtorsManager() {
  const { showToast } = useToast();

  const [tab, setTab] = useState<StatusTab>("PENDING");
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [items, setItems] = useState<RealtorRow[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [counts, setCounts] = useState<Record<UserStatus, number>>({
    PENDING: 0,
    ACTIVE: 0,
    REJECTED: 0,
    DEACTIVATED: 0,
  });
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search.trim()), 250);
    return () => clearTimeout(timer);
  }, [search]);

  const fetchRealtors = useCallback(
    async (cursor?: string | null) => {
      if (cursor) {
        setLoadingMore(true);
      } else {
        setLoading(true);
      }
      setError(null);

      try {
        const params = new URLSearchParams({ limit: "25" });
        if (tab !== "ALL") params.set("status", tab);
        if (debouncedSearch) params.set("search", debouncedSearch);
        if (cursor) params.set("cursor", cursor);

        const res = await fetch(`/api/v1/admin/realtors?${params.toString()}`);
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setError(data.message ?? "Failed to load realtors.");
          return;
        }

        setItems((prev) => (cursor ? [...prev, ...(data.items ?? [])] : data.items ?? []));
        setNextCursor(data.nextCursor ?? null);
        if (data.counts) {
          setCounts(data.counts);
        }
      } catch {
        setError("Network error while loading realtors.");
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [tab, debouncedSearch]
  );

  useEffect(() => {
    fetchRealtors(null);
  }, [fetchRealtors]);

  useAdminRealtime(["signup.created", "realtor.status_changed"], () => {
    fetchRealtors(null);
  });

  async function runAction(
    id: string,
    action: "approve" | "reject" | "deactivate" | "reactivate"
  ) {
    setBusyId(id);
    try {
      const res = await fetch(`/api/v1/admin/realtors/${id}/${action}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(data.message ?? `Could not ${action} account.`, "error");
        return;
      }
      showToast(data.message ?? "Updated realtor status.", "success");
      await fetchRealtors(null);
    } catch {
      showToast("Network error while updating account.", "error");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-[var(--text-primary)]">
            Realtors &amp; Approvals
          </h1>
          <p className="mt-0.5 text-sm text-[var(--text-secondary)]">
            Review self-registered realtors, approve pending accounts, or revoke access immediately.
          </p>
        </div>
        <GlassButton
          variant="secondary"
          size="sm"
          onClick={() => fetchRealtors(null)}
          loading={loading}
        >
          <RefreshCw className="h-4 w-4" />
          Refresh
        </GlassButton>
      </div>

      {/* Stat tiles */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatTile label="Pending Approval" value={counts.PENDING} accent="gold" />
        <StatTile label="Active Realtors" value={counts.ACTIVE} accent="emerald" />
        <StatTile label="Rejected" value={counts.REJECTED} accent="sky" />
        <StatTile label="Deactivated" value={counts.DEACTIVATED} accent="sky" />
      </div>

      {/* Filters */}
      <GlassCard padding="sm" className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <SegmentedControl<StatusTab>
          ariaLabel="Filter realtors by status"
          value={tab}
          onChange={setTab}
          options={[
            { value: "PENDING", label: "Pending", badge: counts.PENDING },
            { value: "ACTIVE", label: "Active", badge: counts.ACTIVE },
            { value: "REJECTED", label: "Rejected", badge: counts.REJECTED },
            { value: "DEACTIVATED", label: "Deactivated", badge: counts.DEACTIVATED },
            { value: "ALL", label: "All" },
          ]}
        />

        <div className="relative w-full lg:w-72">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, email, phone..."
            aria-label="Search realtors"
            className="glass-input min-h-[44px] w-full py-2 pl-10 pr-4 text-sm"
          />
        </div>
      </GlassCard>

      {/* Error state */}
      {error && (
        <GlassCard className="border-red-500/30 text-center">
          <p className="text-sm font-semibold text-red-600 dark:text-red-400">
            {error}
          </p>
          <GlassButton
            variant="secondary"
            size="sm"
            className="mt-3"
            onClick={() => fetchRealtors(null)}
          >
            Try Again
          </GlassButton>
        </GlassCard>
      )}

      {/* Loading skeleton */}
      {loading && !error && (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <GlassCard key={i} className="animate-pulse">
              <div className="h-4 w-40 rounded-full bg-emerald-500/15" />
              <div className="mt-2 h-3 w-64 rounded-full bg-emerald-500/10" />
            </GlassCard>
          ))}
        </div>
      )}

      {/* Empty state */}
      {!loading && !error && items.length === 0 && (
        <GlassCard className="flex flex-col items-center py-12 text-center">
          <div
            className="mb-3 flex h-12 w-12 items-center justify-center rounded-full"
            style={{
              background: "var(--accent-emerald-soft)",
              color: "var(--accent-emerald)",
            }}
          >
            <Users className="h-6 w-6" />
          </div>
          <h2 className="text-base font-bold text-[var(--text-primary)]">
            No realtors found
          </h2>
          <p className="mt-1 max-w-sm text-xs text-[var(--text-secondary)]">
            {tab === "PENDING"
              ? "There are currently no pending realtor sign-ups awaiting approval."
              : "No realtors match your current filter."}
          </p>
        </GlassCard>
      )}

      {/* List */}
      {!loading && !error && items.length > 0 && (
        <div className="space-y-3">
          {items.map((realtor) => {
            const isBusy = busyId === realtor.id;
            return (
              <GlassCard
                key={realtor.id}
                padding="sm"
                className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="truncate text-base font-bold text-[var(--text-primary)]">
                      {realtor.name}
                    </h3>
                    <StatusBadge status={realtor.status} />
                    {realtor.status === "ACTIVE" ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                        <MailCheck className="h-3.5 w-3.5" /> Approved
                      </span>
                    ) : realtor.status === "PENDING" ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700 dark:text-amber-400">
                        <MailWarning className="h-3.5 w-3.5" /> Awaiting approval
                      </span>
                    ) : null}
                  </div>
                  <p className="truncate text-xs text-[var(--text-secondary)]">
                    {realtor.email} · {realtor.phone}
                  </p>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    Registered {new Date(realtor.createdAt).toLocaleString("en-NG", { timeZone: "Africa/Lagos" })}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {(realtor.status === "PENDING" || realtor.status === "REJECTED") && (
                    <GlassButton
                      size="sm"
                      variant="primary"
                      loading={isBusy}
                      onClick={() => runAction(realtor.id, "approve")}
                    >
                      <Check className="h-4 w-4" />
                      Approve
                    </GlassButton>
                  )}

                  {realtor.status === "PENDING" && (
                    <GlassButton
                      size="sm"
                      variant="danger"
                      loading={isBusy}
                      onClick={() => runAction(realtor.id, "reject")}
                    >
                      <X className="h-4 w-4" />
                      Reject
                    </GlassButton>
                  )}

                  {realtor.status === "ACTIVE" && (
                    <GlassButton
                      size="sm"
                      variant="danger"
                      loading={isBusy}
                      onClick={() => runAction(realtor.id, "deactivate")}
                    >
                      <UserX className="h-4 w-4" />
                      Deactivate
                    </GlassButton>
                  )}

                  {realtor.status === "DEACTIVATED" && (
                    <GlassButton
                      size="sm"
                      variant="secondary"
                      loading={isBusy}
                      onClick={() => runAction(realtor.id, "reactivate")}
                    >
                      <UserCheck className="h-4 w-4" />
                      Reactivate
                    </GlassButton>
                  )}
                </div>
              </GlassCard>
            );
          })}

          {nextCursor && (
            <div className="flex justify-center pt-2">
              <GlassButton
                variant="secondary"
                loading={loadingMore}
                onClick={() => fetchRealtors(nextCursor)}
              >
                Load more realtors
              </GlassButton>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
