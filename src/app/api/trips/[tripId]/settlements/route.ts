import { handleApiError, ok, parseBody } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { readDbAsync, withDbAsync } from "@/lib/store";
import { settlementInputSchema } from "@/lib/validations/schemas";
import { getTripAccess } from "@/lib/services/trip.service";
import { recordSettlement } from "@/lib/services/settlement.service";
import { sendPushToUsers } from "@/lib/push";

type Ctx = { params: Promise<{ tripId: string }> };

export async function GET(_req: Request, ctx: Ctx) {
  try {
    const user = await requireUser();
    const { tripId } = await ctx.params;
    const db = await readDbAsync(user.id);
    getTripAccess(db, tripId, user.id);
    const list = db.settlements.filter((s) => s.tripId === tripId).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return ok(list);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: Request, ctx: Ctx) {
  try {
    const user = await requireUser();
    const { tripId } = await ctx.params;
    const input = settlementInputSchema.parse(await parseBody(req));
    const res = await withDbAsync(user.id, (db) => {
      const { trip, member } = getTripAccess(db, tripId, user.id);
      const settlement = recordSettlement(db, trip, member, input);
      const receiver = db.members.find((m) => m.id === settlement.toMemberId);
      const sender = db.members.find((m) => m.id === settlement.fromMemberId);
      return {
        settlement,
        receiverUserId: receiver?.userId ?? null,
        senderName: sender?.displayName ?? member.displayName,
        tripName: trip.name,
      };
    });
    if (res.receiverUserId) {
      await sendPushToUsers(
        [res.receiverUserId],
        {
          title: "💸 Ka-ching? Check your UPI!",
          body: `${res.senderName} says they paid you for ${res.tripName}. Tap to confirm!`,
          url: `/trips/${tripId}?tab=settle`,
        },
        "tripUpdates",
      ).catch(() => {});
    }
    return ok(res.settlement, "Payment recorded. Waiting for the receiver to confirm.", undefined, 201);
  } catch (err) {
    return handleApiError(err);
  }
}
