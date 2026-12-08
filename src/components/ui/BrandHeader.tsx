import React from "react";
import { Building2 } from "lucide-react";

export function BrandHeader({ subtitle }: { subtitle?: string }) {
  return (
    <div className="flex flex-col items-center text-center">
      <div
        className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl shadow-lg"
        style={{ background: "var(--button-primary-bg)" }}
      >
        <Building2 className="h-7 w-7 text-white" aria-hidden="true" />
      </div>
      <div className="inline-flex items-center gap-2">
        <h1 className="text-2xl font-extrabold tracking-tight text-[var(--text-primary)]">
          Da Ace Cribs
        </h1>
        <span
          className="rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-widest"
          style={{
            background: "var(--accent-gold-soft)",
            color: "var(--accent-gold)",
          }}
        >
          Logs
        </span>
      </div>
      {subtitle && (
        <p className="mt-1.5 max-w-sm text-sm text-[var(--text-secondary)]">
          {subtitle}
        </p>
      )}
    </div>
  );
}
