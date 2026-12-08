import React from "react";
import { redirect } from "next/navigation";
import { UserRole, UserStatus } from "@prisma/client";
import { getCurrentUser } from "@/modules/auth";
import { prisma } from "@/lib/prisma";
import { AdminShell } from "@/components/layout/AdminShell";

export const dynamic = "force-dynamic";

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login");
  }
  if (user.role !== UserRole.SUPER_ADMIN) {
    redirect("/realtor");
  }

  let pendingCount = 0;
  try {
    pendingCount = await prisma.user.count({
      where: { role: UserRole.REALTOR, status: UserStatus.PENDING },
    });
  } catch {
    pendingCount = 0;
  }

  return (
    <AdminShell userName={user.name} pendingCount={pendingCount}>
      {children}
    </AdminShell>
  );
}
