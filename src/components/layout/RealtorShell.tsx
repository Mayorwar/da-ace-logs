"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ClipboardEdit, History, Building2 } from "lucide-react";
import { LogoutButton } from "./LogoutButton";

interface RealtorShellProps {
  userName: string;
  children: React.ReactNode;
}

const REALTOR_TABS = [
  { href: "/realtor", label: "Daily log", icon: ClipboardEdit, exact: true },
  { href: "/realtor/history", label: "My history", icon: History, exact: false },
];

export function RealtorShell({ userName, children }: RealtorShellProps) {
  const pathname = usePathname();

  return (
    <div className="min-h-screen safe-pb-nav">
      <header className="sticky top-0 z-30 px-4 pt-3">
        <div className="glass-surface mx-auto flex max-w-2xl items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl"
              style={{ background: "var(--button-primary-bg)" }}
            >
              <Building2 className="h-5 w-5 text-white" />
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-[var(--text-primary)]">
                Da Ace Cribs Logs
              </p>
              <p className="truncate text-xs text-[var(--text-secondary)]">
                {userName} · Realtor
              </p>
            </div>
          </div>
          <LogoutButton compact />
        </div>
      </header>

      <main className="mx-auto w-full max-w-2xl px-4 py-6">{children}</main>

      {/* Mobile-first bottom tabs: Daily log & My history */}
      <nav
        aria-label="Realtor navigation"
        className="fixed inset-x-0 bottom-0 z-40 px-4 pt-2 safe-bottom-bar"
      >
        <div className="glass-surface-strong mx-auto grid max-w-md grid-cols-2 gap-2 p-1.5">
          {REALTOR_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = tab.exact
              ? pathname === tab.href
              : pathname.startsWith(tab.href);

            return (
              <Link
                key={tab.href}
                href={tab.href}
                className={`flex min-h-[48px] items-center justify-center gap-2 rounded-full px-4 py-2 text-sm font-semibold transition-all duration-250 ${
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
                <Icon
                  className="h-4 w-4"
                  style={active ? { color: "var(--accent-emerald)" } : undefined}
                />
                <span>{tab.label}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
