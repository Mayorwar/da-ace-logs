import { UserRole } from "@prisma/client";
import { withDynamicApiHandler, jsonOk } from "@/lib/http";
import { rateLimiter, RATE_LIMITS } from "@/lib/rate-limit";
import { requireRole } from "@/modules/auth";
import { fuelService, revertFuelSchema } from "@/modules/fuel";

export const POST = withDynamicApiHandler<{ id: string }>(
  async (req, params, ctx) => {
    const { user } = await requireRole(UserRole.SUPER_ADMIN);
    rateLimiter.enforce(`write:${user.id}`, RATE_LIMITS.write);

    let input: { note?: string } = {};
    try {
      const raw = await req.json();
      const parsed = revertFuelSchema.safeParse(raw);
      if (parsed.success) input = parsed.data;
    } catch {
      // Optional JSON body
    }

    const entry = await fuelService.revertEntry(user, params.id, input);
    return jsonOk(
      {
        entry,
        message: `Fuel for ${entry.displayDate} reverted to ${entry.formattedAmount} (new append-only entry recorded).`,
      },
      201,
      ctx.requestId
    );
  }
);
