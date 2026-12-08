"use client";

import React from "react";
import { Loader2 } from "lucide-react";

type Variant = "primary" | "secondary" | "danger" | "ghost";
type Size = "sm" | "md" | "lg";

interface GlassButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
  fullWidth?: boolean;
}

const SIZE_CLASSES: Record<Size, string> = {
  sm: "min-h-[38px] px-4 py-1.5 text-xs font-semibold",
  md: "min-h-[48px] px-5 py-2.5 text-sm font-semibold",
  lg: "min-h-[52px] px-6 py-3 text-base font-semibold",
};

export function GlassButton({
  children,
  variant = "primary",
  size = "md",
  loading = false,
  fullWidth = false,
  disabled,
  className = "",
  type = "button",
  ...rest
}: GlassButtonProps) {
  const variantClass =
    variant === "primary"
      ? "glass-btn-primary"
      : variant === "secondary"
        ? "glass-btn-secondary"
        : variant === "danger"
          ? "rounded-full border border-red-500/30 bg-red-600/15 text-red-700 dark:text-red-300 hover:bg-red-600/25 transition-all duration-250"
          : "rounded-full text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-white/20 transition-all duration-250";

  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={`inline-flex items-center justify-center gap-2 select-none disabled:opacity-55 disabled:cursor-not-allowed ${SIZE_CLASSES[size]} ${variantClass} ${fullWidth ? "w-full" : ""} ${className}`}
      {...rest}
    >
      {loading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
      {children}
    </button>
  );
}
