"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { motion } from "framer-motion";
import {
  Archive, ArchiveRestore, Copy, MapPin, MoreHorizontal, Pin, Plus, QrCode, Search, Trash2, TrendingDown, TrendingUp, Wallet,
} from "lucide-react";
import { InviteScannerModal } from "@/components/trips/InviteScannerModal";
import { UpiSetupModal } from "@/components/auth/UpiSetupModal";
import { AvatarStack, Badge, Button, Card, ConfirmDialog, Counter, EmptyState, Input, Progress, Select, Skeleton } from "@/components/ui/primitives";
import { useFetch } from "@/hooks/useApi";
import { apiDelete, apiPost, errorMessage } from "@/lib/client/api";
import { useToast } from "@/components/providers";
import { formatMoney } from "@/lib/calculations/money";
import { coverGradient } from "@/lib/constants/categories";
import { formatDateRange, timeAgo } from "@/lib/utils";
import type { TripDetail, TripSummary } from "@/types/api";

interface MeResponse {
  user: { id: string; fullName: string; xp: number; isDemo: boolean; level: { level: number; title: string; progress: number } };
  stats: { tripCount: number; activeTripCount: number; favoriteCategory: string | null };
}

const STATUS_TONE: Record<string, "lime" | "blue" | "purple" | "pink" | "neutral"> = {
  active: "lime",
  upcoming: "blue",
  completed: "purple",
  settled: "pink",
};

export function DashboardClient() {
  const router = useRouter();
  const params = useSearchParams();
  const { toast } = useToast();
  const me = useFetch<MeResponse>("/api/users/me");
  const trips = useFetch<TripSummary[]>("/api/trips");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [sort, setSort] = useState("recent");
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<TripSummary | null>(null);
  const [scanOpen, setScanOpen] = useState(false);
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

  const totalsByCurrency = useMemo(() => {
    const map: Record<string, { owe: number; receive: number; spending: number; pending: number }> = {};
    for (const t of list) {
      if (t.trip.isArchived) continue;
      const cur = t.trip.baseCurrency;
      const bucket = map[cur] ?? { owe: 0, receive: 0, spending: 0, pending: 0 };
      if (t.myBalanceMinor < 0) bucket.owe += -t.myBalanceMinor;
      if (t.myBalanceMinor > 0) bucket.receive += t.myBalanceMinor;
      bucket.pending += Math.abs(t.myBalanceMinor);
      bucket.spending += t.mySpendMinor;
      map[cur] = bucket;
    }
    return map;
  }, [list]);
  const currencies = Object.keys(totalsByCurrency);
  const primaryCurrency = currencies.includes("INR") ? "INR" : currencies[0] ?? "INR";
  const primary = totalsByCurrency[primaryCurrency] ?? { owe: 0, receive: 0, spending: 0, pending: 0 };
  const otherCurrencies = currencies.filter((c) => c !== primaryCurrency);
  const fmt = (m: number) => formatMoney(m, primaryCurrency);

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
    <div className="space-y-7">
      {/* Greeting */}
      <section className="relative overflow-hidden rounded-[28px] border border-line bg-gradient-to-br from-brand-purple/25 via-surface-2 to-brand-blue/15 p-5 sm:p-7">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-muted">Dashboard</p>
            <h1 className="mt-1 font-display text-3xl font-bold sm:text-4xl">Yo {firstName} 👋</h1>
            <p className="mt-1.5 text-sm text-muted sm:text-base">Ready for another financially questionable trip?</p>
          </div>
          <div className="flex gap-2">
            {me.data?.user.isDemo && (
              <Button variant="outline" size="sm" onClick={resetDemo} loading={busy}>Reset demo data</Button>
            )}
            <Button variant="soft" size="sm" onClick={() => setScanOpen(true)} aria-label="Scan invite QR">
              <QrCode className="h-4 w-4" /> Scan Invite
            </Button>
            <Link href="/trips/new" className="hidden sm:block">
              <Button size="sm"><Plus className="h-4 w-4" /> New Trip</Button>
            </Link>
          </div>
        </div>
        {me.data && (
          <div className="mt-4 flex flex-wrap items-center gap-2 text-xs">
            <Badge tone="purple">Level {me.data.user.level.level} · {me.data.user.level.title}</Badge>
            <Badge tone="lime">{me.data.user.xp} XP</Badge>
            {me.data.user.isDemo && <Badge tone="amber">Demo mode · simulated</Badge>}
          </div>
        )}
      </section>

      {/* Summary cards */}
      <section aria-label="Summary" className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3">
        <StatCard label="Total Trips" value={trips.loading ? null : String(list.length)} hint={`${list.filter((t) => !t.trip.isArchived).length} not archived`} icon={<Wallet className="h-4 w-4" />} tone="purple" />
        <StatCard label="Active Trips" value={trips.loading ? null : String(list.filter((t) => !t.trip.isArchived && t.trip.status === "active").length)} hint="Happening right now" icon={<MapPin className="h-4 w-4" />} tone="blue" />
        <StatCard label="Total Pending Amount" value={trips.loading ? null : fmt(primary.pending)} hint="Unsettled across active trips" icon={<MoreHorizontal className="h-4 w-4" />} tone="neutral" />
        <StatCard label="Money You Owe" value={trips.loading ? null : fmt(primary.owe)} hint="Coral means you pay" icon={<TrendingDown className="h-4 w-4" />} tone="coral" valueClass="text-brand-coral" />
        <StatCard label="Money You Will Receive" value={trips.loading ? null : fmt(primary.receive)} hint="Green means you receive" icon={<TrendingUp className="h-4 w-4" />} tone="lime" valueClass="text-brand-lime" />
        <StatCard label="Total Personal Spending" value={trips.loading ? null : fmt(primary.spending)} hint="Your actual share, not the average" icon={<Wallet className="h-4 w-4" />} tone="pink" />
      </section>
      {otherCurrencies.length > 0 && (
        <p className="-mt-3 text-xs text-muted">
          Other currencies are shown separately and never added to {primaryCurrency}:{" "}
          {otherCurrencies.map((c) => `${c} ${formatMoney(totalsByCurrency[c].pending, c)} pending`).join(" · ")}
        </p>
      )}

      {/* Trips */}
      <section id="trips" className="scroll-mt-24">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-2xl font-bold">Your trips</h2>
            <p className="mt-0.5 text-sm text-muted">Pin the favourites. Archive the finished ones.</p>
          </div>
        </div>

        <div className="mb-5 flex flex-col gap-2 sm:flex-row">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search trips or destinations"
              className="pl-10"
              aria-label="Search trips"
            />
          </div>
          <Select value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Filter trips" className="sm:w-40">
            <option value="all">All trips</option>
            <option value="active">Active</option>
            <option value="upcoming">Upcoming</option>
            <option value="completed">Completed</option>
            <option value="settled">Settled</option>
            <option value="archived">Archived</option>
          </Select>
          <Select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort trips" className="sm:w-44">
            <option value="recent">Recently updated</option>
            <option value="name">Name (A–Z)</option>
            <option value="total">Highest total</option>
            <option value="balance">Biggest balance</option>
          </Select>
        </div>

        {trips.loading ? (
          <div className="grid gap-4 md:grid-cols-2">
            {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-64" />)}
          </div>
        ) : trips.error ? (
          <EmptyState emoji="📡" title="Could not load trips" hint={trips.error} action={<Button onClick={trips.reload}>Try again</Button>} />
        ) : filtered.length === 0 ? (
          <EmptyState
            emoji="🛂"
            title={search ? "We looked everywhere. Even under the hotel bed." : "Your passport is waiting for some action."}
            hint={search ? "Try a different trip name or destination." : "Create your first trip and find out who conveniently “forgot” to pay."}
            action={!search ? <Link href="/trips/new"><Button><Plus className="h-4 w-4" /> Create Your First Trip</Button></Link> : undefined}
          />
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {filtered.map((s) => (
              <TripCard
                key={s.trip.id}
                summary={s}
                menuOpen={menuFor === s.trip.id}
                onToggleMenu={() => setMenuFor(menuFor === s.trip.id ? null : s.trip.id)}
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

      {/* Recent activity */}
      <section>
        <h2 className="font-display text-2xl font-bold">Recent activity</h2>
        {latestTrip ? (
          <p className="mt-0.5 text-sm text-muted">Latest updates from {latestTrip.trip.name}</p>
        ) : null}
        <Card className="mt-4">
          {activityDetail.loading ? (
            <div className="space-y-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-10" />)}</div>
          ) : activityDetail.data && activityDetail.data.activities.length > 0 ? (
            <ul className="divide-y divide-line">
              {activityDetail.data.activities.slice(0, 8).map((a) => {
                const actor = activityDetail.data!.members.find((m) => m.id === a.actorMemberId);
                return (
                  <li key={a.id} className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-surface-3 text-lg" aria-hidden>{a.emoji}</span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm leading-snug">
                        {actor && <span className="font-semibold">{actor.displayName} </span>}
                        {a.text}
                      </p>
                      <p className="mt-0.5 text-xs text-muted">{timeAgo(a.createdAt)}</p>
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-sm text-muted">Nothing here. Enjoy the peace.</p>
          )}
        </Card>
      </section>

      {/* Mobile FAB */}
      <Link
        href="/trips/new"
        aria-label="Create a new trip"
        className="fixed bottom-28 right-5 z-30 flex h-14 items-center gap-2 rounded-full bg-brand-lime px-5 font-display text-sm font-bold text-ink shadow-[0_16px_36px_-12px_rgba(198,255,61,0.9)] transition active:scale-95 sm:hidden"
      >
        <Plus className="h-5 w-5" /> New Trip
      </Link>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && tripAction(deleteTarget.trip.id, "delete")}
        title={`Delete "${deleteTarget?.trip.name}"?`}
        message={
          <>
            This removes the trip, its expenses, payments and history for every member. This cannot be undone.
            {deleteTarget && deleteTarget.totalMinor > 0 && (
              <span className="mt-2 block font-semibold text-brand-coral">
                It currently holds {deleteTarget.expenseCount} expenses and {formatMoney(deleteTarget.myBalanceMinor, deleteTarget.trip.baseCurrency)} of your balance.
              </span>
            )}
          </>
        }
        confirmLabel="Delete trip"
        danger
        loading={busy}
      />

      <InviteScannerModal
        open={scanOpen}
        onClose={() => setScanOpen(false)}
        onJoined={() => trips.reload()}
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

function StatCard({
  label, value, hint, icon, tone, valueClass,
}: {
  label: string; value: string | null; hint: string; icon: React.ReactNode; tone: string; valueClass?: string;
}) {
  const toneMap: Record<string, string> = {
    purple: "bg-brand-purple/20 text-violet-300",
    blue: "bg-brand-blue/15 text-sky-300",
    lime: "bg-brand-lime/15 text-brand-lime",
    coral: "bg-brand-coral/15 text-brand-coral",
    pink: "bg-brand-pink/15 text-pink-300",
    neutral: "bg-surface-3 text-muted",
  };
  return (
    <Card className="p-4 sm:p-5">
      <div className="flex items-start justify-between gap-2">
        <p className="text-[11px] font-bold uppercase tracking-wider text-muted sm:text-xs">{label}</p>
        <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-xl ${toneMap[tone]}`}>{icon}</span>
      </div>
      {value === null ? (
        <Skeleton className="mt-3 h-8 w-24" />
      ) : (
        <p className={`mt-2 font-display text-xl font-bold tabular-nums sm:text-2xl ${valueClass ?? ""}`}>{value}</p>
      )}
      <p className="mt-1 text-[11px] text-muted sm:text-xs">{hint}</p>
    </Card>
  );
}

function TripCard({
  summary, menuOpen, onToggleMenu, onAction,
}: {
  summary: TripSummary;
  menuOpen: boolean;
  onToggleMenu: () => void;
  onAction: (a: "pin" | "archive" | "duplicate" | "delete") => void;
}) {
  const { trip } = summary;
  const bal = summary.myBalanceMinor;
  const currency = trip.baseCurrency;
  return (
    <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25 }} className={menuOpen ? "relative z-30" : ""}>
      <Card className="relative p-0">
        <Link href={`/trips/${trip.id}`} className="block overflow-hidden rounded-t-[24px]">
          <div className="relative h-28 p-4 sm:h-32" style={{ background: coverGradient(trip.cover) }}>
            <div className="absolute inset-0 bg-gradient-to-t from-ink/70 via-ink/10 to-transparent" />
            <div className="relative flex h-full flex-col justify-between text-paper">
              <div className="flex items-center gap-2">
                <Badge tone={STATUS_TONE[trip.status] ?? "neutral"} className="bg-ink/50 text-paper backdrop-blur">
                  {trip.status === "settled" ? "Settled" : trip.status.charAt(0).toUpperCase() + trip.status.slice(1)}
                </Badge>
                {trip.isPinned && <Badge tone="lime" className="bg-ink/50 text-brand-lime backdrop-blur"><Pin className="h-3 w-3" /> Pinned</Badge>}
                {trip.isArchived && <Badge className="bg-ink/50 text-paper backdrop-blur">Archived</Badge>}
              </div>
              <div>
                <h3 className="font-display text-xl font-bold leading-tight sm:text-2xl">{trip.emoji} {trip.name}</h3>
                <p className="mt-0.5 flex items-center gap-1 text-xs text-paper/85">
                  <MapPin className="h-3 w-3" /> {trip.destination || "Somewhere fun"} · {formatDateRange(trip.startDate, trip.endDate)}
                </p>
              </div>
            </div>
          </div>
        </Link>
        <div className="space-y-3 p-4 sm:p-5">
          <div className="flex items-center justify-between gap-3">
            <AvatarStack members={summary.members} size="sm" />
            <span className="text-xs font-semibold text-muted">{summary.memberCount} members</span>
          </div>
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-xl bg-surface-3/60 px-2 py-2">
              <p className="text-[10px] font-bold uppercase tracking-wide text-muted">Total</p>
              <p className="mt-0.5 truncate font-display text-sm font-bold tabular-nums">{formatMoney(summary.totalMinor, currency)}</p>
            </div>
            <div className="rounded-xl bg-surface-3/60 px-2 py-2">
              <p className="text-[10px] font-bold uppercase tracking-wide text-muted">Your spending</p>
              <p className="mt-0.5 truncate font-display text-sm font-bold tabular-nums">{formatMoney(summary.mySpendMinor, currency)}</p>
            </div>
            <div className="rounded-xl bg-surface-3/60 px-2 py-2">
              <p className="text-[10px] font-bold uppercase tracking-wide text-muted">{bal > 0 ? "You receive" : bal < 0 ? "You owe" : "Your balance"}</p>
              <p className={`mt-0.5 truncate font-display text-sm font-bold tabular-nums ${bal > 0 ? "text-brand-lime" : bal < 0 ? "text-brand-coral" : "text-muted"}`}>
                {bal === 0 ? "₹0" : formatMoney(Math.abs(bal), currency)}
              </p>
            </div>
          </div>
          <div>
            <div className="mb-1.5 flex items-center justify-between text-[11px] text-muted">
              <span>Settlement progress</span>
              <span className="font-semibold text-fg/80">{summary.progress}% settled</span>
            </div>
            <Progress value={summary.progress} tone={summary.progress === 100 ? "lime" : "purple"} />
          </div>
          <div className="flex items-center justify-between">
            <Link href={`/trips/${trip.id}`}>
              <Button size="sm" variant="soft">Open trip</Button>
            </Link>
            <div className="relative">
              <button
                onClick={onToggleMenu}
                aria-label={`Quick actions for ${trip.name}`}
                aria-expanded={menuOpen}
                className="rounded-xl p-2 text-muted transition hover:bg-surface-3 hover:text-fg"
              >
                <MoreHorizontal className="h-4 w-4" />
              </button>
              {menuOpen && (
                <div className="absolute bottom-10 right-0 z-30 w-48 overflow-hidden rounded-2xl border border-line bg-surface-2 p-1.5 shadow-2xl">
                  <MenuBtn icon={<Pin className="h-4 w-4" />} label={trip.isPinned ? "Unpin trip" : "Pin favourite"} onClick={() => onAction("pin")} />
                  <MenuBtn icon={trip.isArchived ? <ArchiveRestore className="h-4 w-4" /> : <Archive className="h-4 w-4" />} label={trip.isArchived ? "Restore trip" : "Archive trip"} onClick={() => onAction("archive")} />
                  <MenuBtn icon={<Copy className="h-4 w-4" />} label="Duplicate trip" onClick={() => onAction("duplicate")} />
                  <MenuBtn icon={<Trash2 className="h-4 w-4" />} label="Delete trip" danger onClick={() => onAction("delete")} />
                </div>
              )}
            </div>
          </div>
        </div>
      </Card>
    </motion.div>
  );
}

function MenuBtn({ icon, label, onClick, danger }: { icon: React.ReactNode; label: string; onClick: () => void; danger?: boolean }) {
  return (
    <button
      onClick={onClick}
      className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm font-medium transition hover:bg-surface-3 ${danger ? "text-brand-coral" : "text-fg/85"}`}
    >
      {icon}
      {label}
    </button>
  );
}
