import React from "react";

/**
 * Fixed ambient gradient backdrop with soft blurred emerald, gold, and sky-blue blobs.
 */
export function AmbientBackground() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 -z-10 overflow-hidden"
    >
      {/* Emerald primary glow (top-left) */}
      <div
        className="absolute -left-24 -top-24 h-[26rem] w-[26rem] rounded-full opacity-90 blur-[110px]"
        style={{ background: "var(--accent-emerald-soft)" }}
      />
      {/* Gold warm accent glow (top-right / center-right) */}
      <div
        className="absolute -right-20 top-1/4 h-[24rem] w-[24rem] rounded-full opacity-85 blur-[115px]"
        style={{ background: "var(--accent-gold-soft)" }}
      />
      {/* Sky-blue secondary glow (bottom-left / center) */}
      <div
        className="absolute -bottom-28 left-1/4 h-[25rem] w-[25rem] rounded-full opacity-80 blur-[120px]"
        style={{ background: "var(--accent-sky-soft)" }}
      />
    </div>
  );
}
