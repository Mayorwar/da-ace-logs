import React from "react";
import { GlassCard } from "./GlassCard";

interface StatTileProps {
  label: string;
  value: string | number;
  subtext?: string;
  accent?: "emerald" | "gold" | "sky";
  icon?: React.ReactNode;
}

const ACCENT_COLORS = {
  emerald: "var(--accent-emerald)",
  gold: "var(--accent-gold)",
  sky: "var(--accent-sky)",
};

export function StatTile({
  label,
  value,
  subtext,
  accent = "emerald",
  icon,
}: StatTileProps) {
  return (
    <GlassCard padding="sm" className="flex flex-col justify-between gap-2">
      <div className="flex items-center justify-between gap-2">
        <span className="glass-label !mb-0">{label}</span>
        {icon && (
          <span
            className="flex h-8 w-8 items-center justify-center rounded-full"
            style={{
              background: "var(--segment-track-bg)",
              color: ACCENT_COLORS[accent],
            }}
          >
            {icon}
          </span>
        )}
      </div>
      <div
        className="text-3xl sm:text-4xl font-extrabold tracking-tight leading-none"
        style={{ color: "var(--text-primary)" }}
      >
        {value}
      </div>
      {subtext && (
        <p className="text-xs text-[var(--text-muted)] m-0">{subtext}</p>
      )}
    </GlassCard>
  );
}
