import { ApiError, handleApiError, ok, parseBody } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { AVATAR_EMOJIS, MEMBER_COLORS } from "@/lib/constants/categories";
import { verifyInviteToken } from "@/lib/invite";
import { addActivity } from "@/lib/services/activity.service";
import { refreshAchievements } from "@/lib/services/achievement.service";
import { newId, nowIso, withDb } from "@/lib/store";
import { isSupabaseEnabled } from "@/lib/supabase/config";
import { z } from "zod";

type Ctx = { params: Promise<{ tripId: string }> };

const joinSchema = z.object({
  token: z.string().min(1),
});

export async function POST(req: Request, ctx: Ctx) {
  try {
    const user = await requireUser();
    const { tripId } = await ctx.params;
    const { token } = joinSchema.parse(await parseBody(req));

    if (!verifyInviteToken(tripId, token)) {
      throw new ApiError("INVALID_INVITE", "This invite link is invalid or expired.", 403);
    }

    if (isSupabaseEnabled()) {
      const { createSupabaseAdminClient } = await import("@/lib/supabase/admin");
      const admin = createSupabaseAdminClient();

      const { data: trip, error: tripErr } = await admin
        .from("trips")
        .select("id")
        .eq("id", tripId)
        .maybeSingle();
      if (tripErr) throw new Error(tripErr.message);
      if (!trip) throw new ApiError("NOT_FOUND", "Trip not found.", 404);

      const { data: existing } = await admin
        .from("trip_members")
        .select("*")
        .eq("trip_id", tripId)
        .eq("user_id", user.id)
        .maybeSingle();

      if (existing) {
        if (existing.membership_status === "inactive") {
          const { data: updated, error: updErr } = await admin
            .from("trip_members")
            .update({ membership_status: "active" })
            .eq("id", existing.id)
            .select("*")
            .single();
          if (updErr) throw new Error(updErr.message);
          await admin.from("activities").insert({
            id: newId(),
            trip_id: tripId,
            actor_id: existing.id,
            activity_type: "member_joined",
            metadata: { text: "rejoined the trip", emoji: "🫂" },
          });
          return ok({ tripId, member: updated, alreadyMember: false }, "Rejoined the trip!");
        }
        return ok({ tripId, member: existing, alreadyMember: true }, "You are already in this trip.");
      }

      const { count } = await admin
        .from("trip_members")
        .select("id", { count: "exact", head: true })
        .eq("trip_id", tripId)
        .eq("membership_status", "active");
      const activeCount = count ?? 0;
      if (activeCount >= 50) {
        throw new ApiError("MEMBER_LIMIT", "This trip already has the maximum of 50 active members.", 422);
      }

      const memberId = newId();
      const { data: inserted, error: insErr } = await admin
        .from("trip_members")
        .insert({
          id: memberId,
          trip_id: tripId,
          user_id: user.id,
          display_name: user.fullName,
          avatar_color: user.avatarColor || MEMBER_COLORS[activeCount % MEMBER_COLORS.length],
          emoji: user.favoriteEmoji || AVATAR_EMOJIS[activeCount % AVATAR_EMOJIS.length],
          role: "member",
          membership_status: "active",
          guest_status: false,
          joined_at: nowIso(),
        })
        .select("*")
        .single();
      if (insErr) throw new Error(insErr.message);

      await admin.from("activities").insert({
        id: newId(),
        trip_id: tripId,
        actor_id: memberId,
        activity_type: "member_joined",
        metadata: { text: "joined via invite link", emoji: "🫂" },
      });
      await admin.from("trips").update({ updated_at: nowIso() }).eq("id", tripId);

      return ok({ tripId, member: inserted, alreadyMember: false }, "Joined the trip!");
    }

    const result = withDb((db) => {
      const trip = db.trips.find((t) => t.id === tripId);
      if (!trip) throw new ApiError("NOT_FOUND", "Trip not found.", 404);

      const existing = db.members.find((m) => m.tripId === tripId && m.userId === user.id);
      if (existing) {
        if (existing.status === "inactive") {
          existing.status = "active";
          addActivity(db, tripId, "member_joined", existing.id, "rejoined the trip", "🫂");
          trip.updatedAt = nowIso();
          return { tripId, member: existing, alreadyMember: false };
        }
        return { tripId, member: existing, alreadyMember: true };
      }

      const activeCount = db.members.filter((m) => m.tripId === tripId && m.status === "active").length;
      if (activeCount >= 50) {
        throw new ApiError("MEMBER_LIMIT", "This trip already has the maximum of 50 active members.", 422);
      }

      const member = {
        id: newId(),
        tripId,
        userId: user.id,
        displayName: user.fullName,
        avatarColor: user.avatarColor || MEMBER_COLORS[activeCount % MEMBER_COLORS.length],
        emoji: user.favoriteEmoji || AVATAR_EMOJIS[activeCount % AVATAR_EMOJIS.length],
        role: "member" as const,
        status: "active" as const,
        isGuest: false,
        joinedAt: nowIso(),
      };
      db.members.push(member);
      addActivity(db, tripId, "member_joined", member.id, "joined via invite link", "🫂");
      trip.updatedAt = nowIso();
      refreshAchievements(db, user.id);
      return { tripId, member, alreadyMember: false };
    });

    return ok(result, result.alreadyMember ? "You are already in this trip." : "Joined the trip!");
  } catch (err) {
    return handleApiError(err);
  }
}
