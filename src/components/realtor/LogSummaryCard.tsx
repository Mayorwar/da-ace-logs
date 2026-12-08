"use client";

import React from "react";
import { CalendarDays, MapPin, Home, Phone, Pencil, Lock, CheckCircle2 } from "lucide-react";
import { GlassButton, GlassCard } from "@/components/ui";
import type { RealtorDailyLogDto } from "@/modules/logs";

interface LogSummaryCardProps {
  log: RealtorDailyLogDto;
  onEdit?: () => void;
  highlightToday?: boolean;
}

function formatRemainingWindow(editExpiresAt: string): string {
  const diffMs = new Date(editExpiresAt).getTime() - Date.now();
  if (diffMs <= 0) return "Locked after 24h";
  const hours = Math.floor(diffMs / (60 * 60 * 1000));
  const mins = Math.floor((diffMs % (60 * 60 * 1000)) / (60 * 1000));
  if (hours >= 1) return `Editable for ${hours}h ${mins}m`;
  return `Editable for ${Math.max(1, mins)}m`;
}

export function LogSummaryCard({
  log,
  onEdit,
  highlightToday = false,
}: LogSummaryCardProps) {
  return (
    <GlassCard padding="md" className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <div
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl"
            style={{
              background: highlightToday
                ? "var(--accent-emerald-soft)"
                : "var(--segment-track-bg)",
              color: "var(--accent-emerald)",
            }}
          >
            {highlightToday ? (
              <CheckCircle2 className="h-5 w-5" />
            ) : (
              <CalendarDays className="h-5 w-5" />
            )}
          </div>
          <div>
            <h3 className="text-base font-bold text-[var(--text-primary)]">
              {log.dayOfWeek}, {log.displayDate}
            </h3>
            <p className="text-xs text-[var(--text-muted)]">
              Submitted{" "}
              {new Date(log.createdAt).toLocaleTimeString("en-NG", {
                timeZone: "Africa/Lagos",
                hour: "2-digit",
                minute: "2-digit",
              })}{" "}
              WAT
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span
            className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold"
            style={
              log.canEdit
                ? {
                    background: "var(--accent-emerald-soft)",
                    color: "var(--accent-emerald)",
                  }
                : {
                    background: "var(--segment-track-bg)",
                    color: "var(--text-muted)",
                  }
            }
          >
            {log.canEdit ? (
              <Pencil className="h-3 w-3" />
            ) : (
              <Lock className="h-3 w-3" />
            )}
            {log.canEdit ? formatRemainingWindow(log.editExpiresAt) : "Locked (24h+)"}
          </span>

          {log.canEdit && onEdit && (
            <GlassButton variant="secondary" size="sm" onClick={onEdit}>
              Edit
            </GlassButton>
          )}
        </div>
      </div>

      {/* Marketing locations */}
      <div>
        <p className="glass-label flex items-center gap-1.5">
          <MapPin className="h-3 w-3" style={{ color: "var(--accent-emerald)" }} />
          Marketing Locations ({log.locations.length})
        </p>
        <div className="flex flex-wrap gap-1.5">
          {log.locations.map((loc) => (
            <span
              key={loc.id}
              className="rounded-full border border-[var(--glass-border)] px-3 py-1 text-xs font-semibold text-[var(--text-primary)]"
              style={{ background: "var(--segment-track-bg)" }}
            >
              {loc.name}
            </span>
          ))}
        </div>
      </div>

      {/* Inspection */}
      <div className="rounded-2xl border border-[var(--glass-border-subtle)] p-3.5" style={{ background: "var(--segment-track-bg)" }}>
        <p className="glass-label flex items-center gap-1.5 !mb-1">
          <Home className="h-3 w-3" style={{ color: "var(--accent-gold)" }} />
          Inspection
        </p>
        {log.inspection ? (
          <p className="text-sm font-semibold text-[var(--text-primary)]">
            Yes — {log.inspectionProperty}
          </p>
        ) : (
          <p className="text-sm text-[var(--text-secondary)]">No inspection conducted</p>
        )}
      </div>

      {/* Optional Contacts */}
      <div>
        <p className="glass-label flex items-center gap-1.5">
          <Phone className="h-3 w-3" style={{ color: "var(--accent-sky)" }} />
          Contacts ({log.contacts.length})
        </p>
        {log.contacts.length === 0 ? (
          <p className="text-xs text-[var(--text-muted)]">No contacts added</p>
        ) : (
          <ul className="space-y-1.5">
            {log.contacts.map((contact) => (
              <li
                key={contact.id}
                className="flex items-center justify-between gap-2 rounded-2xl border border-[var(--glass-border-subtle)] px-3.5 py-2 text-sm"
                style={{ background: "var(--glass-bg-subtle)" }}
              >
                <span className="font-semibold text-[var(--text-primary)]">
                  {contact.name}
                </span>
                <span className="text-xs text-[var(--text-secondary)]">
                  {contact.phone}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </GlassCard>
  );
}
