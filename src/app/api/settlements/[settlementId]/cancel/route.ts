import { handleApiError, ok } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { withDbAsync } from "@/lib/store";
import { settlementForUser, cancelSettlement } from "@/lib/services/settlement.service";

type Ctx = { params: Promise<{ settlementId: string }> };

export async function POST(_req: Request, ctx: Ctx) {
  try {
    const user = await requireUser();
    const { settlementId } = await ctx.params;
    const settlement = await withDbAsync(user.id, (db) => {
      const { settlement: record, trip, member } = settlementForUser(db, settlementId, user);
      return cancelSettlement(db, trip, member, record);
    });
    return ok(settlement, "Payment cancelled.");
  } catch (err) {
    return handleApiError(err);
  }
}
