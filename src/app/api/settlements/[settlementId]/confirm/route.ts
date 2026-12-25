import { handleApiError, ok } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { withDbAsync } from "@/lib/store";
import { settlementForUser, confirmSettlement } from "@/lib/services/settlement.service";
import { getTripDetail } from "@/lib/services/trip.service";
import { sendPushToUsers } from "@/lib/push";

type Ctx = { params: Promise<{ settlementId: string }> };

export async function POST(_req: Request, ctx: Ctx) {
  try {
    const user = await requireUser();
    const { settlementId } = await ctx.params;
    const res = await withDbAsync(user.id, (db) => {
      const { settlement, trip, member } = settlementForUser(db, settlementId, user);
      confirmSettlement(db, trip, member, settlement);
      const sender = db.members.find((m) => m.id === settlement.fromMemberId);
      const receiver = db.members.find((m) => m.id === settlement.toMemberId);
      return {
        detail: getTripDetail(db, trip.id, user.id),
        senderUserId: sender?.userId ?? null,
        receiverName: receiver?.displayName ?? member.displayName,
        tripName: trip.name,
        tripId: trip.id,
      };
    });
    if (res.senderUserId) {
      await sendPushToUsers(
        [res.senderUserId],
        {
          title: "🎉 Hisab cleared!",
          body: `${res.receiverName} confirmed your payment on ${res.tripName}. Zero drama unlocked!`,
          url: `/trips/${res.tripId}?tab=settle`,
        },
        "tripUpdates",
      ).catch(() => {});
    }
    return ok(res.detail, "Payment confirmed. One less awkward conversation!");
  } catch (err) {
    return handleApiError(err);
  }
}
