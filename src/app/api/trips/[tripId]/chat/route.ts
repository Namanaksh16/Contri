import { handleApiError, ok, parseBody } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { getTripAccess } from "@/lib/services/trip.service";
import { newId, nowIso, readDb, withDb } from "@/lib/store";
import { isSupabaseEnabled } from "@/lib/supabase/config";
import { chatMessageSchema } from "@/lib/validations/schemas";
import type { ChatMessageRecord } from "@/types";

type Ctx = { params: Promise<{ tripId: string }> };

export async function GET(_req: Request, ctx: Ctx) {
  try {
    const user = await requireUser();
    const { tripId } = await ctx.params;

    if (isSupabaseEnabled()) {
      const { createSupabaseAdminClient } = await import("@/lib/supabase/admin");
      const admin = createSupabaseAdminClient();
      const { data: member } = await admin
        .from("trip_members")
        .select("id")
        .eq("trip_id", tripId)
        .eq("user_id", user.id)
        .eq("membership_status", "active")
        .maybeSingle();
      if (!member) {
        const { ApiError } = await import("@/lib/api");
        throw new ApiError("FORBIDDEN", "You do not have access to this trip.", 403);
      }

      const { data: rows, error } = await admin
        .from("comments")
        .select("id, trip_id, author_member_id, content, created_at")
        .eq("trip_id", tripId)
        .is("expense_id", null)
        .is("deleted_at", null)
        .order("created_at", { ascending: true })
        .limit(150);
      if (error) throw new Error(error.message);

      const messages: ChatMessageRecord[] = (rows ?? []).map((r) => ({
        id: String(r.id),
        tripId: String(r.trip_id),
        authorMemberId: String(r.author_member_id),
        content: String(r.content),
        createdAt: String(r.created_at),
      }));
      return ok(messages);
    }

    const db = readDb();
    getTripAccess(db, tripId, user.id);
    const messages = (db.messages ?? [])
      .filter((m) => m.tripId === tripId)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .slice(-150);
    return ok(messages);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: Request, ctx: Ctx) {
  try {
    const user = await requireUser();
    const { tripId } = await ctx.params;
    const { content } = chatMessageSchema.parse(await parseBody(req));

    if (isSupabaseEnabled()) {
      const { createSupabaseAdminClient } = await import("@/lib/supabase/admin");
      const admin = createSupabaseAdminClient();
      const { data: member } = await admin
        .from("trip_members")
        .select("id")
        .eq("trip_id", tripId)
        .eq("user_id", user.id)
        .eq("membership_status", "active")
        .maybeSingle();
      if (!member) {
        const { ApiError } = await import("@/lib/api");
        throw new ApiError("FORBIDDEN", "You do not have access to this trip.", 403);
      }

      const message: ChatMessageRecord = {
        id: newId(),
        tripId,
        authorMemberId: String(member.id),
        content,
        createdAt: nowIso(),
      };
      const { error } = await admin.from("comments").insert({
        id: message.id,
        trip_id: tripId,
        expense_id: null,
        author_member_id: member.id,
        content: message.content,
        created_at: message.createdAt,
      });
      if (error) throw new Error(error.message);
      return ok(message, undefined, undefined, 201);
    }

    const message = withDb((db) => {
      const { member } = getTripAccess(db, tripId, user.id);
      const record: ChatMessageRecord = {
        id: newId(),
        tripId,
        authorMemberId: member.id,
        content,
        createdAt: nowIso(),
      };
      db.messages = db.messages ?? [];
      db.messages.push(record);
      return record;
    });
    return ok(message, undefined, undefined, 201);
  } catch (err) {
    return handleApiError(err);
  }
}
