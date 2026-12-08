import { UserRole } from "@prisma/client";
import { withApiHandler, jsonOk } from "@/lib/http";
import { requireRole } from "@/modules/auth";
import { logsService } from "@/modules/logs";

export const GET = withApiHandler(async (_req, ctx) => {
  const { user } = await requireRole(UserRole.REALTOR);
  const result = await logsService.getTodayLogForRealtor(user);
  return jsonOk(
    {
      today: {
        isoDate: result.today.isoDate,
        dayOfWeek: result.today.dayOfWeek,
        displayDate: result.today.displayDate,
      },
      log: result.log,
    },
    200,
    ctx.requestId
  );
});
