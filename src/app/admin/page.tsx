import React from "react";
import { UserRole } from "@prisma/client";
import { requireRole } from "@/modules/auth";
import { adminLogsService } from "@/modules/logs";
import { AdminDashboardClient } from "@/components/admin/AdminDashboardClient";

export const dynamic = "force-dynamic";

export default async function AdminDashboardPage() {
  const { user } = await requireRole(UserRole.SUPER_ADMIN);
  const initialData = await adminLogsService.getDashboard(user).catch(() => null);

  return <AdminDashboardClient initialData={initialData} />;
}
