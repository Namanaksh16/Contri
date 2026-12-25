import { handleApiError, ok } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { readDbAsync } from "@/lib/store";
import { getTripDetail } from "@/lib/services/trip.service";

type Ctx = { params: Promise<{ tripId: string }> };

export async function GET(req: Request, ctx: Ctx) {
  try {
    const user = await requireUser();
    const { tripId } = await ctx.params;
    const detail = getTripDetail(await readDbAsync(user.id), tripId, user.id);
    const url = new URL(req.url);
    const onlyMine = url.searchParams.get("onlyMine") === "true";
    const transfers = onlyMine
      ? detail.plan.transfers.filter((t) => t.fromMemberId === detail.currentMemberId || t.toMemberId === detail.currentMemberId)
      : detail.plan.transfers;
    return ok({
      transfers,
      algorithm: detail.plan.algorithm,
      isExactMinimum: detail.plan.isExactMinimum,
      beforeCount: detail.plan.beforeCount,
      afterCount: detail.plan.afterCount,
      savedCount: detail.plan.savedCount,
      totalTransferMinor: detail.plan.totalTransferMinor,
      currency: detail.trip.baseCurrency,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
