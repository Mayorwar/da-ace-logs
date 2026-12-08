import React from "react";
import { UserRole } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { AdminLogsManager } from "@/components/admin/AdminLogsManager";

export const dynamic = "force-dynamic";

export default async function AdminLogsPage() {
  const realtors = await prisma.user
    .findMany({
      where: { role: UserRole.REALTOR },
      orderBy: { name: "asc" },
      select: { id: true, name: true, email: true },
    })
    .catch(() => []);

  return <AdminLogsManager realtors={realtors} />;
}
