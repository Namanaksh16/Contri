"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BarChart3, Camera, CheckCheck, Eye, MapPin, Pin, Plus, Reply, Send, SmilePlus, Trash2, Undo2, X } from "lucide-react";
import { Button, Card, EmptyState, Input, Label, Modal, Skeleton } from "@/components/ui/primitives";
import { useToast } from "@/components/providers";
import { apiDelete, apiGet, apiPost, errorMessage } from "@/lib/client/api";
import { formatMoney } from "@/lib/calculations/money";
import { QuickCaptureModal } from "./QuickCaptureModal";
import type { TripDetail } from "@/types/api";
import type { ChatMessageRecord } from "@/types";

const QUICK_REPLIES = ["On my way", "Running late", "Where are you?"];
const REACTION_EMOJIS = ["👍", "😂", "❤️", "🔥"];

interface ChatResponse {
  messages: ChatMessageRecord[];
  pinnedPlan: string;
  seenByCount: number;
}

interface UnopenedCapture {
  id: string;
  senderMemberId: string;
  caption: string;
  createdAt: string;
  expiresAt: string;
}

interface SentCapture {
  id: string;
  caption: string;
  createdAt: string;
  undoUntil: string;
  expiresAt: string;
  viewedBy: string[];
}

interface ViewedCapture {
  id: string;
  url: string;
  caption: string;
  senderMemberId: string;
  createdAt: string;
}

export function ChatTab({
  detail,
  onGoTab,
  onAddExpense,
}: {
  detail: TripDetail;
  onGoTab: (tab: string) => void;
  onAddExpense: () => void;
}) {
  const { toast } = useToast();
  const [messages, setMessages] = useState<ChatMessageRecord[]>([]);
  const [pinnedPlan, setPinnedPlan] = useState("");
  const [seenByCount, setSeenByCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [replyTo, setReplyTo] = useState<ChatMessageRecord | null>(null);
  const [onlineCount, setOnlineCount] = useState(1);
  const [typingNames, setTypingNames] = useState<string[]>([]);

  // Modals
  const [pinOpen, setPinOpen] = useState(false);
  const [pinInput, setPinInput] = useState("");
  const [pollOpen, setPollOpen] = useState(false);
  const [pollQuestion, setPollQuestion] = useState("");
  const [pollOptions, setPollOptions] = useState(["", ""]);
  const [shareExpOpen, setShareExpOpen] = useState(false);

  // Quick Captures
  const [captureOpen, setCaptureOpen] = useState(false);
  const [unopenedCaptures, setUnopenedCaptures] = useState<UnopenedCapture[]>([]);
  const [sentCaptures, setSentCaptures] = useState<SentCapture[]>([]);
  const [viewingCapture, setViewingCapture] = useState<ViewedCapture | null>(null);
  const [undoCapture, setUndoCapture] = useState<{ id: string; secondsLeft: number } | null>(null);

  const bottomRef = useRef<HTMLDivElement | null>(null);
  const typingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const channelRef = useRef<{ send: (args: { type: "broadcast"; event: string; payload: Record<string, unknown> }) => unknown } | null>(null);

  const me = detail.currentMemberId;
  const activeMembers = useMemo(() => detail.members.filter((m) => m.status === "active"), [detail.members]);
  const myName = activeMembers.find((m) => m.id === me)?.displayName ?? "Someone";
  const memberOf = (id: string) => detail.members.find((m) => m.id === id);

  const loadCaptures = useCallback(async () => {
    try {
      const res = await apiGet<{ unopened: UnopenedCapture[]; mine: SentCapture[] }>(`/api/trips/${detail.trip.id}/captures`);
      setUnopenedCaptures(res.data.unopened);
      setSentCaptures(res.data.mine);
    } catch {
      /* ignore */
    }
  }, [detail.trip.id]);

  const loadMessages = useCallback(async (silent = false) => {
    try {
      const [res] = await Promise.all([
        apiGet<ChatResponse>(`/api/trips/${detail.trip.id}/chat`),
        loadCaptures(),
      ]);
      setMessages(res.data.messages);
      setPinnedPlan(res.data.pinnedPlan);
      setSeenByCount(res.data.seenByCount);
    } catch (err) {
      if (!silent) toast(errorMessage(err), "error");
    } finally {
      if (!silent) setLoading(false);
    }
  }, [detail.trip.id, loadCaptures, toast]);

  useEffect(() => {
    if (!undoCapture) return;
    if (undoCapture.secondsLeft <= 0) {
      const id = undoCapture.id;
      setUndoCapture(null);
      apiPost(`/api/trips/${detail.trip.id}/captures/${id}/notify`, {})
        .then(() => {
          loadCaptures();
          broadcastRefresh();
        })
        .catch(() => {});
      return;
    }
    const timer = setTimeout(() => {
      setUndoCapture((prev) => (prev ? { ...prev, secondsLeft: prev.secondsLeft - 1 } : null));
    }, 1000);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [undoCapture, detail.trip.id]);

  useEffect(() => {
    loadMessages(false);
    apiPost(`/api/trips/${detail.trip.id}/chat`, { action: "seen" }).catch(() => {});
    const pollMs = process.env.NEXT_PUBLIC_SUPABASE_URL ? 15000 : 5000;
    const id = setInterval(() => {
      if (document.visibilityState === "visible") loadMessages(true);
    }, pollMs);
    return () => clearInterval(id);
  }, [detail.trip.id, loadMessages]);

  // Supabase Realtime Presence + Typing Broadcast (when configured)
  useEffect(() => {
    if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) return;
    let mounted = true;
    let cleanup: (() => void) | undefined;

    import("@/lib/supabase/client").then(({ createSupabaseBrowserClient }) => {
      if (!mounted) return;
      const supabase = createSupabaseBrowserClient();
      const channel = supabase.channel(`trip-chat:${detail.trip.id}`, {
        config: { presence: { key: me } },
      });

      channel
        .on("presence", { event: "sync" }, () => {
          const state = channel.presenceState();
          setOnlineCount(Math.max(1, Object.keys(state).length));
        })
        .on("broadcast", { event: "typing" }, ({ payload }: { payload: { memberId?: string; name?: string; typing?: boolean } }) => {
          if (!payload?.name || payload.memberId === me) return;
          setTypingNames((prev) => {
            if (payload.typing) return prev.includes(payload.name!) ? prev : [...prev, payload.name!];
            return prev.filter((n) => n !== payload.name);
          });
        })
        .on("broadcast", { event: "refresh" }, () => {
          loadMessages(true);
        })
        .subscribe(async (status) => {
          if (status === "SUBSCRIBED") {
            await channel.track({ memberId: me, name: myName });
          }
        });

      channelRef.current = channel;
      cleanup = () => {
        supabase.removeChannel(channel);
        channelRef.current = null;
      };
    }).catch(() => {});

    return () => {
      mounted = false;
      cleanup?.();
    };
  }, [detail.trip.id, me, myName, loadMessages]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length]);

  const broadcastTyping = (typing: boolean) => {
    channelRef.current?.send({
      type: "broadcast",
      event: "typing",
      payload: { memberId: me, name: myName, typing },
    });
  };

  const broadcastRefresh = () => {
    channelRef.current?.send({ type: "broadcast", event: "refresh", payload: {} });
  };

  const mentionMatch = text.match(/(?:^|\s)@([a-zA-Z0-9_]*)$/);
  const mentionSuggestions = mentionMatch
    ? activeMembers.filter((m) => m.id !== me && m.displayName.toLowerCase().includes(mentionMatch[1].toLowerCase())).slice(0, 5)
    : [];

  function insertMention(name: string) {
    setText((prev) => prev.replace(/(?:^|\s)@[a-zA-Z0-9_]*$/, (m) => (m.startsWith(" ") ? ` @${name} ` : `@${name} `)));
  }

  async function sendText(content: string) {
    const trimmed = content.trim();
    if (!trimmed || sending) return;
    setSending(true);
    broadcastTyping(false);
    try {
      const res = await apiPost<ChatMessageRecord>(`/api/trips/${detail.trip.id}/chat`, {
        action: "message",
        kind: "text",
        content: trimmed,
        replyToId: replyTo?.id ?? null,
      });
      setMessages((prev) => [...prev, res.data]);
      setText("");
      setReplyTo(null);
      broadcastRefresh();
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setSending(false);
    }
  }

  async function toggleReaction(messageId: string, emoji: string) {
    setMessages((prev) =>
      prev.map((m) => {
        if (m.id !== messageId) return m;
        const list = [...(m.reactions ?? [])];
        const idx = list.findIndex((r) => r.emoji === emoji);
        if (idx >= 0) {
          const item = list[idx];
          if (item.reactedByMe) {
            if (item.count <= 1) list.splice(idx, 1);
            else list[idx] = { ...item, count: item.count - 1, reactedByMe: false };
          } else {
            list[idx] = { ...item, count: item.count + 1, reactedByMe: true };
          }
        } else {
          list.push({ emoji, count: 1, reactedByMe: true });
        }
        return { ...m, reactions: list };
      }),
    );
    try {
      await apiPost(`/api/trips/${detail.trip.id}/chat`, { action: "react", messageId, emoji });
      broadcastRefresh();
    } catch {
      loadMessages(true);
    }
  }

  async function votePoll(messageId: string, optionId: string) {
    try {
      await apiPost(`/api/trips/${detail.trip.id}/chat`, { action: "vote", messageId, optionId });
      await loadMessages(true);
      broadcastRefresh();
    } catch (err) {
      toast(errorMessage(err), "error");
    }
  }

  async function createPoll() {
    const q = pollQuestion.trim();
    const opts = pollOptions.map((o) => o.trim()).filter(Boolean);
    if (!q || opts.length < 2) {
      toast("Enter a question and at least 2 options.", "error");
      return;
    }
    setSending(true);
    try {
      const res = await apiPost<ChatMessageRecord>(`/api/trips/${detail.trip.id}/chat`, {
        action: "message",
        kind: "poll",
        content: q,
        pollQuestion: q,
        pollOptions: opts,
      });
      setMessages((prev) => [...prev, res.data]);
      setPollOpen(false);
      setPollQuestion("");
      setPollOptions(["", ""]);
      broadcastRefresh();
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setSending(false);
    }
  }

  async function shareLocation() {
    if (!navigator.geolocation) {
      toast("Location is not supported in this browser.", "error");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const res = await apiPost<ChatMessageRecord>(`/api/trips/${detail.trip.id}/chat`, {
            action: "message",
            kind: "location",
            content: "Shared live location",
            location: { lat: pos.coords.latitude, lng: pos.coords.longitude, label: `${myName}'s location` },
          });
          setMessages((prev) => [...prev, res.data]);
          broadcastRefresh();
        } catch (err) {
          toast(errorMessage(err), "error");
        }
      },
      () => toast("Allow location access to share your pin.", "error"),
    );
  }

  async function shareExpenseCard(expId: string) {
    const exp = detail.expenses.find((e) => e.id === expId);
    if (!exp) return;
    const perPerson = exp.splits.length > 0 ? Math.round(exp.amountMinor / exp.splits.length) : exp.amountMinor;
    try {
      const res = await apiPost<ChatMessageRecord>(`/api/trips/${detail.trip.id}/chat`, {
        action: "message",
        kind: "expense",
        content: exp.title,
        expense: {
          expenseId: exp.id,
          title: exp.title,
          totalMinor: exp.amountMinor,
          perPersonMinor: perPerson,
          currency: exp.currency,
        },
      });
      setMessages((prev) => [...prev, res.data]);
      setShareExpOpen(false);
      broadcastRefresh();
    } catch (err) {
      toast(errorMessage(err), "error");
    }
  }

  async function deleteMessage(messageId: string) {
    setMessages((prev) => prev.filter((m) => m.id !== messageId));
    try {
      await apiPost(`/api/trips/${detail.trip.id}/chat`, { action: "delete", messageId });
      broadcastRefresh();
    } catch (err) {
      toast(errorMessage(err), "error");
      loadMessages(true);
    }
  }

  async function openCapture(captureId: string) {
    try {
      const res = await apiPost<ViewedCapture>(`/api/trips/${detail.trip.id}/captures/${captureId}/view`, {});
      setUnopenedCaptures((prev) => prev.filter((c) => c.id !== captureId));
      setViewingCapture(res.data);
      broadcastRefresh();
    } catch (err) {
      toast(errorMessage(err), "error");
      loadCaptures();
    }
  }

  async function deleteCapture(captureId: string, isUndo = false) {
    if (isUndo) setUndoCapture(null);
    setSentCaptures((prev) => prev.filter((c) => c.id !== captureId));
    try {
      await apiDelete(`/api/trips/${detail.trip.id}/captures/${captureId}`);
      toast(isUndo ? "Quick Capture undone." : "Quick Capture deleted.");
      broadcastRefresh();
    } catch (err) {
      toast(errorMessage(err), "error");
      loadCaptures();
    }
  }

  async function savePinnedPlan() {
    try {
      await apiPost(`/api/trips/${detail.trip.id}/chat`, { action: "pin", pinnedPlan: pinInput.trim() });
      setPinnedPlan(pinInput.trim());
      setPinOpen(false);
      broadcastRefresh();
    } catch (err) {
      toast(errorMessage(err), "error");
    }
  }

  return (
    <Card className="flex h-[580px] flex-col overflow-hidden p-0 sm:h-[620px]">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3 sm:px-5">
        <div>
          <p className="font-display text-base font-bold">{detail.trip.name} Chat</p>
          <p className="flex items-center gap-1.5 text-xs text-muted">
            <span className="h-2 w-2 rounded-full bg-brand-lime" />
            <span className="font-semibold text-brand-lime">{onlineCount} online</span>
            <span>· {activeMembers.length} members</span>
          </p>
        </div>
        <button
          type="button"
          onClick={() => { setPinInput(pinnedPlan); setPinOpen(true); }}
          className="flex max-w-full items-center gap-1.5 rounded-full border border-brand-lime/25 bg-brand-lime/10 px-3 py-1.5 text-xs font-semibold text-brand-lime transition hover:bg-brand-lime/15"
        >
          <Pin className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">Pinned: {pinnedPlan || "Tap to pin meetup plan"}</span>
        </button>
      </div>

      {/* Quick Captures Stack + My Sent Captures */}
      {(unopenedCaptures.length > 0 || sentCaptures.length > 0) && (
        <div className="flex flex-wrap items-center gap-2 border-b border-line bg-surface-3/40 px-4 py-2.5 sm:px-5">
          {unopenedCaptures.length > 0 && (
            <button
              type="button"
              onClick={() => openCapture(unopenedCaptures[0].id)}
              className="flex items-center gap-2 rounded-2xl border border-brand-pink/50 bg-brand-pink/15 px-3 py-1.5 text-xs font-bold text-pink-200 transition hover:bg-brand-pink/25"
            >
              <Camera className="h-3.5 w-3.5" />
              <span>
                {unopenedCaptures.length} unopened Quick Capture{unopenedCaptures.length === 1 ? "" : "s"} · Tap to view once
              </span>
            </button>
          )}
          {sentCaptures.map((sc) => {
            const viewerNames = sc.viewedBy.map((id) => memberOf(id)?.displayName ?? "Member");
            return (
              <div key={sc.id} className="flex items-center gap-2 rounded-2xl border border-line bg-surface-2 px-3 py-1.5 text-[11px]">
                <Eye className="h-3.5 w-3.5 text-brand-lime" />
                <span className="max-w-[180px] truncate text-muted">
                  {sc.caption || "Quick Capture"} ·{" "}
                  <strong className="text-fg">
                    {viewerNames.length > 0 ? `Viewed by ${viewerNames.join(", ")}` : "Unopened"}
                  </strong>
                </span>
                <button
                  type="button"
                  onClick={() => deleteCapture(sc.id)}
                  aria-label="Delete Quick Capture"
                  className="text-brand-coral hover:opacity-80"
                  title="Delete capture"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Messages */}
      <div className="flex-1 space-y-3.5 overflow-y-auto p-4 sm:p-5">
        {loading ? (
          <div className="space-y-3">
            <Skeleton className="h-12 w-2/3" />
            <Skeleton className="ml-auto h-12 w-1/2" />
          </div>
        ) : messages.length === 0 ? (
          <div className="flex h-full items-center justify-center">
            <EmptyState emoji="💬" title="No messages yet" hint="Coordinate meetups, polls, and expenses right here." />
          </div>
        ) : (
          messages.map((m) => {
            const isMine = m.authorMemberId === me;
            const author = memberOf(m.authorMemberId);
            const time = new Date(m.createdAt).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });

            if (m.kind === "poll" && m.poll) {
              const totalVotes = m.poll.options.reduce((s, o) => s + o.votes, 0);
              return (
                <div key={m.id} className="max-w-sm rounded-2xl border border-line bg-surface-3/70 p-4">
                  <p className="text-xs font-bold text-brand-pink">{author?.displayName ?? "Member"}</p>
                  <p className="mt-1 font-display text-sm font-bold">Poll: {m.poll.question}</p>
                  <div className="mt-3 space-y-2">
                    {m.poll.options.map((opt) => {
                      const pct = totalVotes > 0 ? Math.round((opt.votes / totalVotes) * 100) : 0;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => votePoll(m.id, opt.id)}
                          className={`relative flex w-full items-center justify-between overflow-hidden rounded-xl border px-3 py-2 text-left text-xs font-semibold transition ${
                            opt.votedByMe ? "border-brand-lime bg-brand-lime/15 text-fg" : "border-line bg-surface-2/80 text-fg/90 hover:bg-surface-2"
                          }`}
                        >
                          <span className="relative z-10">{opt.label}</span>
                          <span className="relative z-10 text-muted">{opt.votes} {opt.votes === 1 ? "vote" : "votes"} ({pct}%)</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            }

            if (m.kind === "expense" && m.expense) {
              return (
                <div key={m.id} className="flex max-w-md items-center justify-between gap-3 rounded-2xl border border-brand-lime/40 bg-brand-lime/5 px-4 py-3">
                  <div className="min-w-0">
                    <p className="truncate font-display text-sm font-bold">Expense: {m.expense.title}</p>
                    <p className="text-xs text-muted">
                      Total {formatMoney(m.expense.totalMinor, m.expense.currency)} · {formatMoney(m.expense.perPersonMinor, m.expense.currency)} each
                    </p>
                  </div>
                  <Button size="sm" onClick={() => onGoTab("settle")}>
                    Settle {formatMoney(m.expense.perPersonMinor, m.expense.currency)}
                  </Button>
                </div>
              );
            }

            if (m.kind === "location" && m.location) {
              const mapsUrl = `https://maps.google.com/?q=${m.location.lat},${m.location.lng}`;
              return (
                <a
                  key={m.id}
                  href={mapsUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="flex w-fit items-center gap-2.5 rounded-2xl border border-brand-blue/40 bg-brand-blue/10 px-4 py-2.5 text-xs font-semibold text-sky-300 transition hover:bg-brand-blue/20"
                >
                  <MapPin className="h-4 w-4 shrink-0" />
                  <span>{m.location.label || "Shared location"} · Open in Maps</span>
                </a>
              );
            }

            return (
              <div key={m.id} className={`flex flex-col ${isMine ? "items-end" : "items-start"}`}>
                <div
                  className={`max-w-[82%] rounded-2xl px-4 py-2.5 text-sm sm:max-w-[70%] ${
                    isMine ? "rounded-br-sm bg-brand-lime text-ink" : "rounded-bl-sm border border-line bg-surface-3/80 text-fg"
                  }`}
                >
                  {!isMine && (
                    <p className="mb-0.5 text-xs font-bold text-brand-pink">{author?.displayName ?? "Member"}</p>
                  )}
                  {m.replyPreview && (
                    <div className={`mb-1.5 rounded-xl border-l-2 px-2.5 py-1 text-[11px] ${isMine ? "border-ink/40 bg-ink/10" : "border-brand-lime bg-surface-2/70 text-muted"}`}>
                      <span className="font-bold">{m.replyPreview.authorName}: </span>
                      <span className="truncate">{m.replyPreview.content}</span>
                    </div>
                  )}
                  <p className="whitespace-pre-wrap break-words leading-relaxed">{m.content}</p>
                  <div className={`mt-1 flex items-center gap-1.5 text-[10px] ${isMine ? "justify-end text-ink/75" : "text-muted"}`}>
                    <span>{time}</span>
                    {isMine && seenByCount > 0 && (
                      <span className="inline-flex items-center gap-0.5">
                        <CheckCheck className="h-3 w-3" /> Seen by {seenByCount}
                      </span>
                    )}
                  </div>

                  {/* Reactions + Reply */}
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    {(m.reactions ?? []).map((r) => (
                      <button
                        key={r.emoji}
                        type="button"
                        onClick={() => toggleReaction(m.id, r.emoji)}
                        className={`rounded-full px-2 py-0.5 text-[11px] font-semibold transition ${
                          r.reactedByMe
                            ? isMine ? "bg-ink/20 text-ink" : "bg-brand-lime/20 text-brand-lime"
                            : isMine ? "bg-ink/10 text-ink/80" : "bg-surface-2 text-muted hover:text-fg"
                        }`}
                      >
                        {r.emoji} {r.count}
                      </button>
                    ))}
                    {!isMine && (
                      <>
                        {REACTION_EMOJIS.slice(0, 2).map((em) =>
                          (m.reactions ?? []).some((r) => r.emoji === em) ? null : (
                            <button
                              key={em}
                              type="button"
                              onClick={() => toggleReaction(m.id, em)}
                              className="rounded-full bg-surface-2/80 px-2 py-0.5 text-[11px] text-muted hover:text-fg"
                              aria-label={`React ${em}`}
                            >
                              {em}
                            </button>
                          ),
                        )}
                        <button
                          type="button"
                          onClick={() => setReplyTo(m)}
                          className="inline-flex items-center gap-1 rounded-full bg-surface-2/80 px-2.5 py-0.5 text-[11px] font-semibold text-muted hover:text-fg"
                        >
                          <Reply className="h-3 w-3" /> Reply
                        </button>
                      </>
                    )}
                    {isMine && (
                      <>
                        <button
                          type="button"
                          onClick={() => toggleReaction(m.id, "👍")}
                          className="rounded-full bg-ink/10 p-1 text-ink/70 hover:bg-ink/20"
                          aria-label="React"
                        >
                          <SmilePlus className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteMessage(m.id)}
                          className="inline-flex items-center gap-1 rounded-full bg-ink/10 px-2 py-0.5 text-[11px] font-semibold text-ink/80 hover:bg-ink/20"
                          aria-label="Unsend message"
                          title="Unsend"
                        >
                          <Trash2 className="h-3 w-3" /> Unsend
                        </button>
                      </>
                    )}
                    {!isMine && (detail.role === "owner" || detail.role === "admin") && (
                      <button
                        type="button"
                        onClick={() => deleteMessage(m.id)}
                        className="inline-flex items-center gap-1 rounded-full bg-surface-2/80 px-2 py-0.5 text-[11px] font-semibold text-brand-coral hover:bg-surface-2"
                        aria-label="Delete message"
                        title="Delete"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}

        {typingNames.length > 0 && (
          <p className="text-xs italic text-muted">
            {typingNames.join(", ")} {typingNames.length === 1 ? "is" : "are"} typing •••
          </p>
        )}
        <div ref={bottomRef} />
      </div>

      {/* Bottom quick replies + action chips + input */}
      <div className="space-y-2 border-t border-line bg-surface-2/85 p-3 sm:p-4">
        {replyTo && (
          <div className="flex items-center justify-between rounded-xl bg-surface-3 px-3 py-1.5 text-xs">
            <span className="truncate text-muted">
              Replying to <span className="font-semibold text-fg">{memberOf(replyTo.authorMemberId)?.displayName ?? "Member"}</span>: {replyTo.content}
            </span>
            <button type="button" onClick={() => setReplyTo(null)} aria-label="Cancel reply" className="text-muted hover:text-fg">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {mentionSuggestions.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {mentionSuggestions.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => insertMention(m.displayName)}
                className="rounded-full border border-brand-lime/40 bg-brand-lime/10 px-2.5 py-1 text-xs font-semibold text-brand-lime"
              >
                @{m.displayName}
              </button>
            ))}
          </div>
        )}

        {undoCapture && (
          <div className="flex items-center justify-between rounded-xl border border-brand-lime/40 bg-brand-lime/10 px-3 py-2 text-xs">
            <span className="font-semibold text-brand-lime">
              Quick Capture sent · notifying squad in {undoCapture.secondsLeft}s…
            </span>
            <Button type="button" size="sm" variant="soft" onClick={() => deleteCapture(undoCapture.id, true)}>
              <Undo2 className="h-3.5 w-3.5" /> Undo
            </Button>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1.5">
            {QUICK_REPLIES.map((qr) => (
              <button
                key={qr}
                type="button"
                onClick={() => sendText(qr)}
                className="rounded-xl border border-line bg-surface-3/60 px-2.5 py-1 text-[11px] font-semibold text-muted transition hover:text-fg"
              >
                {qr}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setCaptureOpen(true)}
              className="inline-flex items-center gap-1 rounded-xl border border-brand-pink/40 bg-brand-pink/10 px-2.5 py-1 text-[11px] font-semibold text-pink-200 transition hover:bg-brand-pink/20"
            >
              <Camera className="h-3 w-3" /> Quick Capture
            </button>
            <button
              type="button"
              onClick={() => (detail.expenses.length > 0 ? setShareExpOpen(true) : onAddExpense())}
              className="inline-flex items-center gap-1 rounded-xl border border-line bg-surface-3/60 px-2.5 py-1 text-[11px] font-semibold text-muted transition hover:text-fg"
            >
              <Plus className="h-3 w-3" /> Expense
            </button>
            <button
              type="button"
              onClick={() => setPollOpen(true)}
              className="inline-flex items-center gap-1 rounded-xl border border-line bg-surface-3/60 px-2.5 py-1 text-[11px] font-semibold text-muted transition hover:text-fg"
            >
              <BarChart3 className="h-3 w-3" /> Poll
            </button>
            <button
              type="button"
              onClick={shareLocation}
              className="inline-flex items-center gap-1 rounded-xl border border-line bg-surface-3/60 px-2.5 py-1 text-[11px] font-semibold text-muted transition hover:text-fg"
            >
              <MapPin className="h-3 w-3" /> Share location
            </button>
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendText(text);
          }}
          className="flex gap-2"
        >
          <Input
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              broadcastTyping(true);
              if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
              typingTimerRef.current = setTimeout(() => broadcastTyping(false), 1800);
            }}
            placeholder={`Message ${detail.trip.name} squad… (@ to mention)`}
            maxLength={2000}
            aria-label="Trip chat message"
          />
          <Button type="submit" loading={sending} disabled={!text.trim()} aria-label="Send message">
            <Send className="h-4 w-4 sm:hidden" />
            <span className="hidden sm:inline">Send</span>
          </Button>
        </form>
      </div>

      {/* Pin plan modal */}
      <Modal open={pinOpen} onClose={() => setPinOpen(false)} title="Pin meetup plan" maxWidth="max-w-md">
        <div className="space-y-4">
          <div>
            <Label htmlFor="pin-plan-input">Pinned plan</Label>
            <Input
              id="pin-plan-input"
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value)}
              placeholder="Meet at Girgaon Chowpatty, 5:30 PM"
              maxLength={160}
            />
          </div>
          <div className="flex gap-2">
            <Button variant="ghost" className="flex-1" onClick={() => setPinOpen(false)}>Cancel</Button>
            <Button className="flex-1" onClick={savePinnedPlan}>Save pin</Button>
          </div>
        </div>
      </Modal>

      {/* Create poll modal */}
      <Modal open={pollOpen} onClose={() => setPollOpen(false)} title="Create a poll" maxWidth="max-w-md">
        <div className="space-y-3">
          <div>
            <Label htmlFor="poll-q">Question</Label>
            <Input id="poll-q" value={pollQuestion} onChange={(e) => setPollQuestion(e.target.value)} placeholder="Where do we eat?" maxLength={200} />
          </div>
          <div className="space-y-2">
            <Label>Options</Label>
            {pollOptions.map((opt, idx) => (
              <Input
                key={idx}
                value={opt}
                onChange={(e) => setPollOptions((prev) => prev.map((v, i) => (i === idx ? e.target.value : v)))}
                placeholder={`Option ${idx + 1}`}
                maxLength={80}
              />
            ))}
            {pollOptions.length < 5 && (
              <Button type="button" variant="soft" size="sm" onClick={() => setPollOptions((prev) => [...prev, ""])}>
                + Add option
              </Button>
            )}
          </div>
          <div className="flex gap-2 pt-2">
            <Button variant="ghost" className="flex-1" onClick={() => setPollOpen(false)}>Cancel</Button>
            <Button className="flex-1" onClick={createPoll} loading={sending}>Post poll</Button>
          </div>
        </div>
      </Modal>

      {/* Share expense in chat modal */}
      <Modal open={shareExpOpen} onClose={() => setShareExpOpen(false)} title="Share expense to chat" maxWidth="max-w-md">
        <div className="space-y-2">
          {detail.expenses.filter((e) => !e.isHidden && !e.isPrivate).slice(0, 8).map((e) => (
            <button
              key={e.id}
              type="button"
              onClick={() => shareExpenseCard(e.id)}
              className="flex w-full items-center justify-between rounded-2xl border border-line bg-surface-3/60 px-4 py-3 text-left text-sm transition hover:bg-surface-3"
            >
              <span className="truncate font-semibold">{e.categoryEmoji} {e.title}</span>
              <span className="font-display font-bold tabular-nums">{formatMoney(e.amountMinor, e.currency)}</span>
            </button>
          ))}
          <Button variant="soft" className="w-full" onClick={() => { setShareExpOpen(false); onAddExpense(); }}>
            + Create new expense
          </Button>
        </div>
      </Modal>

      <QuickCaptureModal
        open={captureOpen}
        onClose={() => setCaptureOpen(false)}
        tripId={detail.trip.id}
        onSent={(c) => {
          setUndoCapture({ id: c.id, secondsLeft: 5 });
          loadCaptures();
        }}
      />

      {/* View-once Quick Capture modal */}
      <Modal
        open={Boolean(viewingCapture)}
        onClose={() => setViewingCapture(null)}
        title={viewingCapture ? `Quick Capture from ${memberOf(viewingCapture.senderMemberId)?.displayName ?? "Member"}` : ""}
        subtitle="View-once photo · disappears as soon as you close it."
        maxWidth="max-w-md"
      >
        {viewingCapture && (
          <div className="space-y-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={viewingCapture.url}
              alt={viewingCapture.caption || "Quick Capture"}
              className="max-h-[65dvh] w-full rounded-2xl object-contain bg-surface-3"
              onContextMenu={(e) => e.preventDefault()}
            />
            {viewingCapture.caption && (
              <p className="rounded-xl bg-surface-3/60 px-3 py-2 text-sm">{viewingCapture.caption}</p>
            )}
            <Button className="w-full" onClick={() => setViewingCapture(null)}>Close</Button>
          </div>
        )}
      </Modal>
    </Card>
  );
}
