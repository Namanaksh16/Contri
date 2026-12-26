import { ApiError, handleApiError, ok, parseBody } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { getTripAccess } from "@/lib/services/trip.service";
import { newId, nowIso, readDb, withDb } from "@/lib/store";
import { isSupabaseEnabled } from "@/lib/supabase/config";
import { z } from "zod";

type Ctx = { params: Promise<{ expenseId: string }> };

const postSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("comment").optional().default("comment"),
    content: z.string().trim().min(1, "Type a comment.").max(500),
  }),
  z.object({
    action: z.literal("react"),
    emoji: z.string().min(1).max(8),
  }),
]);

export async function GET(_req: Request, ctx: Ctx) {
  try {
    const user = await requireUser();
    const { expenseId } = await ctx.params;

    if (isSupabaseEnabled()) {
      const { createSupabaseAdminClient } = await import("@/lib/supabase/admin");
      const admin = createSupabaseAdminClient();
      const { data: exp } = await admin.from("expenses").select("id, trip_id").eq("id", expenseId).is("deleted_at", null).maybeSingle();
      if (!exp) throw new ApiError("NOT_FOUND", "Expense not found.", 404);

      const { data: member } = await admin
        .from("trip_members")
        .select("id")
        .eq("trip_id", exp.trip_id)
        .eq("user_id", user.id)
        .eq("membership_status", "active")
        .maybeSingle();
      if (!member) throw new ApiError("FORBIDDEN", "You do not have access to this trip.", 403);
      const myMemberId = String(member.id);

      const [{ data: cRows }, { data: rRows }] = await Promise.all([
        admin
          .from("comments")
          .select("id, author_member_id, content, created_at")
          .eq("expense_id", expenseId)
          .is("deleted_at", null)
          .order("created_at", { ascending: true }),
        admin
          .from("reactions")
          .select("member_id, emoji")
          .eq("entity_type", "expense")
          .eq("entity_id", expenseId),
      ]);

      const reactionMap = new Map<string, { count: number; reactedByMe: boolean }>();
      for (const r of rRows ?? []) {
        const em = String(r.emoji);
        const cur = reactionMap.get(em) ?? { count: 0, reactedByMe: false };
        cur.count += 1;
        if (String(r.member_id) === myMemberId) cur.reactedByMe = true;
        reactionMap.set(em, cur);
      }

      return ok({
        comments: (cRows ?? []).map((c) => ({
          id: String(c.id),
          authorMemberId: String(c.author_member_id),
          content: String(c.content),
          createdAt: String(c.created_at),
        })),
        reactions: [...reactionMap.entries()].map(([emoji, v]) => ({ emoji, ...v })),
      });
    }

    const db = readDb();
    const exp = db.expenses.find((e) => e.id === expenseId && !e.deletedAt);
    if (!exp) throw new ApiError("NOT_FOUND", "Expense not found.", 404);
    const { member } = getTripAccess(db, exp.tripId, user.id);

    const comments = (db.expenseComments ?? [])
      .filter((c) => c.expenseId === expenseId)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));

    const reactionMap = new Map<string, { count: number; reactedByMe: boolean }>();
    for (const r of (db.expenseReactions ?? []).filter((x) => x.expenseId === expenseId)) {
      const cur = reactionMap.get(r.emoji) ?? { count: 0, reactedByMe: false };
      cur.count += 1;
      if (r.memberId === member.id) cur.reactedByMe = true;
      reactionMap.set(r.emoji, cur);
    }

    return ok({
      comments,
      reactions: [...reactionMap.entries()].map(([emoji, v]) => ({ emoji, ...v })),
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: Request, ctx: Ctx) {
  try {
    const user = await requireUser();
    const { expenseId } = await ctx.params;
    const raw = await parseBody(req);
    const input = postSchema.parse(
      typeof raw === "object" && raw !== null && !("action" in raw) ? { action: "comment", ...raw } : raw,
    );

    if (isSupabaseEnabled()) {
      const { createSupabaseAdminClient } = await import("@/lib/supabase/admin");
      const admin = createSupabaseAdminClient();
      const { data: exp } = await admin.from("expenses").select("id, trip_id").eq("id", expenseId).is("deleted_at", null).maybeSingle();
      if (!exp) throw new ApiError("NOT_FOUND", "Expense not found.", 404);

      const { data: member } = await admin
        .from("trip_members")
        .select("id")
        .eq("trip_id", exp.trip_id)
        .eq("user_id", user.id)
        .eq("membership_status", "active")
        .maybeSingle();
      if (!member) throw new ApiError("FORBIDDEN", "You do not have access to this trip.", 403);
      const myMemberId = String(member.id);

      if (input.action === "react") {
        const { data: existing } = await admin
          .from("reactions")
          .select("id")
          .eq("trip_id", exp.trip_id)
          .eq("member_id", myMemberId)
          .eq("entity_type", "expense")
          .eq("entity_id", expenseId)
          .eq("emoji", input.emoji)
          .maybeSingle();
        if (existing) {
          await admin.from("reactions").delete().eq("id", existing.id);
        } else {
          await admin.from("reactions").insert({
            trip_id: exp.trip_id,
            member_id: myMemberId,
            entity_type: "expense",
            entity_id: expenseId,
            emoji: input.emoji,
          });
        }
        return ok({ toggled: true });
      }

      const id = newId();
      const createdAt = nowIso();
      const { error } = await admin.from("comments").insert({
        id,
        trip_id: exp.trip_id,
        expense_id: expenseId,
        author_member_id: myMemberId,
        content: input.content,
        created_at: createdAt,
      });
      if (error) throw new Error(error.message);
      return ok({ id, authorMemberId: myMemberId, content: input.content, createdAt }, undefined, undefined, 201);
    }

    const res = withDb((db) => {
      const exp = db.expenses.find((e) => e.id === expenseId && !e.deletedAt);
      if (!exp) throw new ApiError("NOT_FOUND", "Expense not found.", 404);
      const { member } = getTripAccess(db, exp.tripId, user.id);

      if (input.action === "react") {
        db.expenseReactions = db.expenseReactions ?? [];
        const idx = db.expenseReactions.findIndex(
          (r) => r.expenseId === expenseId && r.memberId === member.id && r.emoji === input.emoji,
        );
        if (idx >= 0) db.expenseReactions.splice(idx, 1);
        else db.expenseReactions.push({ id: newId(), tripId: exp.tripId, expenseId, memberId: member.id, emoji: input.emoji });
        return { toggled: true };
      }

      db.expenseComments = db.expenseComments ?? [];
      const record = { id: newId(), tripId: exp.tripId, expenseId, authorMemberId: member.id, content: input.content, createdAt: nowIso() };
      db.expenseComments.push(record);
      return record;
    });

    return ok(res, undefined, undefined, input.action === "comment" ? 201 : 200);
  } catch (err) {
    return handleApiError(err);
  }
}

