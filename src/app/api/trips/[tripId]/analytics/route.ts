import { handleApiError, ok } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { readDbAsync } from "@/lib/store";
import { getTripDetail } from "@/lib/services/trip.service";
import { buildAnalytics } from "@/lib/analytics";

type Ctx = { params: Promise<{ tripId: string }> };

export async function GET(_req: Request, ctx: Ctx) {
  try {
    const user = await requireUser();
    const { tripId } = await ctx.params;
    const detail = getTripDetail(await readDbAsync(user.id), tripId, user.id);
    return ok(buildAnalytics(detail));
  } catch (err) {
    return handleApiError(err);
  }
}
