import { ApiError, handleApiError, ok, parseBody } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { getTripAccess } from "@/lib/services/trip.service";
import { newId, nowIso, readDb, withDb } from "@/lib/store";
import { isSupabaseEnabled } from "@/lib/supabase/config";
import { saveInAppNotifications, sendPushToUsers } from "@/lib/push";
import { tripUserIds } from "@/lib/services/activity.service";
import type { ChatMessageRecord, ChatPollOption, ChatReactionSummary } from "@/types";
import { z } from "zod";

type Ctx = { params: Promise<{ tripId: string }> };

const postSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("message").optional().default("message"),
    content: z.string().trim().min(1).max(2000),
    replyToId: z.string().nullable().optional(),
    kind: z.enum(["text", "poll", "location", "expense"]).optional().default("text"),
    pollQuestion: z.string().trim().min(1).max(200).optional(),
    pollOptions: z.array(z.string().trim().min(1).max(80)).min(2).max(5).optional(),
    location: z.object({ lat: z.number(), lng: z.number(), label: z.string().max(120).optional() }).optional(),
    expense: z
      .object({
        expenseId: z.string().min(1),
        title: z.string().min(1).max(120),
        totalMinor: z.number().int().nonnegative(),
        perPersonMinor: z.number().int().nonnegative(),
        currency: z.string().length(3),
      })
      .optional(),
  }),
  z.object({
    action: z.literal("react"),
    messageId: z.string().min(1),
    emoji: z.string().min(1).max(8),
  }),
  z.object({
    action: z.literal("vote"),
    messageId: z.string().min(1),
    optionId: z.string().min(1),
  }),
  z.object({
    action: z.literal("pin"),
    pinnedPlan: z.string().trim().max(160),
  }),
  z.object({
    action: z.literal("seen"),
  }),
  z.object({
    action: z.literal("delete"),
    messageId: z.string().min(1),
  }),
]);

function encodeContent(input: Extract<z.infer<typeof postSchema>, { action: "message" }>): string {
  if (input.kind === "poll" && input.pollQuestion && input.pollOptions) {
    return `__poll__:${JSON.stringify({
      question: input.pollQuestion,
      options: input.pollOptions.map((label, idx) => ({ id: `opt_${idx}`, label })),
    })}`;
  }
  if (input.kind === "location" && input.location) {
    return `__location__:${JSON.stringify(input.location)}`;
  }
  if (input.kind === "expense" && input.expense) {
    return `__expense__:${JSON.stringify(input.expense)}`;
  }
  return input.content;
}

function decodeContent(
  raw: string,
  pollVotesForMsg: Record<string, string[]>,
  currentMemberId: string,
): Pick<ChatMessageRecord, "content" | "kind" | "poll" | "location" | "expense"> {
  if (raw.startsWith("__poll__:")) {
    try {
      const parsed = JSON.parse(raw.slice(9)) as { question: string; options: { id: string; label: string }[] };
      const options: ChatPollOption[] = parsed.options.map((o) => {
        const voters = pollVotesForMsg[o.id] ?? [];
        return {
          id: o.id,
          label: o.label,
          votes: voters.length,
          votedByMe: voters.includes(currentMemberId),
        };
      });
      return { content: parsed.question, kind: "poll", poll: { question: parsed.question, options } };
    } catch {
      /* fallback */
    }
  }
  if (raw.startsWith("__location__:")) {
    try {
      const loc = JSON.parse(raw.slice(13)) as { lat: number; lng: number; label?: string };
      return { content: loc.label || "Shared live location", kind: "location", location: loc };
    } catch {
      /* fallback */
    }
  }
  if (raw.startsWith("__expense__:")) {
    try {
      const exp = JSON.parse(raw.slice(12)) as NonNullable<ChatMessageRecord["expense"]>;
      return { content: exp.title, kind: "expense", expense: exp };
    } catch {
      /* fallback */
    }
  }
  return { content: raw, kind: "text" };
}

function buildReactions(
  rows: { entityId: string; memberId: string; emoji: string }[],
  messageId: string,
  currentMemberId: string,
): ChatReactionSummary[] {
  const map = new Map<string, { count: number; reactedByMe: boolean }>();
  for (const r of rows) {
    if (r.entityId !== messageId) continue;
    const cur = map.get(r.emoji) ?? { count: 0, reactedByMe: false };
    cur.count += 1;
    if (r.memberId === currentMemberId) cur.reactedByMe = true;
    map.set(r.emoji, cur);
  }
  return [...map.entries()].map(([emoji, v]) => ({ emoji, ...v }));
}

export async function GET(_req: Request, ctx: Ctx) {
  try {
    const user = await requireUser();
    const { tripId } = await ctx.params;

    if (isSupabaseEnabled()) {
      const { createSupabaseAdminClient } = await import("@/lib/supabase/admin");
      const admin = createSupabaseAdminClient();

      const [{ data: member }, { data: tripRow }] = await Promise.all([
        admin
          .from("trip_members")
          .select("id")
          .eq("trip_id", tripId)
          .eq("user_id", user.id)
          .eq("membership_status", "active")
          .maybeSingle(),
        admin.from("trips").select("settings").eq("id", tripId).maybeSingle(),
      ]);

      if (!member) throw new ApiError("FORBIDDEN", "You do not have access to this trip.", 403);
      const myMemberId = String(member.id);

      const [{ data: commentRows, error: cErr }, { data: reactionRows }, { data: tripMembers }] = await Promise.all([
        admin
          .from("comments")
          .select("id, trip_id, author_member_id, parent_comment_id, content, created_at")
          .eq("trip_id", tripId)
          .is("expense_id", null)
          .is("deleted_at", null)
          .order("created_at", { ascending: true })
          .limit(150),
        admin
          .from("reactions")
          .select("entity_id, member_id, emoji")
          .eq("trip_id", tripId)
          .eq("entity_type", "comment"),
        admin.from("trip_members").select("id, display_name").eq("trip_id", tripId),
      ]);
      if (cErr) throw new Error(cErr.message);

      const settings = (tripRow?.settings as Record<string, unknown> | null) ?? {};
      const pinnedPlan = typeof settings.pinnedPlan === "string" ? settings.pinnedPlan : "";
      const chatPolls = (settings.chatPolls as Record<string, Record<string, string[]>> | null) ?? {};
      const chatSeen = (settings.chatSeen as Record<string, string> | null) ?? {};

      const memberNameMap = new Map((tripMembers ?? []).map((m) => [String(m.id), String(m.display_name)]));
      const rawMap = new Map((commentRows ?? []).map((r) => [String(r.id), r]));
      const normReactions = (reactionRows ?? []).map((r) => ({
        entityId: String(r.entity_id),
        memberId: String(r.member_id),
        emoji: String(r.emoji),
      }));

      const messages: ChatMessageRecord[] = (commentRows ?? []).map((r) => {
        const id = String(r.id);
        const decoded = decodeContent(String(r.content), chatPolls[id] ?? {}, myMemberId);
        const parentId = r.parent_comment_id ? String(r.parent_comment_id) : null;
        const parentRow = parentId ? rawMap.get(parentId) : null;
        return {
          id,
          tripId: String(r.trip_id),
          authorMemberId: String(r.author_member_id),
          ...decoded,
          replyToId: parentId,
          replyPreview: parentRow
            ? {
                authorName: memberNameMap.get(String(parentRow.author_member_id)) ?? "Member",
                content: decodeContent(String(parentRow.content), {}, myMemberId).content.slice(0, 80),
              }
            : null,
          reactions: buildReactions(normReactions, id, myMemberId),
          createdAt: String(r.created_at),
        };
      });

      const seenByCount = Object.keys(chatSeen).filter((id) => id !== myMemberId).length;
      return ok({ messages, pinnedPlan, seenByCount });
    }

    const db = readDb();
    const { trip, member } = getTripAccess(db, tripId, user.id);
    const localSettings = trip.settings as unknown as Record<string, unknown>;
    const pinnedPlan = typeof localSettings.pinnedPlan === "string" ? localSettings.pinnedPlan : "";
    const chatPolls = (localSettings.chatPolls as Record<string, Record<string, string[]>> | undefined) ?? {};
    const chatSeen = (localSettings.chatSeen as Record<string, string> | undefined) ?? {};
    const rawList = (db.messages ?? []).filter((m) => m.tripId === tripId).sort((a, b) => a.createdAt.localeCompare(b.createdAt)).slice(-150);
    const rawMap = new Map(rawList.map((m) => [m.id, m]));
    const members = db.members.filter((m) => m.tripId === tripId);
    const nameMap = new Map(members.map((m) => [m.id, m.displayName]));

    const messages: ChatMessageRecord[] = rawList.map((m) => {
      const decoded = decodeContent(m.content, chatPolls[m.id] ?? {}, member.id);
      const parent = m.replyToId ? rawMap.get(m.replyToId) : null;
      return {
        ...m,
        ...decoded,
        replyPreview: parent
          ? {
              authorName: nameMap.get(parent.authorMemberId) ?? "Member",
              content: decodeContent(parent.content, {}, member.id).content.slice(0, 80),
            }
          : null,
      };
    });

    const seenByCount = Object.keys(chatSeen).filter((id) => id !== member.id).length;
    return ok({ messages, pinnedPlan, seenByCount });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: Request, ctx: Ctx) {
  try {
    const user = await requireUser();
    const { tripId } = await ctx.params;
    const rawBody = await parseBody(req);
    const input = postSchema.parse(
      typeof rawBody === "object" && rawBody !== null && !("action" in rawBody)
        ? { action: "message", ...rawBody }
        : rawBody,
    );

    if (isSupabaseEnabled()) {
      const { createSupabaseAdminClient } = await import("@/lib/supabase/admin");
      const admin = createSupabaseAdminClient();
      const { data: member } = await admin
        .from("trip_members")
        .select("id, role")
        .eq("trip_id", tripId)
        .eq("user_id", user.id)
        .eq("membership_status", "active")
        .maybeSingle();
      if (!member) throw new ApiError("FORBIDDEN", "You do not have access to this trip.", 403);
      const myMemberId = String(member.id);
      const isManager = member.role === "owner" || member.role === "admin";

      if (input.action === "delete") {
        const { data: existingMsg } = await admin
          .from("comments")
          .select("id, author_member_id")
          .eq("id", input.messageId)
          .eq("trip_id", tripId)
          .is("deleted_at", null)
          .maybeSingle();
        if (!existingMsg) throw new ApiError("NOT_FOUND", "Message not found.", 404);
        if (String(existingMsg.author_member_id) !== myMemberId && !isManager) {
          throw new ApiError("FORBIDDEN", "You can only unsend your own messages.", 403);
        }
        const { error: delErr } = await admin
          .from("comments")
          .update({ deleted_at: nowIso() })
          .eq("id", input.messageId)
          .eq("trip_id", tripId);
        if (delErr) throw new Error(delErr.message);
        return ok({ deleted: true });
      }

      if (input.action === "message") {
        const storedContent = encodeContent(input);
        const id = newId();
        const createdAt = nowIso();
        const { error } = await admin.from("comments").insert({
          id,
          trip_id: tripId,
          expense_id: null,
          author_member_id: myMemberId,
          parent_comment_id: input.replyToId ?? null,
          content: storedContent,
          created_at: createdAt,
        });
        if (error) throw new Error(error.message);
        const decoded = decodeContent(storedContent, {}, myMemberId);
        const [{ data: otherMembers }, { data: tripInfo }] = await Promise.all([
          admin
            .from("trip_members")
            .select("id, user_id, display_name")
            .eq("trip_id", tripId)
            .eq("membership_status", "active"),
          admin.from("trips").select("name").eq("id", tripId).maybeSingle(),
        ]);
        const senderName = (otherMembers ?? []).find((m) => String(m.id) === myMemberId)?.display_name ?? "Someone";
        const recipientIds = (otherMembers ?? [])
          .filter((m) => String(m.id) !== myMemberId && m.user_id)
          .map((m) => String(m.user_id));
        if (recipientIds.length > 0) {
          const title = `💬 ${senderName} in ${tripInfo?.name ?? "Trip Chat"}`;
          const body = decoded.content.slice(0, 110);
          await Promise.all([
            sendPushToUsers(recipientIds, { title, body, url: `/trips/${tripId}?tab=chat` }, "tripUpdates"),
            saveInAppNotifications(recipientIds, { title, message: body, emoji: "💬", tripId }),
          ]).catch(() => {});
        }
        return ok({ id, tripId, authorMemberId: myMemberId, ...decoded, replyToId: input.replyToId ?? null, reactions: [], createdAt }, undefined, undefined, 201);
      }

      if (input.action === "react") {
        const { data: existing } = await admin
          .from("reactions")
          .select("id")
          .eq("trip_id", tripId)
          .eq("member_id", myMemberId)
          .eq("entity_type", "comment")
          .eq("entity_id", input.messageId)
          .eq("emoji", input.emoji)
          .maybeSingle();
        if (existing) {
          await admin.from("reactions").delete().eq("id", existing.id);
        } else {
          await admin.from("reactions").insert({
            trip_id: tripId,
            member_id: myMemberId,
            entity_type: "comment",
            entity_id: input.messageId,
            emoji: input.emoji,
          });
        }
        return ok({ toggled: true });
      }

      // pin, vote, seen update trips.settings
      const { data: tripRow } = await admin.from("trips").select("settings").eq("id", tripId).single();
      const settings = { ...((tripRow?.settings as Record<string, unknown> | null) ?? {}) };

      if (input.action === "pin") {
        settings.pinnedPlan = input.pinnedPlan;
      } else if (input.action === "seen") {
        const chatSeen = { ...((settings.chatSeen as Record<string, string> | null) ?? {}) };
        chatSeen[myMemberId] = nowIso();
        settings.chatSeen = chatSeen;
      } else if (input.action === "vote") {
        const chatPolls = { ...((settings.chatPolls as Record<string, Record<string, string[]>> | null) ?? {}) };
        const msgVotes = { ...(chatPolls[input.messageId] ?? {}) };
        for (const optKey of Object.keys(msgVotes)) {
          msgVotes[optKey] = (msgVotes[optKey] ?? []).filter((id) => id !== myMemberId);
        }
        msgVotes[input.optionId] = [...(msgVotes[input.optionId] ?? []), myMemberId];
        chatPolls[input.messageId] = msgVotes;
        settings.chatPolls = chatPolls;
      }

      const { error: updErr } = await admin.from("trips").update({ settings }).eq("id", tripId);
      if (updErr) throw new Error(updErr.message);
      return ok({ updated: true });
    }

    // Local mode
    const result = withDb((db) => {
      const { trip, member } = getTripAccess(db, tripId, user.id);
      const settings = trip.settings as unknown as Record<string, unknown>;

      if (input.action === "delete") {
        const idx = (db.messages ?? []).findIndex((m) => m.id === input.messageId && m.tripId === tripId);
        if (idx < 0) throw new ApiError("NOT_FOUND", "Message not found.", 404);
        const target = db.messages![idx];
        const isManager = member.role === "owner" || member.role === "admin";
        if (target.authorMemberId !== member.id && !isManager) {
          throw new ApiError("FORBIDDEN", "You can only unsend your own messages.", 403);
        }
        db.messages!.splice(idx, 1);
        return { deleted: true };
      }

      if (input.action === "message") {
        const storedContent = encodeContent(input);
        const record: ChatMessageRecord = {
          id: newId(),
          tripId,
          authorMemberId: member.id,
          content: storedContent,
          replyToId: input.replyToId ?? null,
          createdAt: nowIso(),
        };
        db.messages = db.messages ?? [];
        db.messages.push(record);
        const decoded = decodeContent(storedContent, {}, member.id);
        return {
          ...record,
          ...decoded,
          reactions: [],
          _pushRecipients: tripUserIds(db, tripId, member.id),
          _tripName: trip.name,
          _senderName: member.displayName,
        };
      }

      if (input.action === "pin") {
        settings.pinnedPlan = input.pinnedPlan;
        return { updated: true };
      }

      if (input.action === "seen") {
        const chatSeen = { ...((settings.chatSeen as Record<string, string> | undefined) ?? {}) };
        chatSeen[member.id] = nowIso();
        settings.chatSeen = chatSeen;
        return { updated: true };
      }

      if (input.action === "vote") {
        const chatPolls = { ...((settings.chatPolls as Record<string, Record<string, string[]>> | undefined) ?? {}) };
        const msgVotes = { ...(chatPolls[input.messageId] ?? {}) };
        for (const optKey of Object.keys(msgVotes)) {
          msgVotes[optKey] = (msgVotes[optKey] ?? []).filter((id) => id !== member.id);
        }
        msgVotes[input.optionId] = [...(msgVotes[input.optionId] ?? []), member.id];
        chatPolls[input.messageId] = msgVotes;
        settings.chatPolls = chatPolls;
        return { updated: true };
      }

      return { updated: true };
    });

    if (input.action === "message" && result && typeof result === "object" && "_pushRecipients" in result) {
      const r = result as { _pushRecipients: (string | null)[]; _tripName: string; _senderName: string; content: string };
      if (r._pushRecipients.length > 0) {
        const title = `💬 ${r._senderName} in ${r._tripName}`;
        const body = r.content.slice(0, 110);
        await Promise.all([
          sendPushToUsers(r._pushRecipients, { title, body, url: `/trips/${tripId}?tab=chat` }, "tripUpdates"),
          saveInAppNotifications(r._pushRecipients, { title, message: body, emoji: "💬", tripId }),
        ]).catch(() => {});
      }
    }

    return ok(result, undefined, undefined, input.action === "message" ? 201 : 200);
  } catch (err) {
    return handleApiError(err);
  }
}
