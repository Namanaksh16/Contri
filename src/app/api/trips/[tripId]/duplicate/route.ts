import { handleApiError, ok } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { newId, nowIso, withDbAsync } from "@/lib/store";
import { getTripDetail, getTripAccess, requireManager } from "@/lib/services/trip.service";
import type { TripRecord } from "@/types";

type Ctx = { params: Promise<{ tripId: string }> };

export async function POST(_req: Request, ctx: Ctx) {
  try {
    const user = await requireUser();
    const { tripId } = await ctx.params;
    const detail = await withDbAsync(user.id, (db) => {
      const { trip, member } = getTripAccess(db, tripId, user.id);
      requireManager(member, "Only trip owners and admins can duplicate a trip.");
      const now = nowIso();
      const copy: TripRecord = {
        ...trip,
        id: newId(),
        name: `${trip.name.replace(/ Copy$/, "")} Copy`,
        status: "upcoming",
        isArchived: false,
        isPinned: false,
        ownerId: user.id,
        settings: { ...trip.settings },
        createdAt: now,
        updatedAt: now,
      };
      db.trips.push(copy);
      for (const m of db.members.filter((x) => x.tripId === trip.id && x.status === "active")) {
        db.members.push({
          ...m,
          id: newId(),
          tripId: copy.id,
          userId: m.userId === user.id ? user.id : null,
          isGuest: m.userId !== user.id,
          joinedAt: now,
        });
      }
      return getTripDetail(db, copy.id, user.id);
    });
    return ok(detail, "Trip duplicated. Same chaos, fresh accounts.", undefined, 201);
  } catch (err) {
    return handleApiError(err);
  }
}
