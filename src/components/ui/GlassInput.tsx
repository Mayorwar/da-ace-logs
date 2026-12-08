"use client";

import React, { useId } from "react";

interface GlassInputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label: string;
  error?: string;
  hint?: string;
  rightSlot?: React.ReactNode;
}

export const GlassInput = React.forwardRef<HTMLInputElement, GlassInputProps>(
  function GlassInput(
    { label, error, hint, rightSlot, className = "", id, ...rest },
    ref
  ) {
    const autoId = useId();
    const inputId = id ?? autoId;

    return (
      <div className="w-full">
        <label htmlFor={inputId} className="glass-label">
          {label}
        </label>
        <div className="relative">
          <input
            ref={ref}
            id={inputId}
            aria-invalid={error ? "true" : undefined}
            className={`glass-input w-full min-h-[48px] px-4 py-3 text-[15px] ${rightSlot ? "pr-12" : ""} ${
              error ? "!border-red-500/70" : ""
            } ${className}`}
            {...rest}
          />
          {rightSlot && (
            <div className="absolute right-3 top-1/2 -translate-y-1/2">
              {rightSlot}
            </div>
          )}
        </div>
        {error ? (
          <p className="mt-1.5 text-xs font-medium text-red-600 dark:text-red-400">
            {error}
          </p>
        ) : hint ? (
          <p className="mt-1.5 text-xs text-[var(--text-muted)]">{hint}</p>
        ) : null}
      </div>
    );
  }
);
