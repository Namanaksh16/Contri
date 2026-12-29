"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Archive, ArchiveRestore, ArrowDownLeft, ArrowUpRight, CheckCircle2, ChevronRight, Clock, Copy, MapPin, MoreHorizontal, Pin, Plus, QrCode, Route, Search, Trash2, WifiOff,
} from "lucide-react";
import { InviteScannerModal } from "@/components/trips/InviteScannerModal";
import { TravelTimelineModal } from "@/components/trips/TravelTimelineModal";
import { UpiSetupModal } from "@/components/auth/UpiSetupModal";
import { TravelCalendarCard } from "@/components/trips/TravelCalendarCard";
import { AvatarStack, Badge, Button, Card, ConfirmDialog, EmptyState, Input, Progress, Segmented, Select, Skeleton } from "@/components/ui/primitives";
import { useFetch } from "@/hooks/useApi";
import { apiDelete, apiPost, errorMessage } from "@/lib/client/api";
import { getOfflineTrips, type QueuedOfflineTrip } from "@/lib/client/offline-queue";
import { useToast } from "@/components/providers";
import { formatMoney } from "@/lib/calculations/money";
import { coverGradient } from "@/lib/constants/categories";
import { formatDateRange, timeAgo } from "@/lib/utils";
import type { TripDetail, TripSummary } from "@/types/api";

interface MeResponse {
  user: { id: string; fullName: string; xp: number; isDemo: boolean; level: { level: number; title: string; progress: number } };
  stats: { tripCount: number; activeTripCount: number; favoriteCategory: string | null };
}

type StatusFilter = "all" | "active" | "upcoming" | "completed" | "settled" | "archived";

const STATUS_LABEL: Record<string, string> = {
  active: "Active",
  upcoming: "Upcoming",
  completed: "Completed",
  settled: "Settled",
};

export function DashboardClient() {
  const router = useRouter();
  const params = useSearchParams();
  const { toast } = useToast();
  const me = useFetch<MeResponse>("/api/users/me");
  const trips = useFetch<TripSummary[]>("/api/trips");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<StatusFilter>("all");
  const [sort, setSort] = useState("recent");
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<TripSummary | null>(null);
  const [scanOpen, setScanOpen] = useState(false);
  const [timelineOpen, setTimelineOpen] = useState(false);
  const [upiOpen, setUpiOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const list = trips.data ?? [];
  const latestTrip = useMemo(() => list.find((t) => !t.trip.isArchived) ?? null, [list]);
  const activityDetail = useFetch<TripDetail>(latestTrip ? `/api/trips/${latestTrip.trip.id}` : null);

  const action = params.get("action");
  const welcome = params.get("welcome");
  useEffect(() => {
    if (welcome === "upi") {
      setUpiOpen(true);
      router.replace("/dashboard", { scroll: false });
      return;
    }
    if (!action) return;
    if (action === "add-expense" && latestTrip) {
      router.replace(`/trips/${latestTrip.trip.id}?tab=expenses&add=1`);
    } else if (action === "settle" && latestTrip) {
      router.replace(`/trips/${latestTrip.trip.id}?tab=settle`);
    } else if (action === "quick" && latestTrip) {
      router.replace(`/trips/${latestTrip.trip.id}?tab=expenses&quick=1`);
    } else if (action === "member" && latestTrip) {
      router.replace(`/trips/${latestTrip.trip.id}?tab=members&add=1`);
    } else if (action === "scan" && latestTrip) {
      router.replace(`/trips/${latestTrip.trip.id}?tab=expenses&add=1&scan=1`);
    }
  }, [action, latestTrip, router]);

  useEffect(() => {
    if (!menuFor) return;
    const close = () => setMenuFor(null);
    document.addEventListener("click", close);
    return () => document.removeEventListener("click", close);
  }, [menuFor]);

  const filtered = useMemo(() => {
    let items = [...list];
    if (search.trim()) {
      const s = search.trim().toLowerCase();
      items = items.filter((t) => t.trip.name.toLowerCase().includes(s) || t.trip.destination.toLowerCase().includes(s));
    }
    if (filter === "archived") items = items.filter((t) => t.trip.isArchived);
    else {
      items = items.filter((t) => !t.trip.isArchived);
      if (filter !== "all") items = items.filter((t) => t.trip.status === filter);
    }
    items.sort((a, b) => {
      if (a.trip.isPinned !== b.trip.isPinned) return a.trip.isPinned ? -1 : 1;
      switch (sort) {
        case "name":
          return a.trip.name.localeCompare(b.trip.name);
        case "total":
          return b.totalMinor - a.totalMinor;
        case "balance":
          return Math.abs(b.myBalanceMinor) - Math.abs(a.myBalanceMinor);
        default:
          return b.trip.updatedAt.localeCompare(a.trip.updatedAt);
      }
    });
    return items;
  }, [list, search, filter, sort]);

  const totals = useMemo(() => {
    const map: Record<string, { owe: number; receive: number; spending: number; pendingIn: number; pendingOut: number; pendingCount: number }> = {};
    for (const t of list) {
      if (t.trip.isArchived) continue;
      const cur = t.trip.baseCurrency;
      const bucket = map[cur] ?? { owe: 0, receive: 0, spending: 0, pendingIn: 0, pendingOut: 0, pendingCount: 0 };
      if (t.myBalanceMinor < 0) bucket.owe += -t.myBalanceMinor;
      if (t.myBalanceMinor > 0) bucket.receive += t.myBalanceMinor;
      bucket.spending += t.mySpendMinor;
      bucket.pendingIn += t.myPendingInMinor;
      bucket.pendingOut += t.myPendingOutMinor;
      bucket.pendingCount += t.pendingCount;
      map[cur] = bucket;
    }
    return map;
  }, [list]);

  const currencies = Object.keys(totals);
  const primaryCurrency = currencies.includes("INR") ? "INR" : currencies[0] ?? "INR";
  const primary = totals[primaryCurrency] ?? { owe: 0, receive: 0, spending: 0, pendingIn: 0, pendingOut: 0, pendingCount: 0 };
  const otherCurrencies = currencies.filter((c) => c !== primaryCurrency);
  const fmt = (m: number) => formatMoney(m, primaryCurrency);
  const hasPending = primary.pendingIn > 0 || primary.pendingOut > 0;
  const [offlineTrips, setOfflineTrips] = useState<QueuedOfflineTrip[]>([]);

  useEffect(() => {
    const syncOfflineTrips = () => setOfflineTrips(getOfflineTrips());
    syncOfflineTrips();
    window.addEventListener("contri-offline-queue-change", syncOfflineTrips);
    return () => window.removeEventListener("contri-offline-queue-change", syncOfflineTrips);
  }, []);

  useEffect(() => {
    if (typeof navigator !== "undefined" && !navigator.onLine) return;
    router.prefetch("/trips/new");
    for (const t of list.slice(0, 8)) {
      router.prefetch(`/trips/${t.trip.id}`);
    }
  }, [list, router]);

  async function tripAction(tripId: string, actionName: "pin" | "archive" | "duplicate" | "delete") {
    setBusy(true);
    try {
      if (actionName === "pin") {
        const s = list.find((t) => t.trip.id === tripId);
        const { apiPatch } = await import("@/lib/client/api");
        await apiPatch(`/api/trips/${tripId}`, { isPinned: !s?.trip.isPinned });
        toast(s?.trip.isPinned ? "Unpinned." : "Pinned to the top.");
      } else if (actionName === "archive") {
        const res = await apiPost<unknown>(`/api/trips/${tripId}/archive`);
        toast(res.message ?? "Trip archived.");
      } else if (actionName === "duplicate") {
        const res = await apiPost<TripDetail>(`/api/trips/${tripId}/duplicate`);
        toast(res.message ?? "Trip duplicated.");
        router.push(`/trips/${res.data.trip.id}`);
        return;
      } else {
        await apiDelete(`/api/trips/${tripId}`);
        toast("Trip deleted.");
        setDeleteTarget(null);
      }
      trips.reload();
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setBusy(false);
    }
  }

  async function resetDemo() {
    setBusy(true);
    try {
      await apiPost("/api/auth/demo/reset");
      toast("Demo data reset. Fresh chaos unlocked.");
      trips.reload();
      me.reload();
      activityDetail.reload();
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setBusy(false);
    }
  }

  const firstName = me.data?.user.fullName.split(" ")[0] ?? "there";

  return (
    <div className="space-y-8">
      {/* ---------- Greeting ---------- */}
      <section className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="eyebrow">Overview</p>
          <h1 className="mt-1.5 font-display text-[2rem] font-semibold leading-[1.05] tracking-tight sm:text-4xl">
            Hey {firstName}.
          </h1>
          <p className="mt-1.5 text-sm text-muted">
            {list.length === 0 ? "Your next trip starts here." : "Here is where your money stands before the next trip."}
          </p>
          {me.data && (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <Badge tone="neutral">Level {me.data.user.level.level} · {me.data.user.level.title}</Badge>
              <Badge tone="neutral">{me.data.user.xp} XP</Badge>
              {me.data.user.isDemo && <Badge tone="amber">Demo · simulated data</Badge>}
            </div>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          {me.data?.user.isDemo && (
            <Button variant="outline" size="sm" onClick={resetDemo} loading={busy}>Reset demo data</Button>
          )}
          <Button variant="outline" size="sm" onClick={() => setTimelineOpen(true)}>
            <Route className="h-4 w-4" aria-hidden /> Show my timeline
          </Button>
          <Button variant="outline" size="sm" onClick={() => setScanOpen(true)} aria-label="Scan an invite QR code">
            <QrCode className="h-4 w-4" aria-hidden /> Scan invite
          </Button>
          <Link href="/trips/new">
            <Button size="sm"><Plus className="h-4 w-4" aria-hidden /> New trip</Button>
          </Link>
        </div>
      </section>

      {/* ---------- Editorial financial summary ---------- */}
      <section aria-label="Your money across trips" className="overflow-hidden rounded-2xl border border-line bg-surface-2">
        <div className="grid divide-y divide-line sm:grid-cols-3 sm:divide-x sm:divide-y-0">
          <div className="p-5 sm:p-6">
            <p className="eyebrow">You&apos;ll receive</p>
            <p className="num mt-2 font-display text-[2.1rem] font-semibold leading-none text-brand-green sm:text-[2.4rem]">
              {trips.loading ? "—" : fmt(primary.receive)}
            </p>
            <p className="mt-2 flex items-center gap-1.5 text-[13px] text-muted">
              <ArrowDownLeft className="h-3.5 w-3.5 text-brand-green" aria-hidden />
              Confirmed balance across trips
            </p>
          </div>
          <div className="p-5 sm:p-6">
            <p className="eyebrow">You owe</p>
            <p className="num mt-2 font-display text-[2.1rem] font-semibold leading-none text-brand-coral sm:text-[2.4rem]">
              {trips.loading ? "—" : fmt(primary.owe)}
            </p>
            <p className="mt-2 flex items-center gap-1.5 text-[13px] text-muted">
              <ArrowUpRight className="h-3.5 w-3.5 text-brand-coral" aria-hidden />
              Confirmed balance across trips
            </p>
          </div>
          <div className="p-5 sm:p-6">
            <p className="eyebrow">Waiting for confirmation</p>
            <p className={`num mt-2 font-display text-[2.1rem] font-semibold leading-none sm:text-[2.4rem] ${hasPending ? "" : "text-muted"}`}>
              {trips.loading ? "—" : hasPending ? fmt(primary.pendingIn + primary.pendingOut) : fmt(0)}
            </p>
            <p className="mt-2 flex items-start gap-1.5 text-[13px] text-muted">
              <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
              <span>
                {primary.pendingCount > 0 ? `${primary.pendingCount} pending payment${primary.pendingCount === 1 ? "" : "s"}. ` : "No pending payments. "}
                Not counted until the receiver confirms.
              </span>
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-surface px-5 py-3 sm:px-6">
          <p className="text-[13px] text-muted">
            Your personal spending across active trips: <span className="num font-medium text-fg">{trips.loading ? "—" : fmt(primary.spending)}</span>
          </p>
          {otherCurrencies.length > 0 && (
            <p className="text-[12px] text-muted">
              Other currencies stay separate: {otherCurrencies.map((c) => `${c} ${formatMoney(totals[c].owe + totals[c].receive, c)} open`).join(" · ")}
            </p>
          )}
        </div>
      </section>

      {latestTrip && (
        <section aria-label="Quick actions" className="grid gap-2.5 sm:grid-cols-3">
          <Link href={`/trips/${latestTrip.trip.id}?tab=expenses&add=1`} className="block">
            <Button className="w-full"><Plus className="h-4 w-4" aria-hidden /> Add expense</Button>
          </Link>
          <Link href={`/trips/${latestTrip.trip.id}?tab=expenses&quick=1`} className="block">
            <Button variant="outline" className="w-full">⚡ Quick Contri</Button>
          </Link>
          <Link href={`/trips/${latestTrip.trip.id}?tab=settle`} className="block">
            <Button variant="outline" className="w-full">Settle up</Button>
          </Link>
        </section>
      )}

      <TravelCalendarCard trips={list} />

      {/* ---------- Trips ---------- */}
      <section id="trips" className="scroll-mt-24">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="font-display text-2xl font-semibold">Your trips</h2>
            <p className="mt-0.5 text-sm text-muted">Active trips first. Old ones keep their history.</p>
          </div>
        </div>

        {!trips.loading && !trips.error && list.length > 0 && (
          <div className="mb-5 flex flex-col gap-2.5 lg:flex-row lg:items-center">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search trips or destinations"
                className="pl-9"
                aria-label="Search trips"
              />
            </div>
            <div className="flex items-center gap-2.5">
              <Segmented<StatusFilter>
                value={filter}
                onChange={setFilter}
                className="min-w-0 max-w-full"
                options={[
                  { value: "all", label: "All" },
                  { value: "active", label: "Active" },
                  { value: "upcoming", label: "Upcoming" },
                  { value: "completed", label: "Completed" },
                  { value: "settled", label: "Settled" },
                  { value: "archived", label: "Archived" },
                ]}
              />
              <Select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort trips" className="hidden w-[172px] shrink-0 sm:block">
                <option value="recent">Recently updated</option>
                <option value="name">Name (A–Z)</option>
                <option value="total">Highest total</option>
                <option value="balance">Biggest balance</option>
              </Select>
            </div>
          </div>
        )}

        {offlineTrips.length > 0 && (
          <div className="mb-5 overflow-hidden rounded-2xl border border-amber-500/30 bg-surface-2">
            <div className="flex items-center justify-between gap-2 bg-amber-500/10 px-4 py-2 text-[12px] font-medium text-amber-300">
              <span className="flex items-center gap-1.5">
                <WifiOff className="h-3.5 w-3.5" aria-hidden />
                Pending offline trips ({offlineTrips.length})
              </span>
              <span>Will sync automatically when online</span>
            </div>
            <ul className="divide-y divide-line">
              {offlineTrips.map((item) => (
                <li key={item.id} className="flex items-center justify-between gap-3 px-4 py-3 sm:px-5">
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[10px] border border-line bg-surface text-lg" aria-hidden>
                      {item.emoji}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold">{item.name}</p>
                      <p className="truncate text-xs text-muted">{item.destination || "Saved offline"}</p>
                    </div>
                  </div>
                  <Badge tone="amber">Pending sync</Badge>
                </li>
              ))}
            </ul>
          </div>
        )}

        {trips.loading ? (
          <div className="grid gap-4 md:grid-cols-2">
            {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-60" />)}
          </div>
        ) : trips.error ? (
          <EmptyState emoji="📡" title="Could not load your trips" hint={trips.error} action={<Button onClick={trips.reload}>Try again</Button>} />
        ) : list.length === 0 ? (
          <div className="overflow-hidden rounded-2xl border border-line bg-surface-2">
            <div className="p-6 sm:p-8">
              <p className="eyebrow">Empty passport</p>
              <h3 className="mt-2 max-w-md font-display text-2xl font-semibold leading-tight sm:text-3xl">
                Start with one trip. Even a weekend one.
              </h3>
              <p className="mt-2 max-w-md text-sm leading-relaxed text-muted">
                Add the people, log the first bill, and Contri will do the math. Friends without accounts can join as guests.
              </p>
              <div className="mt-6 flex flex-wrap gap-2.5">
                <Link href="/trips/new"><Button><Plus className="h-4 w-4" aria-hidden /> Create your first trip</Button></Link>
                <Link href="/fun-zone"><Button variant="outline">Look around the Fun Zone</Button></Link>
              </div>
            </div>
            <div className="grid gap-px border-t border-line bg-line sm:grid-cols-3">
              {[
                ["01", "Make a trip", "Name it, set the dates and a budget if you want one."],
                ["02", "Log bills as they happen", "Type them in, or use Quick Contri in English or Hinglish."],
                ["03", "Settle the plan", "See who pays whom. Confirm payments. Close the trip."],
              ].map(([n, title, text]) => (
                <div key={n} className="bg-surface px-5 py-4">
                  <span className="mono text-[11px] text-muted">{n}</span>
                  <p className="mt-1.5 text-sm font-medium">{title}</p>
                  <p className="mt-1 text-[13px] leading-relaxed text-muted">{text}</p>
                </div>
              ))}
            </div>
          </div>
        ) : filtered.length === 0 ? (
          <EmptyState
            emoji="🔎"
            title={search ? `Nothing matches “${search}”` : `No ${filter} trips`}
            hint={search ? "Try another trip name or destination." : "Pick another filter, or start a new trip."}
            action={
              !search ? (
                <Button variant="outline" onClick={() => setFilter("all")}>Show all trips</Button>
              ) : (
                <Button variant="outline" onClick={() => setSearch("")}>Clear search</Button>
              )
            }
          />
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {filtered.map((s) => (
              <TripPostcard
                key={s.trip.id}
                summary={s}
                menuOpen={menuFor === s.trip.id}
                onToggleMenu={(e) => {
                  e.stopPropagation();
                  setMenuFor(menuFor === s.trip.id ? null : s.trip.id);
                }}
                onAction={(a) => {
                  setMenuFor(null);
                  if (a === "delete") setDeleteTarget(s);
                  else tripAction(s.trip.id, a);
                }}
              />
            ))}
          </div>
        )}
      </section>

      {/* ---------- Recent activity ---------- */}
      {latestTrip && (
        <section>
          <div className="mb-3 flex items-baseline justify-between gap-3">
            <h2 className="font-display text-2xl font-semibold">Recent activity</h2>
            <Link href={`/trips/${latestTrip.trip.id}`} className="text-[13px] font-medium text-brand-forest hover:underline">
              Open {latestTrip.trip.name}
            </Link>
          </div>
          <Card className="p-4 sm:p-5">
            {activityDetail.loading ? (
              <div className="space-y-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-9" />)}</div>
            ) : activityDetail.data && activityDetail.data.activities.length > 0 ? (
              <ul className="divide-y divide-line">
                {activityDetail.data.activities.slice(0, 8).map((a) => {
                  const actor = activityDetail.data!.members.find((m) => m.id === a.actorMemberId);
                  return (
                    <li key={a.id} className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
                      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-line bg-surface-3 text-base" aria-hidden>{a.emoji}</span>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm leading-snug">
                          {actor && <span className="font-medium">{actor.displayName} </span>}
                          {a.text}
                        </p>
                        <p className="mt-0.5 text-[12px] text-muted">{timeAgo(a.createdAt)}</p>
                      </div>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="text-sm text-muted">No activity yet. Add a bill and it will show up here.</p>
            )}
          </Card>
        </section>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && tripAction(deleteTarget.trip.id, "delete")}
        title={`Delete “${deleteTarget?.trip.name}”?`}
        message={
          <>
            This removes the trip, its expenses, payments and history for every member. This cannot be undone.
            {deleteTarget && deleteTarget.totalMinor > 0 && (
              <span className="mt-2 block font-medium text-brand-coral">
                It currently holds {deleteTarget.expenseCount} bills and {formatMoney(deleteTarget.myBalanceMinor, deleteTarget.trip.baseCurrency)} of your balance.
              </span>
            )}
          </>
        }
        confirmLabel="Delete trip"
        danger
        loading={busy}
      />

      <InviteScannerModal open={scanOpen} onClose={() => setScanOpen(false)} onJoined={() => trips.reload()} />

      <TravelTimelineModal
        open={timelineOpen}
        onClose={() => setTimelineOpen(false)}
        trips={list}
        currentUserName={me.data?.user.fullName ?? "Traveller"}
      />

      <UpiSetupModal
        open={upiOpen}
        onClose={() => setUpiOpen(false)}
        displayName={me.data?.user.fullName ?? "Contri User"}
        onSaved={() => me.reload()}
      />
    </div>
  );
}

/* ------------------------------ Trip postcard ------------------------------ */
function TripPostcard({
  summary,
  menuOpen,
  onToggleMenu,
  onAction,
}: {
  summary: TripSummary;
  menuOpen: boolean;
  onToggleMenu: (e: React.MouseEvent) => void;
  onAction: (a: "pin" | "archive" | "duplicate" | "delete") => void;
}) {
  const { trip } = summary;
  const bal = summary.myBalanceMinor;
  const currency = trip.baseCurrency;
  const budgetPct = trip.budgetMinor > 0 ? Math.min(100, Math.round((summary.totalMinor / trip.budgetMinor) * 100)) : null;

  return (
    <article className={`relative overflow-hidden rounded-2xl border border-line bg-surface-2 ${menuOpen ? "z-30" : ""}`}>
      <Link href={`/trips/${trip.id}`} className="block focus-visible:outline-offset-[-2px]">
        <div className="relative h-[124px] p-4 sm:h-[136px]" style={{ background: coverGradient(trip.cover) }}>
          <div className="absolute inset-0 bg-gradient-to-t from-ink/75 via-ink/20 to-ink/5" aria-hidden />
          <div className="relative flex h-full flex-col justify-between text-paper">
            <div className="flex items-center gap-1.5">
              <span className="rounded-md border border-paper/20 bg-ink/35 px-2 py-0.5 text-[11px] font-medium backdrop-blur-sm">
                {trip.isArchived ? "Archived" : STATUS_LABEL[trip.status] ?? trip.status}
              </span>
              {trip.isPinned && (
                <span className="inline-flex items-center gap-1 rounded-md border border-paper/20 bg-ink/35 px-2 py-0.5 text-[11px] font-medium text-brand-lime backdrop-blur-sm">
                  <Pin className="h-3 w-3" aria-hidden /> Pinned
                </span>
              )}
              <span className="mono ml-auto text-[11px] text-paper/70">{trip.baseCurrency}</span>
            </div>
            <div className="min-w-0">
              <h3 className="truncate font-display text-[22px] font-semibold leading-tight tracking-tight">
                {trip.emoji} {trip.name}
              </h3>
              <p className="mt-0.5 flex items-center gap-1 truncate text-[12px] text-paper/80">
                <MapPin className="h-3 w-3 shrink-0" aria-hidden />
                <span className="truncate">{trip.destination || "Somewhere fun"} · {formatDateRange(trip.startDate, trip.endDate)}</span>
              </p>
            </div>
          </div>
        </div>
      </Link>

      <div className="border-t border-dashed border-line px-4 pb-4 pt-3.5 sm:px-5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AvatarStack members={summary.members} size="xs" max={5} />
            <span className="text-[12px] text-muted">{summary.memberCount} members</span>
          </div>
          <span className="text-[12px] text-muted">{summary.expenseCount} bills</span>
        </div>

        <div className="mt-3.5 flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="eyebrow">
              {bal > 0 ? "You'll receive" : bal < 0 ? "You owe" : "Your balance"}
            </p>
            <p
              className={`num mt-1 flex items-center gap-1.5 font-display text-[1.65rem] font-semibold leading-none ${
                bal > 0 ? "text-brand-green" : bal < 0 ? "text-brand-coral" : "text-muted"
              }`}
            >
              {bal > 0 && <ArrowDownLeft className="h-4 w-4" aria-hidden />}
              {bal < 0 && <ArrowUpRight className="h-4 w-4" aria-hidden />}
              {bal === 0 && <CheckCircle2 className="h-4 w-4" aria-hidden />}
              {bal === 0 ? "All square" : formatMoney(Math.abs(bal), currency)}
            </p>
          </div>
          <div className="text-right">
            <p className="eyebrow">Trip total</p>
            <p className="num mt-1 font-display text-lg font-semibold leading-none">{formatMoney(summary.totalMinor, currency)}</p>
            <p className="num mt-1 text-[12px] text-muted">Your share {formatMoney(summary.mySpendMinor, currency)}</p>
          </div>
        </div>

        <div className="mt-4">
          {budgetPct !== null ? (
            <>
              <div className="mb-1.5 flex items-center justify-between text-[12px] text-muted">
                <span>Trip budget</span>
                <span className="num">{budgetPct}% of {formatMoney(trip.budgetMinor, currency)}</span>
              </div>
              <Progress value={budgetPct} tone={budgetPct >= 100 ? "coral" : "lime"} />
            </>
          ) : (
            <>
              <div className="mb-1.5 flex items-center justify-between text-[12px] text-muted">
                <span>Settlement progress</span>
                <span className="num">{summary.progress}% settled</span>
              </div>
              <Progress value={summary.progress} tone={summary.progress === 100 ? "green" : "forest"} />
            </>
          )}
        </div>

        <div className="mt-4 flex items-center justify-between border-t border-line pt-3">
          <Link href={`/trips/${trip.id}`} className="inline-flex items-center gap-0.5 text-[13px] font-medium text-brand-forest hover:underline">
            Open trip <ChevronRight className="h-3.5 w-3.5" aria-hidden />
          </Link>
          <div className="relative">
            <button
              onClick={onToggleMenu}
              aria-label={`More actions for ${trip.name}`}
              aria-expanded={menuOpen}
              aria-haspopup="menu"
              className="grid h-9 w-9 place-items-center rounded-lg text-muted transition-colors hover:bg-surface-3 hover:text-fg"
            >
              <MoreHorizontal className="h-4 w-4" />
            </button>
            {menuOpen && (
              <div role="menu" className="absolute bottom-11 right-0 z-30 w-48 rounded-xl border border-line bg-surface-2 p-1.5 shadow-pop">
                <MenuBtn icon={<Pin className="h-4 w-4" />} label={trip.isPinned ? "Unpin trip" : "Pin trip"} onClick={() => onAction("pin")} />
                <MenuBtn icon={trip.isArchived ? <ArchiveRestore className="h-4 w-4" /> : <Archive className="h-4 w-4" />} label={trip.isArchived ? "Restore trip" : "Archive trip"} onClick={() => onAction("archive")} />
                <MenuBtn icon={<Copy className="h-4 w-4" />} label="Duplicate trip" onClick={() => onAction("duplicate")} />
                <MenuBtn icon={<Trash2 className="h-4 w-4" />} label="Delete trip" danger onClick={() => onAction("delete")} />
              </div>
            )}
          </div>
        </div>
      </div>
    </article>
  );
}

function MenuBtn({ icon, label, onClick, danger }: { icon: React.ReactNode; label: string; onClick: () => void; danger?: boolean }) {
  return (
    <button
      role="menuitem"
      onClick={onClick}
      className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[13px] font-medium transition-colors hover:bg-surface-3 ${danger ? "text-brand-coral" : "text-fg/85"}`}
    >
      {icon}
      {label}
    </button>
  );
}
