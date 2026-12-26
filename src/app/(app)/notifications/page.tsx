"use client";

import { useState } from "react";
import Link from "next/link";
import { BellOff, CheckCheck, RefreshCw } from "lucide-react";
import { Badge, Button, Card, EmptyState, Segmented, Skeleton } from "@/components/ui/primitives";
import { useToast } from "@/components/providers";
import { useFetch } from "@/hooks/useApi";
import { apiPost, errorMessage } from "@/lib/client/api";
import { timeAgo } from "@/lib/utils";

interface NotificationItem {
  id: string;
  title: string;
  message: string;
  emoji: string;
  tripId: string | null;
  isRead: boolean;
  createdAt: string;
}

export default function NotificationsPage() {
  const { toast } = useToast();
  const { data, loading, error, reload } = useFetch<{ notifications: NotificationItem[]; unread: number }>("/api/notifications");
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState<"all" | "unread">("all");

  async function markAll() {
    setBusy(true);
    try {
      await apiPost("/api/notifications");
      toast("All notifications marked as read.");
      reload();
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-muted">Inbox</p>
          <h1 className="mt-1 font-display text-3xl font-bold sm:text-4xl">Notifications</h1>
          <p className="mt-1 text-xs text-muted">Missed or swiped-away push notifications are saved here too.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Segmented
            value={filter}
            onChange={(v) => setFilter(v as "all" | "unread")}
            options={[
              { value: "all", label: "All" },
              { value: "unread", label: `Unread${data ? ` (${data.unread})` : ""}` },
            ]}
          />
          <Button size="sm" variant="outline" onClick={reload} aria-label="Refresh notifications">
            <RefreshCw className="h-3.5 w-3.5" />
          </Button>
          {data && data.unread > 0 && (
            <Button size="sm" variant="soft" onClick={markAll} loading={busy}><CheckCheck className="h-4 w-4" /> Mark all read</Button>
          )}
        </div>
      </div>

      {loading ? (
        <div className="space-y-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-20" />)}</div>
      ) : error ? (
        <EmptyState emoji="📡" title="Could not load notifications" hint={error} />
      ) : !data || data.notifications.length === 0 ? (
        <EmptyState emoji="🕊️" title="Nothing here. Enjoy the peace." hint="New expenses, payment confirmations and achievements will show up here." />
      ) : (
        <div className="space-y-2.5">
          {(filter === "unread" ? data.notifications.filter((n) => !n.isRead) : data.notifications).map((n) => (
            <Card key={n.id} className={`flex items-start gap-3 p-4 ${n.isRead ? "opacity-70" : "border-brand-purple/40"}`}>
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-surface-3 text-xl" aria-hidden>{n.emoji}</span>
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-2 text-sm font-semibold">
                  {n.title}
                  {!n.isRead && <Badge tone="lime">New</Badge>}
                </p>
                <p className="mt-0.5 text-sm text-muted">{n.message}</p>
                <p className="mt-1 text-[11px] text-muted">{timeAgo(n.createdAt)}</p>
              </div>
              {n.tripId && (
                <Link href={`/trips/${n.tripId}`} className="shrink-0 text-xs font-bold text-brand-lime hover:underline">Open trip</Link>
              )}
            </Card>
          ))}
        </div>
      )}
      <p className="flex items-center gap-2 text-xs text-muted"><BellOff className="h-3.5 w-3.5" /> Notification links never include private expenses or payment identifiers.</p>
    </div>
  );
}
