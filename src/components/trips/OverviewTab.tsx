"use client";

import { ExternalLink, Gamepad2, MapPin, Navigation, Plus, ReceiptText, Share2, UserPlus, Wallet } from "lucide-react";
import { Avatar, Badge, Button, Card, Counter, Progress, RingProgress } from "@/components/ui/primitives";
import { formatMoney } from "@/lib/calculations/money";
import { timeAgo } from "@/lib/utils";
import type { TripDetail } from "@/types/api";

export type QuickAction = "add" | "member" | "settle" | "report" | "game" | "share";

export function OverviewTab({
  detail, onAction, onGoTab,
}: {
  detail: TripDetail;
  onAction: (a: QuickAction) => void;
  onGoTab: (tab: string) => void;
}) {
  const { trip, budget, balances } = detail;
  const currency = trip.baseCurrency;
  const fmt = (m: number) => formatMoney(m, currency);
  const avg = detail.members.length > 0 ? Math.round(detail.totalExpensesMinor / detail.members.length) : 0;
  const myPending = detail.myPendingMinor;
  const remainingTone = budget.usedPercent >= 100 ? "#FF647C" : budget.usedPercent >= 90 ? "#FF8FD0" : budget.usedPercent >= 70 ? "#FFB020" : "#C6FF3D";

  const actions: { id: QuickAction; label: string; emoji: string; icon: typeof Plus; primary?: boolean }[] = [
    { id: "add", label: "Add Expense", emoji: "💸", icon: Plus, primary: true },
    { id: "member", label: "Add Member", emoji: "🫂", icon: UserPlus },
    { id: "settle", label: "Settle Up", emoji: "🤝", icon: ReceiptText },
    { id: "report", label: "View Report", emoji: "📊", icon: Wallet },
    { id: "game", label: "Play a Game", emoji: "🎮", icon: Gamepad2 },
    { id: "share", label: "Share Trip", emoji: "🔗", icon: Share2 },
  ];

  return (
    <div className="space-y-5">
      <div className="grid gap-5 lg:grid-cols-3">
        {/* Budget ring */}
        <Card className="flex flex-col items-center justify-center gap-3 text-center">
          <p className="text-xs font-bold uppercase tracking-wider text-muted">Trip budget</p>
          {trip.budgetMinor > 0 ? (
            <>
              <RingProgress value={Math.min(budget.usedPercent, 100)} tone={remainingTone} label={`${budget.usedPercent}%`} sublabel="used" />
              <div>
                <p className="font-display text-lg font-bold">{fmt(Math.max(budget.remainingMinor, 0))} <span className="text-xs font-medium text-muted">remaining</span></p>
                <p className="mt-0.5 text-xs text-muted">of {fmt(trip.budgetMinor)} planned</p>
              </div>
              {budget.alert && <p className="rounded-xl bg-surface-3/70 px-3 py-2 text-xs font-medium">{budget.alert}</p>}
            </>
          ) : (
            <>
              <RingProgress value={0} tone="#8B5CF6" label="—" sublabel="no budget" />
              <p className="text-xs text-muted">No budget set for this trip yet.</p>
            </>
          )}
        </Card>

        {/* Key numbers */}
        <Card className="lg:col-span-2">
          <div className="flex items-center justify-between">
            <p className="text-xs font-bold uppercase tracking-wider text-muted">Your position</p>
            {detail.myNetMinor > 0 ? (
              <Badge tone="lime">Will receive {fmt(detail.myNetMinor)}</Badge>
            ) : detail.myNetMinor < 0 ? (
              <Badge tone="coral">You owe {fmt(-detail.myNetMinor)}</Badge>
            ) : (
              <Badge tone="neutral">All settled ✅</Badge>
            )}
          </div>
          <p className="mt-2 font-display text-4xl font-bold tabular-nums">
            {detail.myNetMinor === 0 ? fmt(0) : <Counter value={Math.abs(detail.myNetMinor)} format={(v) => formatMoney(v, currency)} className={detail.myNetMinor > 0 ? "text-brand-lime" : "text-brand-coral"} />}
          </p>
          <p className="mt-1 text-xs text-muted">
            {detail.myNetMinor > 0 && "Green means money comes back to you."}
            {detail.myNetMinor < 0 && "Coral means you still need to pay."}
            {detail.myNetMinor === 0 && "Debt-free looks good on you 😎"}
          </p>
          {myPending > 0 && (
            <p className="mt-3 rounded-xl bg-brand-amber/10 px-3 py-2 text-xs font-medium text-amber-300">
              {fmt(myPending)} is pending confirmation. It counts only after the receiver confirms it.
            </p>
          )}
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <MiniStat label="Total expenses" value={fmt(detail.totalExpensesMinor)} hint={`${detail.expenseCount} bills`} />
            <MiniStat label="Average per person" value={fmt(avg)} hint="Group average" />
            <MiniStat label="Your paid" value={fmt(detail.myPaidMinor)} hint="You covered" />
            <MiniStat label="Your actual share" value={fmt(detail.myShareMinor)} hint="Based on your splits" />
          </div>
          {avg !== detail.myShareMinor && detail.totalExpensesMinor > 0 && (
            <p className="mt-3 text-xs text-muted">
              The average ({fmt(avg)}) is not your share. Your actual share is {fmt(detail.myShareMinor)} because some expenses had different participants or unequal splits.
            </p>
          )}
          {detail.personalSpendMinor > 0 && (
            <p className="mt-2 text-xs text-muted">Personal (private) spending in this trip: {fmt(detail.personalSpendMinor)}. It never affects group balances.</p>
          )}
        </Card>
      </div>

      {/* Quick actions */}
      <Card>
        <p className="mb-3 text-xs font-bold uppercase tracking-wider text-muted">Quick actions</p>
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
          {actions.map((a) => (
            <button
              key={a.id}
              onClick={() => onAction(a.id)}
              className={`flex flex-col items-start gap-2 rounded-2xl border p-3 text-left transition hover:-translate-y-0.5 ${a.primary ? "border-brand-lime/50 bg-brand-lime/10" : "border-line bg-surface-3/50 hover:bg-surface-3"}`}
            >
              <span className="text-xl" aria-hidden>{a.emoji}</span>
              <span className="text-xs font-bold">{a.label}</span>
            </button>
          ))}
        </div>
      </Card>

      <div className="grid gap-5 lg:grid-cols-5">
        {/* Settlement progress */}
        <Card className="min-w-0 lg:col-span-2">
          <div className="flex items-center justify-between">
            <p className="text-xs font-bold uppercase tracking-wider text-muted">Settlement progress</p>
            <span className="font-display text-xl font-bold">{detail.progress}%</span>
          </div>
          <Progress className="mt-3 h-2.5" value={detail.progress} tone={detail.progress === 100 ? "lime" : "purple"} />
          <p className="mt-2 text-xs text-muted">
            {balances.filter((b) => b.netMinor === 0).length} of {balances.length} members settled
          </p>
          <div className="mt-4 space-y-2">
            {detail.plan.transfers.length === 0 ? (
              <p className="rounded-xl bg-brand-lime/10 px-3 py-2.5 text-sm font-semibold text-brand-lime">Everyone is settled up! 🎉</p>
            ) : (
              detail.plan.transfers.slice(0, 3).map((t) => {
                const from = detail.members.find((m) => m.id === t.fromMemberId);
                const to = detail.members.find((m) => m.id === t.toMemberId);
                return (
                  <div key={`${t.fromMemberId}-${t.toMemberId}`} className="flex items-center gap-2 rounded-xl bg-surface-3/60 px-3 py-2 text-xs">
                    <Avatar name={from?.displayName ?? "?"} color={from?.avatarColor} emoji={from?.emoji} size="xs" />
                    <span className="truncate font-semibold">{from?.displayName}</span>
                    <span className="text-muted">→</span>
                    <Avatar name={to?.displayName ?? "?"} color={to?.avatarColor} emoji={to?.emoji} size="xs" />
                    <span className="truncate font-semibold">{to?.displayName}</span>
                    <span className="ml-auto font-display font-bold tabular-nums">{fmt(t.amountMinor)}</span>
                  </div>
                );
              })
            )}
          </div>
          <Button variant="soft" size="sm" className="mt-4 w-full" onClick={() => onGoTab("settle")}>Open Settle Up</Button>
        </Card>

        {/* Recent activity */}
        <Card className="min-w-0 lg:col-span-3">
          <div className="mb-3 flex items-center justify-between">
            <p className="text-xs font-bold uppercase tracking-wider text-muted">Recent activity</p>
            <button onClick={() => onGoTab("expenses")} className="text-xs font-bold text-brand-lime hover:underline">View expenses</button>
          </div>
          {detail.activities.length === 0 ? (
            <p className="rounded-xl border border-dashed border-line px-4 py-6 text-center text-sm text-muted">Nothing here. Enjoy the peace.</p>
          ) : (
            <ul className="max-h-80 divide-y divide-line overflow-y-auto pr-1">
              {detail.activities.slice(0, 12).map((a) => {
                const actor = detail.members.find((m) => m.id === a.actorMemberId);
                return (
                  <li key={a.id} className="flex items-start gap-3 py-2.5 first:pt-0">
                    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-surface-3 text-base" aria-hidden>{a.emoji}</span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm leading-snug">
                        {actor && <span className="font-semibold">{actor.displayName} </span>}
                        {a.text}
                      </p>
                      <p className="mt-0.5 text-[11px] text-muted">{timeAgo(a.createdAt)}</p>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </div>

      {/* Trip Map & Directions */}
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <MapPin className="h-4 w-4 text-brand-lime" />
            <div>
              <p className="font-display text-base font-bold">Trip Map & Location</p>
              <p className="text-xs text-muted">
                {trip.destination ? trip.destination : "Add a destination in trip settings to pin it on the map."}
              </p>
            </div>
          </div>
          {trip.destination && (
            <div className="flex flex-wrap gap-2">
              <a
                href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(trip.destination)}`}
                target="_blank"
                rel="noreferrer"
              >
                <Button size="sm" variant="soft">
                  <ExternalLink className="h-3.5 w-3.5" /> Open in Maps
                </Button>
              </a>
              <a
                href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(trip.destination)}`}
                target="_blank"
                rel="noreferrer"
              >
                <Button size="sm" variant="outline">
                  <Navigation className="h-3.5 w-3.5" /> Directions
                </Button>
              </a>
              <Button size="sm" variant="outline" onClick={() => onGoTab("chat")}>
                <MapPin className="h-3.5 w-3.5" /> Share live pin in Chat
              </Button>
            </div>
          )}
        </div>
        {trip.destination && (
          <div className="mt-4 overflow-hidden rounded-2xl border border-line bg-surface-3/40">
            <iframe
              title={`Map of ${trip.destination}`}
              src={`https://maps.google.com/maps?q=${encodeURIComponent(trip.destination)}&t=&z=12&ie=UTF8&iwloc=&output=embed`}
              className="h-56 w-full border-0 sm:h-64"
              loading="lazy"
              referrerPolicy="no-referrer-when-downgrade"
            />
          </div>
        )}
      </Card>
    </div>
  );
}

function MiniStat({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="rounded-2xl bg-surface-3/60 px-3 py-2.5">
      <p className="text-[10px] font-bold uppercase tracking-wide text-muted">{label}</p>
      <p className="mt-0.5 truncate font-display text-base font-bold tabular-nums">{value}</p>
      <p className="text-[10px] text-muted">{hint}</p>
    </div>
  );
}
