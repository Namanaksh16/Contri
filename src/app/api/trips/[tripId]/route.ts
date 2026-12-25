import { handleApiError, ok, parseBody } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { readDbAsync, withDbAsync } from "@/lib/store";
import { tripUpdateSchema } from "@/lib/validations/schemas";
import { applyTripUpdate, getTripAccess, getTripDetail, requireManager, requireOwner } from "@/lib/services/trip.service";

type Ctx = { params: Promise<{ tripId: string }> };

export async function GET(_req: Request, ctx: Ctx) {
  try {
    const user = await requireUser();
    const { tripId } = await ctx.params;
    const db = await readDbAsync(user.id);
    return ok(getTripDetail(db, tripId, user.id));
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(req: Request, ctx: Ctx) {
  try {
    const user = await requireUser();
    const { tripId } = await ctx.params;
    const input = tripUpdateSchema.parse(await parseBody(req));
    const detail = await withDbAsync(user.id, (db) => {
      const { trip, member } = getTripAccess(db, tripId, user.id);
      requireManager(member, "Only trip owners and admins can edit trip details.");
      applyTripUpdate(db, trip, input, member.id);
      return getTripDetail(db, trip.id, user.id);
    });
    return ok(detail, "Trip updated.");
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(_req: Request, ctx: Ctx) {
  try {
    const user = await requireUser();
    const { tripId } = await ctx.params;
    await withDbAsync(user.id, (db) => {
      const { trip, member } = getTripAccess(db, tripId, user.id);
      requireOwner(member, "Only the trip owner can delete this trip.");
      const id = trip.id;
      db.trips = db.trips.filter((t) => t.id !== id);
      db.members = db.members.filter((m) => m.tripId !== id);
      db.expenses = db.expenses.filter((e) => e.tripId !== id);
      db.settlements = db.settlements.filter((s) => s.tripId !== id);
      db.activities = db.activities.filter((a) => a.tripId !== id);
      db.games = db.games.filter((g) => g.tripId !== id);
      db.reminders = db.reminders.filter((r) => r.tripId !== id);
      db.notifications = db.notifications.filter((n) => n.tripId !== id);
    });
    return ok({ deleted: true }, "Trip deleted.");
  } catch (err) {
    return handleApiError(err);
  }
}
