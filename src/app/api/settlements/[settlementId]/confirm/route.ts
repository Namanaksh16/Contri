import { handleApiError, ok } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { withDbAsync } from "@/lib/store";
import { settlementForUser, confirmSettlement } from "@/lib/services/settlement.service";
import { getTripDetail } from "@/lib/services/trip.service";

type Ctx = { params: Promise<{ settlementId: string }> };

export async function POST(_req: Request, ctx: Ctx) {
  try {
    const user = await requireUser();
    const { settlementId } = await ctx.params;
    const detail = await withDbAsync(user.id, (db) => {
      const { settlement, trip, member } = settlementForUser(db, settlementId, user);
      confirmSettlement(db, trip, member, settlement);
      return getTripDetail(db, trip.id, user.id);
    });
    return ok(detail, "Payment confirmed. One less awkward conversation!");
  } catch (err) {
    return handleApiError(err);
  }
}
