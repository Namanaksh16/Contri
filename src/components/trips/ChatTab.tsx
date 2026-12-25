"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { MessageCircle, Send } from "lucide-react";
import { Avatar, Button, Card, EmptyState, Input, Skeleton } from "@/components/ui/primitives";
import { useToast } from "@/components/providers";
import { apiGet, apiPost, errorMessage } from "@/lib/client/api";
import type { TripDetail } from "@/types/api";
import type { ChatMessageRecord } from "@/types";

export function ChatTab({ detail }: { detail: TripDetail }) {
  const { toast } = useToast();
  const [messages, setMessages] = useState<ChatMessageRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const me = detail.currentMemberId;
  const memberOf = (id: string) => detail.members.find((m) => m.id === id);

  const loadMessages = useCallback(async (silent = false) => {
    try {
      const res = await apiGet<ChatMessageRecord[]>(`/api/trips/${detail.trip.id}/chat`);
      setMessages(res.data);
    } catch (err) {
      if (!silent) toast(errorMessage(err), "error");
    } finally {
      if (!silent) setLoading(false);
    }
  }, [detail.trip.id, toast]);

  useEffect(() => {
    loadMessages(false);
    const id = setInterval(() => {
      if (document.visibilityState === "visible") loadMessages(true);
    }, 5000);
    return () => clearInterval(id);
  }, [loadMessages]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length]);

  async function sendMessage(e: React.FormEvent) {
    e.preventDefault();
    const content = text.trim();
    if (!content || sending) return;
    setSending(true);
    try {
      const res = await apiPost<ChatMessageRecord>(`/api/trips/${detail.trip.id}/chat`, { content });
      setMessages((prev) => [...prev, res.data]);
      setText("");
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setSending(false);
    }
  }

  return (
    <Card className="flex h-[560px] flex-col p-0 overflow-hidden">
      <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
        <div className="flex items-center gap-2">
          <MessageCircle className="h-4 w-4 text-brand-lime" />
          <div>
            <p className="font-display text-sm font-bold">{detail.trip.emoji} {detail.trip.name} Chat</p>
            <p className="text-[11px] text-muted">Private to the {detail.members.filter((m) => m.status === "active").length} active members of this trip</p>
          </div>
        </div>
      </div>

      <div className="flex-1 space-y-3 overflow-y-auto p-4 sm:p-5">
        {loading ? (
          <div className="space-y-3">
            <Skeleton className="h-12 w-2/3" />
            <Skeleton className="ml-auto h-12 w-1/2" />
            <Skeleton className="h-12 w-3/5" />
          </div>
        ) : messages.length === 0 ? (
          <div className="flex h-full items-center justify-center">
            <EmptyState
              emoji="💬"
              title="No messages yet"
              hint={`Start planning ${detail.trip.name} with your squad. Only members of this trip can see this chat.`}
            />
          </div>
        ) : (
          messages.map((m) => {
            const isMine = m.authorMemberId === me;
            const author = memberOf(m.authorMemberId);
            const time = new Date(m.createdAt).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
            return (
              <div key={m.id} className={`flex items-end gap-2 ${isMine ? "justify-end" : "justify-start"}`}>
                {!isMine && (
                  <Avatar
                    name={author?.displayName ?? "?"}
                    color={author?.avatarColor}
                    emoji={author?.emoji}
                    size="xs"
                  />
                )}
                <div
                  className={`max-w-[78%] rounded-2xl px-3.5 py-2.5 text-sm ${
                    isMine
                      ? "rounded-br-sm bg-brand-lime text-ink"
                      : "rounded-bl-sm border border-line bg-surface-3/80 text-fg"
                  }`}
                >
                  {!isMine && (
                    <p className="mb-0.5 text-[11px] font-bold text-brand-pink">
                      {author?.displayName ?? "Member"}
                    </p>
                  )}
                  <p className="whitespace-pre-wrap break-words leading-relaxed">{m.content}</p>
                  <p className={`mt-1 text-[10px] ${isMine ? "text-ink/70 text-right" : "text-muted"}`}>
                    {time}
                  </p>
                </div>
              </div>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>

      <form onSubmit={sendMessage} className="flex gap-2 border-t border-line bg-surface-2/80 p-3 sm:p-4">
        <Input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={`Message ${detail.trip.name} squad…`}
          maxLength={2000}
          aria-label="Trip chat message"
        />
        <Button type="submit" loading={sending} disabled={!text.trim()} aria-label="Send message">
          <Send className="h-4 w-4" />
        </Button>
      </form>
    </Card>
  );
}
