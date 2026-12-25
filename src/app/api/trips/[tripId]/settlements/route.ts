import { handleApiError, ok, parseBody } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { readDbAsync, withDbAsync } from "@/lib/store";
import { settlementInputSchema } from "@/lib/validations/schemas";
import { getTripAccess } from "@/lib/services/trip.service";
import { recordSettlement } from "@/lib/services/settlement.service";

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
    const settlement = await withDbAsync(user.id, (db) => {
      const { trip, member } = getTripAccess(db, tripId, user.id);
      return recordSettlement(db, trip, member, input);
    });
    return ok(settlement, "Payment recorded. Waiting for the receiver to confirm.", undefined, 201);
  } catch (err) {
    return handleApiError(err);
  }
}
