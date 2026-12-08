import React from "react";
import { getLagosDateInfo } from "@/lib/time";
import { DailyLogWorkspace } from "@/components/realtor/DailyLogWorkspace";

export const dynamic = "force-dynamic";

export default function RealtorDailyLogPage() {
  const lagos = getLagosDateInfo();

  return (
    <DailyLogWorkspace
      initialToday={{
        isoDate: lagos.isoDate,
        dayOfWeek: lagos.dayOfWeek,
        displayDate: lagos.displayDate,
      }}
    />
  );
}
