import { handleApiError, ok, parseBody } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { z } from "zod";
import { withDbAsync } from "@/lib/store";
import { getTripDetail, getTripAccess, requireManager } from "@/lib/services/trip.service";
import { addActivity } from "@/lib/services/activity.service";

type Ctx = { params: Promise<{ tripId: string }> };
const schema = z.object({ archived: z.boolean().optional() });

export async function POST(req: Request, ctx: Ctx) {
  try {
    const user = await requireUser();
    const { tripId } = await ctx.params;
    const input = schema.parse(await parseBody(req).catch(() => ({})));
    const detail = await withDbAsync(user.id, (db) => {
      const { trip, member } = getTripAccess(db, tripId, user.id);
      requireManager(member, "Only trip owners and admins can archive a trip.");
      trip.isArchived = input.archived ?? !trip.isArchived;
      trip.updatedAt = new Date().toISOString();
      addActivity(db, trip.id, trip.isArchived ? "trip_archived" : "trip_unarchived", member.id, trip.isArchived ? "archived the trip" : "unarchived the trip", "📦");
      return getTripDetail(db, trip.id, user.id);
    });
    return ok(detail, detail.trip.isArchived ? "Trip archived." : "Trip restored.");
  } catch (err) {
    return handleApiError(err);
  }
}
