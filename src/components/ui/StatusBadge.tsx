import React from "react";
import { UserStatus } from "@prisma/client";

const STYLES: Record<UserStatus, { label: string; bg: string; color: string }> = {
  PENDING: {
    label: "Pending",
    bg: "var(--accent-gold-soft)",
    color: "var(--accent-gold)",
  },
  ACTIVE: {
    label: "Active",
    bg: "var(--accent-emerald-soft)",
    color: "var(--accent-emerald)",
  },
  REJECTED: {
    label: "Rejected",
    bg: "var(--accent-danger-soft)",
    color: "var(--accent-danger)",
  },
  DEACTIVATED: {
    label: "Deactivated",
    bg: "rgba(100, 116, 139, 0.2)",
    color: "var(--text-muted)",
  },
};

export function StatusBadge({ status }: { status: UserStatus }) {
  const style = STYLES[status];
  return (
    <span
      className="inline-flex items-center rounded-full px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider"
      style={{ background: style.bg, color: style.color }}
    >
      {style.label}
    </span>
  );
}
