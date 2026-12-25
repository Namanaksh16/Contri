import { ApiError, handleApiError, ok, parseBody } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { withDbAsync } from "@/lib/store";
import { z } from "zod";
import { getTripAccess, requireManager } from "@/lib/services/trip.service";
import { addActivity } from "@/lib/services/activity.service";

type Ctx = { params: Promise<{ tripId: string; memberId: string }> };

const patchSchema = z.object({
  displayName: z.string().trim().min(1).max(40).optional(),
  emoji: z.string().max(8).optional(),
  role: z.enum(["admin", "member", "viewer"]).optional(),
  status: z.enum(["active", "inactive"]).optional(),
});

export async function PATCH(req: Request, ctx: Ctx) {
  try {
    const user = await requireUser();
    const { tripId, memberId } = await ctx.params;
    const input = patchSchema.parse(await parseBody(req));
    const member = await withDbAsync(user.id, (db) => {
      const { trip, member: actor } = getTripAccess(db, tripId, user.id);
      const target = db.members.find((m) => m.id === memberId && m.tripId === tripId);
      if (!target) throw new ApiError("NOT_FOUND", "Member not found.", 404);
      const isSelf = target.id === actor.id;
      if (!isSelf) requireManager(actor);
      if (input.role && input.role !== target.role) {
        if (actor.role !== "owner") throw new ApiError("FORBIDDEN", "Only the trip owner can change roles.", 403);
        if (target.role === "owner") throw new ApiError("FORBIDDEN", "Transfer ownership instead of changing the owner role.", 403);
      }
      if (target.role === "owner" && input.status === "inactive") {
        throw new ApiError("FORBIDDEN", "The owner cannot leave without transferring ownership.", 403);
      }
      const wasInactive = target.status === "inactive";
      if (input.displayName !== undefined) target.displayName = input.displayName;
      if (input.emoji !== undefined) target.emoji = input.emoji;
      if (input.role !== undefined) target.role = input.role;
      if (input.status !== undefined) target.status = input.status;
      if (wasInactive && target.status === "active") {
        addActivity(db, trip.id, "member_joined", actor.id, `reactivated ${target.displayName}`, "🫂");
      }
      return target;
    });
    return ok(member, "Member updated.");
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(_req: Request, ctx: Ctx) {
  try {
    const user = await requireUser();
    const { tripId, memberId } = await ctx.params;
    await withDbAsync(user.id, (db) => {
      const { trip, member: actor } = getTripAccess(db, tripId, user.id);
      const target = db.members.find((m) => m.id === memberId && m.tripId === tripId);
      if (!target) throw new ApiError("NOT_FOUND", "Member not found.", 404);
      if (target.id !== actor.id) requireManager(actor);
      if (target.role === "owner") throw new ApiError("FORBIDDEN", "The owner cannot be removed.", 403);
      // Members with financial history are deactivated, never deleted.
      target.status = "inactive";
      addActivity(db, trip.id, "member_left", actor.id, `removed ${target.displayName} from the trip (history kept)`, "👋");
      trip.updatedAt = new Date().toISOString();
    });
    return ok({ removed: true }, "Member removed. Past expenses and balances are kept.");
  } catch (err) {
    return handleApiError(err);
  }
}
