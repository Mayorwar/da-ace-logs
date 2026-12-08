"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { LogOut } from "lucide-react";
import { GlassButton, useToast } from "@/components/ui";

export function LogoutButton({ compact = false }: { compact?: boolean }) {
  const router = useRouter();
  const { showToast } = useToast();
  const [loading, setLoading] = useState(false);

  async function handleLogout() {
    setLoading(true);
    try {
      await fetch("/api/v1/auth/logout", { method: "POST" });
      showToast("Signed out safely.", "info");
      router.push("/login");
      router.refresh();
    } finally {
      setLoading(false);
    }
  }

  return (
    <GlassButton
      variant="secondary"
      size="sm"
      loading={loading}
      onClick={handleLogout}
      aria-label="Sign out"
    >
      <LogOut className="h-4 w-4" />
      {!compact && <span>Log out</span>}
    </GlassButton>
  );
}
