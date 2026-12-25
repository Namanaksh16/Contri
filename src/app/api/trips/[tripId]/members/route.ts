import { handleApiError, ok, parseBody } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { readDbAsync, withDbAsync } from "@/lib/store";
import { memberInputSchema } from "@/lib/validations/schemas";
import { getTripAccess, requireManager } from "@/lib/services/trip.service";
import { addMemberRecord } from "@/lib/services/trip.service";
import { refreshAchievements } from "@/lib/services/achievement.service";

type Ctx = { params: Promise<{ tripId: string }> };

export async function GET(_req: Request, ctx: Ctx) {
  try {
    const user = await requireUser();
    const { tripId } = await ctx.params;
    const db = await readDbAsync(user.id);
    getTripAccess(db, tripId, user.id);
    return ok(db.members.filter((m) => m.tripId === tripId));
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: Request, ctx: Ctx) {
  try {
    const user = await requireUser();
    const { tripId } = await ctx.params;
    const input = memberInputSchema.parse(await parseBody(req));
    const members = await withDbAsync(user.id, (db) => {
      const { trip, member } = getTripAccess(db, tripId, user.id);
      requireManager(member, "Only trip owners and admins can add members.");
      const created = addMemberRecord(db, trip, input, member);
      refreshAchievements(db, user.id);
      return { created, all: db.members.filter((m) => m.tripId === tripId) };
    });
    return ok(members, "The squad just got bigger!", undefined, 201);
  } catch (err) {
    return handleApiError(err);
  }
}
