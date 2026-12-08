"use client";

import React from "react";

export interface SegmentOption<T extends string> {
  value: T;
  label: string;
  badge?: number;
}

interface SegmentedControlProps<T extends string> {
  options: SegmentOption<T>[];
  value: T;
  onChange: (value: T) => void;
  ariaLabel?: string;
  className?: string;
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  ariaLabel = "Section switcher",
  className = "",
}: SegmentedControlProps<T>) {
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={`glass-pill inline-flex flex-wrap items-center gap-1 p-1 ${className}`}
    >
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            role="tab"
            type="button"
            aria-selected={active}
            onClick={() => onChange(opt.value)}
            className={`min-h-[38px] rounded-full px-4 py-1.5 text-xs sm:text-sm font-semibold transition-all duration-250 flex items-center gap-1.5 ${
              active
                ? "text-[var(--text-primary)]"
                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
            style={
              active
                ? {
                    background: "var(--segment-active-bg)",
                    boxShadow: "var(--segment-active-shadow)",
                  }
                : undefined
            }
          >
            <span>{opt.label}</span>
            {typeof opt.badge === "number" && (
              <span
                className="inline-flex min-w-[20px] items-center justify-center rounded-full px-1.5 py-0.5 text-[11px] font-bold"
                style={{
                  background: active
                    ? "var(--accent-emerald-soft)"
                    : "var(--segment-track-bg)",
                  color: active ? "var(--accent-emerald)" : "var(--text-secondary)",
                }}
              >
                {opt.badge}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
