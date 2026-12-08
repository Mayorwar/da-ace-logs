import React from "react";
import { UserRole } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getLagosDateInfo } from "@/lib/time";
import { AdminReportsManager } from "@/components/admin/AdminReportsManager";

export const dynamic = "force-dynamic";

export default async function AdminReportsPage() {
  const lagos = getLagosDateInfo();
  const realtors = await prisma.user
    .findMany({
      where: { role: UserRole.REALTOR },
      orderBy: { name: "asc" },
      select: { id: true, name: true, email: true },
    })
    .catch(() => []);

  return <AdminReportsManager realtors={realtors} todayIso={lagos.isoDate} />;
}
