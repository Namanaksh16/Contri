"use client";

import { useCallback, useEffect, useState } from "react";
import { Send } from "lucide-react";
import { Button, Input } from "@/components/ui/primitives";
import { useToast } from "@/components/providers";
import { apiGet, apiPost, errorMessage } from "@/lib/client/api";
import { EXPENSE_REACTIONS } from "@/lib/constants/categories";
import type { TripMemberRecord } from "@/types";

interface CommentRow {
  id: string;
  authorMemberId: string;
  content: string;
  createdAt: string;
}

interface ReactionRow {
  emoji: string;
  count: number;
  reactedByMe: boolean;
}

export function ExpenseCommentsSection({
  expenseId,
  members,
}: {
  expenseId: string;
  members: TripMemberRecord[];
}) {
  const { toast } = useToast();
  const [comments, setComments] = useState<CommentRow[]>([]);
  const [reactions, setReactions] = useState<ReactionRow[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await apiGet<{ comments: CommentRow[]; reactions: ReactionRow[] }>(`/api/expenses/${expenseId}/comments`);
      setComments(res.data.comments);
      setReactions(res.data.reactions);
    } catch {
      /* ignore */
    }
  }, [expenseId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function toggleReaction(emoji: string) {
    try {
      await apiPost(`/api/expenses/${expenseId}/comments`, { action: "react", emoji });
      await load();
    } catch (err) {
      toast(errorMessage(err), "error");
    }
  }

  async function addComment(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim() || busy) return;
    setBusy(true);
    try {
      await apiPost(`/api/expenses/${expenseId}/comments`, { action: "comment", content: text.trim() });
      setText("");
      await load();
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setBusy(false);
    }
  }

  const nameOf = (id: string) => members.find((m) => m.id === id)?.displayName ?? "Member";

  return (
    <div className="space-y-3 border-t border-line pt-4">
      <div className="flex flex-wrap items-center gap-1.5">
        {EXPENSE_REACTIONS.map((emoji) => {
          const hit = reactions.find((r) => r.emoji === emoji);
          return (
            <button
              key={emoji}
              type="button"
              onClick={() => toggleReaction(emoji)}
              className={`rounded-full border px-2.5 py-1 text-xs font-semibold transition ${
                hit?.reactedByMe
                  ? "border-brand-lime bg-brand-lime/15 text-fg"
                  : "border-line bg-surface-3/60 text-muted hover:text-fg"
              }`}
            >
              {emoji} {hit && hit.count > 0 ? hit.count : ""}
            </button>
          );
        })}
      </div>

      {comments.length > 0 && (
        <ul className="space-y-1.5">
          {comments.map((c) => (
            <li key={c.id} className="rounded-xl bg-surface-3/50 px-3 py-2 text-xs">
              <span className="font-semibold text-fg">{nameOf(c.authorMemberId)}: </span>
              <span className="text-muted">{c.content}</span>
            </li>
          ))}
        </ul>
      )}

      <form onSubmit={addComment} className="flex gap-2">
        <Input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Add a comment on this bill…"
          maxLength={500}
        />
        <Button type="submit" size="sm" loading={busy} disabled={!text.trim()} aria-label="Post comment">
          <Send className="h-3.5 w-3.5" />
        </Button>
      </form>
    </div>
  );
}

