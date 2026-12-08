import React from "react";
import { UserRole } from "@prisma/client";
import { requireRole } from "@/modules/auth";
import { fuelService } from "@/modules/fuel";
import { getLagosDateInfo } from "@/lib/time";
import { AdminFuelManager } from "@/components/admin/AdminFuelManager";

export const dynamic = "force-dynamic";

export default async function AdminFuelPage() {
  const { user } = await requireRole(UserRole.SUPER_ADMIN);
  const lagos = getLagosDateInfo();

  const overview = await fuelService.getOverview(user).catch(() => ({
    today: {
      isoDate: lagos.isoDate,
      dayOfWeek: lagos.dayOfWeek,
      displayDate: lagos.displayDate,
    },
    totals: {
      todayKobo: 0,
      weekKobo: 0,
      monthKobo: 0,
      totalEntries: 0,
    },
    recentDailyTotals: [],
  }));

  return <AdminFuelManager initialOverview={overview} />;
}
