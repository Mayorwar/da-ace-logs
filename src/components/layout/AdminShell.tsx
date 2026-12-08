"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  ClipboardList,
  Fuel,
  FileText,
  Users,
  Building2,
} from "lucide-react";
import {
  AdminRealtimeProvider,
  LiveStatusPill,
  useAdminRealtime,
} from "@/components/admin/AdminRealtimeProvider";
import { LogoutButton } from "./LogoutButton";

interface AdminShellProps {
  userName: string;
  pendingCount?: number;
  children: React.ReactNode;
}

const ADMIN_NAV = [
  { href: "/admin", label: "Dashboard", icon: LayoutDashboard, exact: true },
  { href: "/admin/logs", label: "Logs", icon: ClipboardList, exact: false },
  { href: "/admin/fuel", label: "Fuel", icon: Fuel, exact: false },
  { href: "/admin/reports", label: "Reports", icon: FileText, exact: false },
  { href: "/admin/realtors", label: "Realtors", icon: Users, exact: false },
];

function AdminShellInner({
  userName,
  children,
}: {
  userName: string;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const { pendingCount } = useAdminRealtime([], () => undefined);

  return (
    <div className="min-h-screen safe-pb-nav md:pb-10">
      <header className="sticky top-0 z-30 px-4 pt-3">
        <div className="glass-surface mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3">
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
                {userName} · Super Admin
              </p>
            </div>
          </div>

          {/* Desktop segmented pill navigation */}
          <nav
            aria-label="Super Admin navigation"
            className="glass-pill hidden items-center gap-1 p-1 md:inline-flex"
          >
            {ADMIN_NAV.map((item) => {
              const Icon = item.icon;
              const active = item.exact
                ? pathname === item.href
                : pathname.startsWith(item.href);

              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex min-h-[38px] items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all duration-250 ${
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
                    className="h-3.5 w-3.5"
                    style={
                      active ? { color: "var(--accent-emerald)" } : undefined
                    }
                  />
                  <span>{item.label}</span>
                  {item.href === "/admin/realtors" && pendingCount > 0 && (
                    <span
                      className="rounded-full px-1.5 py-0.5 text-[10px] font-bold"
                      style={{
                        background: "var(--accent-gold-soft)",
                        color: "var(--accent-gold)",
                      }}
                    >
                      {pendingCount}
                    </span>
                  )}
                </Link>
              );
            })}
          </nav>

          <div className="flex items-center gap-2">
            <LiveStatusPill />
            <LogoutButton />
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl px-4 py-6">{children}</main>

      {/* Mobile bottom bar for Super Admin */}
      <nav
        aria-label="Mobile Super Admin navigation"
        className="fixed inset-x-0 bottom-0 z-40 px-3 pt-2 safe-bottom-bar md:hidden"
      >
        <div className="glass-surface-strong mx-auto grid max-w-lg grid-cols-5 gap-1 p-1.5">
          {ADMIN_NAV.map((item) => {
            const Icon = item.icon;
            const active = item.exact
              ? pathname === item.href
              : pathname.startsWith(item.href);

            return (
              <Link
                key={item.href}
                href={item.href}
                className={`relative flex min-h-[48px] flex-col items-center justify-center gap-0.5 rounded-2xl px-1 py-1 text-[10px] font-semibold transition-all duration-250 ${
                  active
                    ? "text-[var(--text-primary)]"
                    : "text-[var(--text-secondary)]"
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
                  style={
                    active ? { color: "var(--accent-emerald)" } : undefined
                  }
                />
                <span className="truncate">{item.label}</span>
                {item.href === "/admin/realtors" && pendingCount > 0 && (
                  <span
                    className="absolute right-2 top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full px-1 text-[9px] font-bold"
                    style={{
                      background: "var(--accent-gold)",
                      color: "#fff",
                    }}
                  >
                    {pendingCount}
                  </span>
                )}
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}

export function AdminShell({
  userName,
  pendingCount = 0,
  children,
}: AdminShellProps) {
  return (
    <AdminRealtimeProvider initialPendingCount={pendingCount}>
      <AdminShellInner userName={userName}>{children}</AdminShellInner>
    </AdminRealtimeProvider>
  );
}
