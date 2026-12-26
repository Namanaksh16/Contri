"use client";

import { ArrowDownLeft, ArrowUpRight, BarChart3, CheckCircle2, ChevronRight, Clock, ExternalLink, Gamepad2, MapPin, Navigation, Plus, ReceiptText, Share2, UserPlus, Wallet } from "lucide-react";
import { Avatar, Button, Card, Counter, Progress, RingProgress } from "@/components/ui/primitives";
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
  const remainingTone =
    budget.usedPercent >= 100 ? "var(--negative)" : budget.usedPercent >= 90 ? "var(--negative)" : budget.usedPercent >= 70 ? "var(--warning)" : "var(--brand-forest)";

  const actions: { id: QuickAction; label: string; icon: typeof Plus; primary?: boolean }[] = [
    { id: "add", label: "Add expense", icon: Plus, primary: true },
    { id: "member", label: "Add member", icon: UserPlus },
    { id: "settle", label: "Settle up", icon: ReceiptText },
    { id: "report", label: "View report", icon: BarChart3 },
    { id: "game", label: "Play a game", icon: Gamepad2 },
    { id: "share", label: "Share trip", icon: Share2 },
  ];

  return (
    <div className="space-y-5">
      {/* ---------- Position + budget ---------- */}
      <div className="grid gap-5 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="eyebrow">Your position</p>
            <span
              className={`inline-flex items-center gap-1.5 text-[13px] font-medium ${
                detail.myNetMinor > 0 ? "text-brand-green" : detail.myNetMinor < 0 ? "text-brand-coral" : "text-muted"
              }`}
            >
              {detail.myNetMinor > 0 && <ArrowDownLeft className="h-4 w-4" aria-hidden />}
              {detail.myNetMinor < 0 && <ArrowUpRight className="h-4 w-4" aria-hidden />}
              {detail.myNetMinor === 0 && <CheckCircle2 className="h-4 w-4" aria-hidden />}
              {detail.myNetMinor > 0 ? "You'll receive" : detail.myNetMinor < 0 ? "You owe" : "All square"}
            </span>
          </div>

          <p
            className={`mt-2 font-display text-[2.6rem] font-semibold leading-none tracking-tight sm:text-[3.1rem] ${
              detail.myNetMinor > 0 ? "text-brand-green" : detail.myNetMinor < 0 ? "text-brand-coral" : "text-fg"
            }`}
          >
            {detail.myNetMinor === 0 ? (
              fmt(0)
            ) : (
              <>
                <span aria-hidden>{detail.myNetMinor > 0 ? "+" : "−"}</span>
                <Counter value={Math.abs(detail.myNetMinor)} format={(v) => formatMoney(v, currency)} />
              </>
            )}
          </p>
          <p className="mt-2 max-w-md text-[13px] leading-relaxed text-muted">
            {detail.myNetMinor > 0 && "This is what comes back to you after every shared bill and confirmed payment."}
            {detail.myNetMinor < 0 && "This is what you still need to pay. Confirmed payments only."}
            {detail.myNetMinor === 0 && "Your confirmed balance is zero. Debt-free looks good on you."}
          </p>

          {myPending > 0 && (
            <p className="mt-3 flex items-start gap-2 rounded-xl border border-line bg-surface-3/60 px-3.5 py-2.5 text-[13px] leading-snug">
              <Clock className="mt-0.5 h-4 w-4 shrink-0 text-brand-amber" aria-hidden />
              <span>
                <span className="num font-medium">{fmt(myPending)}</span> is pending confirmation. It counts only after the receiver confirms it.
              </span>
            </p>
          )}

          <dl className="mt-5 grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-line bg-line sm:grid-cols-4">
            <MiniStat label="Total expenses" value={fmt(detail.totalExpensesMinor)} hint={`${detail.expenseCount} bills`} />
            <MiniStat label="Your paid" value={fmt(detail.myPaidMinor)} hint="You covered" />
            <MiniStat label="Your share" value={fmt(detail.myShareMinor)} hint="Based on your splits" />
            <MiniStat label="Group average" value={fmt(avg)} hint="Per member" />
          </dl>
          {avg !== detail.myShareMinor && detail.totalExpensesMinor > 0 && (
            <p className="mt-3 text-[12px] leading-relaxed text-muted">
              The average ({fmt(avg)}) is not your share. Your share is {fmt(detail.myShareMinor)} because some bills had different people or unequal splits.
            </p>
          )}
          {detail.personalSpendMinor > 0 && (
            <p className="mt-2 text-[12px] leading-relaxed text-muted">
              Personal (private) spending in this trip: {fmt(detail.personalSpendMinor)}. It never affects group balances.
            </p>
          )}
        </Card>

        <Card className="flex flex-col items-center justify-center gap-3 text-center lg:col-span-2">
          <p className="eyebrow">Trip budget</p>
          {trip.budgetMinor > 0 ? (
            <>
              <RingProgress value={Math.min(budget.usedPercent, 100)} tone={remainingTone} label={`${budget.usedPercent}%`} sublabel="used" />
              <div>
                <p className="font-display text-lg font-semibold">
                  <span className="num">{fmt(Math.max(budget.remainingMinor, 0))}</span>{" "}
                  <span className="text-[13px] font-normal text-muted">left</span>
                </p>
                <p className="mt-0.5 text-[12px] text-muted">of {fmt(trip.budgetMinor)} planned</p>
              </div>
              {budget.alert && (
                <p className="rounded-lg border border-line bg-surface-3/60 px-3 py-2 text-[12px] leading-snug">{budget.alert}</p>
              )}
            </>
          ) : (
            <>
              <RingProgress value={0} tone="var(--line)" label="—" sublabel="no budget" />
              <p className="max-w-[220px] text-[13px] leading-relaxed text-muted">No budget set for this trip yet. Add one from Edit trip.</p>
            </>
          )}
        </Card>
      </div>

      {/* ---------- Quick actions ---------- */}
      <Card className="p-0">
        <div className="flex items-center justify-between border-b border-line px-4 py-3 sm:px-5">
          <p className="eyebrow">Quick actions</p>
        </div>
        <div className="grid grid-cols-2 gap-px bg-line sm:grid-cols-3 lg:grid-cols-6">
          {actions.map((a) => (
            <button
              key={a.id}
              onClick={() => onAction(a.id)}
              className={`flex min-h-[64px] items-center gap-2.5 px-4 py-3 text-left text-[13px] font-medium transition-colors hover:bg-surface-3 ${
                a.primary ? "bg-[color-mix(in_srgb,var(--lime)_22%,var(--surface-2))]" : "bg-surface-2"
              }`}
            >
              <a.icon className="h-4 w-4 shrink-0 text-brand-forest" aria-hidden />
              <span>{a.label}</span>
            </button>
          ))}
        </div>
      </Card>

      <div className="grid gap-5 lg:grid-cols-5">
        {/* ---------- Settlement progress ---------- */}
        <Card className="min-w-0 lg:col-span-2">
          <div className="flex items-center justify-between gap-2">
            <p className="eyebrow">Settlement progress</p>
            <span className="num font-display text-xl font-semibold">{detail.progress}%</span>
          </div>
          <Progress className="mt-3 h-2" value={detail.progress} tone={detail.progress === 100 ? "green" : "forest"} />
          <p className="mt-2 text-[12px] text-muted">
            {balances.filter((b) => b.netMinor === 0).length} of {balances.length} members square
          </p>
          <div className="mt-4 space-y-1.5">
            {detail.plan.transfers.length === 0 ? (
              <p className="flex items-center gap-2 rounded-xl border border-line bg-surface-3/60 px-3 py-2.5 text-[13px] font-medium text-brand-green">
                <CheckCircle2 className="h-4 w-4" aria-hidden /> Everyone&apos;s square.
              </p>
            ) : (
              detail.plan.transfers.slice(0, 3).map((t) => {
                const from = detail.members.find((m) => m.id === t.fromMemberId);
                const to = detail.members.find((m) => m.id === t.toMemberId);
                return (
                  <div key={`${t.fromMemberId}-${t.toMemberId}`} className="flex items-center gap-2 rounded-lg bg-surface-3/60 px-2.5 py-2 text-[12px]">
                    <Avatar name={from?.displayName ?? "?"} color={from?.avatarColor} emoji={from?.emoji} size="xs" />
                    <span className="truncate font-medium">{from?.displayName}</span>
                    <span className="text-muted" aria-label="pays">→</span>
                    <Avatar name={to?.displayName ?? "?"} color={to?.avatarColor} emoji={to?.emoji} size="xs" />
                    <span className="truncate font-medium">{to?.displayName}</span>
                    <span className="num ml-auto font-semibold">{fmt(t.amountMinor)}</span>
                  </div>
                );
              })
            )}
            {detail.plan.transfers.length > 3 && (
              <p className="px-1 pt-1 text-[12px] text-muted">+{detail.plan.transfers.length - 3} more payments in the full plan.</p>
            )}
          </div>
          <Button variant="outline" size="sm" className="mt-4 w-full" onClick={() => onGoTab("settle")}>
            Open settle up <ChevronRight className="h-3.5 w-3.5" aria-hidden />
          </Button>
        </Card>

        {/* ---------- Recent activity ---------- */}
        <Card className="min-w-0 lg:col-span-3">
          <div className="mb-3 flex items-center justify-between">
            <p className="eyebrow">Recent activity</p>
            <button onClick={() => onGoTab("expenses")} className="text-[12px] font-medium text-brand-forest hover:underline">View expenses</button>
          </div>
          {detail.activities.length === 0 ? (
            <p className="rounded-xl border border-dashed border-line px-4 py-6 text-center text-[13px] text-muted">No activity yet. Add a bill and it will show up here.</p>
          ) : (
            <ul className="max-h-80 divide-y divide-line overflow-y-auto pr-1">
              {detail.activities.slice(0, 12).map((a) => {
                const actor = detail.members.find((m) => m.id === a.actorMemberId);
                return (
                  <li key={a.id} className="flex items-start gap-3 py-2.5 first:pt-0">
                    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-line bg-surface-3 text-base" aria-hidden>{a.emoji}</span>
                    <div className="min-w-0 flex-1">
                      <p className="text-[13px] leading-snug">
                        {actor && <span className="font-medium">{actor.displayName} </span>}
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

      {/* ---------- Location ---------- */}
      <Card className="p-0">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-5">
          <div className="flex min-w-0 items-center gap-2.5">
            <MapPin className="h-4 w-4 shrink-0 text-brand-forest" aria-hidden />
            <div className="min-w-0">
              <p className="text-sm font-medium">Location</p>
              <p className="truncate text-[12px] text-muted">
                {trip.destination ? trip.destination : "Add a destination in Edit trip to pin it on the map."}
              </p>
            </div>
          </div>
          {trip.destination && (
            <div className="flex flex-wrap gap-2">
              <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(trip.destination)}`} target="_blank" rel="noreferrer">
                <Button size="sm" variant="outline"><ExternalLink className="h-3.5 w-3.5" aria-hidden /> Maps</Button>
              </a>
              <a href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(trip.destination)}`} target="_blank" rel="noreferrer">
                <Button size="sm" variant="outline"><Navigation className="h-3.5 w-3.5" aria-hidden /> Directions</Button>
              </a>
              <Button size="sm" variant="outline" onClick={() => onGoTab("chat")}>
                <MapPin className="h-3.5 w-3.5" aria-hidden /> Share pin in chat
              </Button>
            </div>
          )}
        </div>
        {trip.destination && (
          <div className="border-t border-line">
            <iframe
              title={`Map of ${trip.destination}`}
              src={`https://maps.google.com/maps?q=${encodeURIComponent(trip.destination)}&t=&z=12&ie=UTF8&iwloc=&output=embed`}
              className="h-52 w-full border-0 sm:h-60"
              loading="lazy"
              referrerPolicy="no-referrer-when-downgrade"
            />
          </div>
        )}
      </Card>

      <p className="flex items-center gap-1.5 px-0.5 text-[11px] text-muted">
        <Wallet className="h-3 w-3" aria-hidden /> All amounts are calculated on the server and stored as whole paise.
      </p>
    </div>
  );
}

function MiniStat({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="bg-surface-2 px-3.5 py-3">
      <dt className="text-[11px] font-medium text-muted">{label}</dt>
      <dd className="num mt-0.5 truncate font-display text-[15px] font-semibold">{value}</dd>
      <dd className="text-[11px] text-muted">{hint}</dd>
    </div>
  );
}
