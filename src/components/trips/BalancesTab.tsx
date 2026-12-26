"use client";

import { useMemo, useState } from "react";
import { ArrowDownLeft, ArrowRight, ArrowUpRight, CheckCircle2 } from "lucide-react";
import { Avatar, Badge, Card, Progress, Segmented } from "@/components/ui/primitives";
import { formatMoney } from "@/lib/calculations/money";
import { describeBalance } from "@/lib/calculations/balance-engine";
import type { TripDetail } from "@/types/api";

type View = "cards" | "flow" | "table";

export function BalancesTab({ detail }: { detail: TripDetail }) {
  const [view, setView] = useState<View>("cards");
  const [onlyMine, setOnlyMine] = useState(false);
  const currency = detail.trip.baseCurrency;
  const fmt = (m: number) => formatMoney(m, currency);
  const me = detail.currentMemberId;

  const totalPaid = detail.balances.reduce((s, b) => s + b.paidMinor, 0);
  const members = useMemo(
    () => detail.members.filter((m) => !onlyMine || m.id === me || detail.balances.some((b) => b.memberId === m.id && b.paidMinor + b.shareMinor > 0)),
    [detail.members, detail.balances, onlyMine, me],
  );
  const nameOf = (id: string) => detail.members.find((m) => m.id === id)?.displayName ?? "Unknown";
  const memberOf = (id: string) => detail.members.find((m) => m.id === id);
  const allSquare = detail.balances.every((b) => b.netMinor === 0) && detail.totalExpensesMinor > 0;

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Segmented<View>
          value={view}
          onChange={setView}
          options={[
            { value: "cards", label: "Per member" },
            { value: "flow", label: "Payment plan" },
            { value: "table", label: "Table" },
          ]}
        />
        <label className="flex min-h-9 cursor-pointer items-center gap-2 text-[13px]">
          <input type="checkbox" checked={onlyMine} onChange={(e) => setOnlyMine(e.target.checked)} className="h-4 w-4 accent-[var(--brand-forest)]" />
          Only show what involves me
        </label>
      </div>

      {allSquare && (
        <Card className="flex items-center gap-3 border-brand-green/25 bg-[var(--positive-soft)] py-4">
          <span className="stamp-in grid h-10 w-10 shrink-0 place-items-center rounded-full border-2 border-brand-green text-brand-green">
            <CheckCircle2 className="h-5 w-5" aria-hidden />
          </span>
          <div>
            <p className="font-display font-semibold text-brand-green">Everyone&apos;s square.</p>
            <p className="text-[13px] text-muted">Every member&apos;s confirmed balance is zero.</p>
          </div>
        </Card>
      )}

      {/* ---------- Per-member list ---------- */}
      {view === "cards" && (
        <Card className="overflow-hidden p-0">
          <div className="hidden grid-cols-[minmax(0,1.5fr)_repeat(3,minmax(0,0.7fr))_minmax(0,0.9fr)] gap-3 border-b border-line bg-surface px-5 py-2.5 text-[11px] font-medium text-muted md:grid">
            <span>Member</span>
            <span className="text-right">Paid</span>
            <span className="text-right">Share</span>
            <span className="text-right">Contribution</span>
            <span className="text-right">Balance</span>
          </div>
          <ul className="divide-y divide-line">
            {members.map((m) => {
              const b = detail.balances.find((x) => x.memberId === m.id);
              if (!b) return null;
              const contribution = totalPaid > 0 ? Math.round((b.paidMinor / totalPaid) * 100) : 0;
              return (
                <li key={m.id} className={`px-4 py-4 sm:px-5 ${m.status === "inactive" ? "opacity-60" : ""}`}>
                  <div className="flex flex-wrap items-center gap-3">
                    <Avatar name={m.displayName} color={m.avatarColor} emoji={m.emoji} size="md" />
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-center gap-1.5 text-sm font-medium">
                        <span className="truncate">{m.displayName}</span>
                        {m.id === me && <Badge tone="forest">You</Badge>}
                        {m.status === "inactive" && <Badge>Inactive</Badge>}
                      </p>
                      <p className="text-[12px] text-muted">
                        {m.role.charAt(0).toUpperCase() + m.role.slice(1)}{m.isGuest ? " · guest" : ""}
                      </p>
                    </div>

                    {/* Balance, right aligned on desktop, under name on mobile */}
                    <div className="ml-auto text-right md:order-last md:w-36">
                      <p
                        className={`num flex items-center justify-end gap-1 font-display text-[1.35rem] font-semibold leading-none ${
                          b.netMinor > 0 ? "text-brand-green" : b.netMinor < 0 ? "text-brand-coral" : "text-muted"
                        }`}
                      >
                        {b.netMinor > 0 && <ArrowDownLeft className="h-4 w-4" aria-hidden />}
                        {b.netMinor < 0 && <ArrowUpRight className="h-4 w-4" aria-hidden />}
                        {b.netMinor === 0 ? fmt(0) : `${b.netMinor > 0 ? "+" : "−"}${fmt(Math.abs(b.netMinor))}`}
                      </p>
                      <p className={`mt-1 text-[12px] font-medium ${b.netMinor > 0 ? "text-brand-green" : b.netMinor < 0 ? "text-brand-coral" : "text-muted"}`}>
                        {b.netMinor > 0 ? "Gets back" : b.netMinor < 0 ? "Owes" : "Square"}
                      </p>
                    </div>

                    <div className="grid w-full grid-cols-3 gap-3 border-t border-line/70 pt-3 md:w-auto md:flex-1 md:border-0 md:pt-0">
                      <div className="md:flex-1 md:text-right">
                        <p className="text-[11px] text-muted md:hidden">Paid</p>
                        <p className="num text-[13px] font-medium">{fmt(b.paidMinor)}</p>
                      </div>
                      <div className="md:flex-1 md:text-right">
                        <p className="text-[11px] text-muted md:hidden">Share</p>
                        <p className="num text-[13px] font-medium">{fmt(b.shareMinor)}</p>
                      </div>
                      <div className="md:w-28">
                        <p className="text-[11px] text-muted md:sr-only">Contribution</p>
                        <div className="flex items-center gap-2 md:flex-col md:items-end md:gap-1">
                          <Progress className="hidden md:block" value={contribution} tone={b.netMinor >= 0 ? "green" : "coral"} />
                          <span className="num text-[13px] font-medium md:text-[11px] md:text-muted">{contribution}%</span>
                        </div>
                      </div>
                    </div>
                  </div>
                  <p className="mt-2.5 text-[12px] leading-relaxed text-muted">{describeBalance(b, fmt)}</p>
                </li>
              );
            })}
          </ul>
          <p className="border-t border-line bg-surface px-5 py-2.5 text-[12px] text-muted">
            Balance = paid − share + confirmed payments sent − confirmed payments received. Pending payments are not included.
          </p>
        </Card>
      )}

      {/* ---------- Payment plan ---------- */}
      {view === "flow" && (
        <Card className="p-0">
          <div className="flex items-center justify-between border-b border-line px-4 py-3 sm:px-5">
            <p className="eyebrow">Who pays whom</p>
            <span className="text-[12px] text-muted">{detail.plan.afterCount} payment{detail.plan.afterCount === 1 ? "" : "s"}</span>
          </div>
          {detail.plan.transfers.length === 0 ? (
            <p className="px-4 py-10 text-center text-[13px] text-muted sm:px-5">No payments needed. Everyone&apos;s square.</p>
          ) : (
            <ul className="divide-y divide-line">
              {detail.plan.transfers
                .filter((t) => !onlyMine || t.fromMemberId === me || t.toMemberId === me)
                .map((t) => {
                  const from = memberOf(t.fromMemberId);
                  const to = memberOf(t.toMemberId);
                  return (
                    <li key={`${t.fromMemberId}-${t.toMemberId}`} className="flex items-center gap-2 px-4 py-3.5 sm:gap-4 sm:px-5">
                      <div className="flex min-w-0 flex-1 items-center gap-2.5">
                        <Avatar name={nameOf(t.fromMemberId)} color={from?.avatarColor} emoji={from?.emoji} size="sm" />
                        <div className="min-w-0">
                          <p className="truncate text-[13px] font-medium">{from?.displayName}</p>
                          <p className="text-[11px] text-muted">sends</p>
                        </div>
                      </div>
                      <div className="flex shrink-0 flex-col items-center">
                        <span className="num font-display text-[15px] font-semibold">{fmt(t.amountMinor)}</span>
                        <ArrowRight className="mt-0.5 h-3.5 w-3.5 text-muted" aria-hidden />
                      </div>
                      <div className="flex min-w-0 flex-1 items-center justify-end gap-2.5 text-right">
                        <div className="min-w-0">
                          <p className="truncate text-[13px] font-medium">{to?.displayName}</p>
                          <p className="text-[11px] text-muted">receives</p>
                        </div>
                        <Avatar name={nameOf(t.toMemberId)} color={to?.avatarColor} emoji={to?.emoji} size="sm" />
                      </div>
                    </li>
                  );
                })}
            </ul>
          )}
          <p className="border-t border-line bg-surface px-4 py-3 text-[12px] leading-relaxed text-muted sm:px-5">
            {detail.plan.algorithm === "exact" ? "Exact search over this small group" : "Greedy largest-debtor to largest-creditor"} turned {detail.plan.beforeCount} possible obligations into {detail.plan.afterCount} payment{detail.plan.afterCount === 1 ? "" : "s"}
            {detail.plan.savedCount > 0 && `, saving ${detail.plan.savedCount} awkward conversation${detail.plan.savedCount === 1 ? "" : "s"}`}.
            {detail.plan.algorithm === "greedy" && " Greedy works well, but it is not always the mathematical minimum."}
          </p>
        </Card>
      )}

      {/* ---------- Table ---------- */}
      {view === "table" && (
        <Card className="overflow-x-auto p-0">
          <table className="w-full min-w-[600px] text-sm">
            <caption className="sr-only">Member balances</caption>
            <thead>
              <tr className="border-b border-line text-left text-[11px] font-medium text-muted">
                <th scope="col" className="px-4 py-3 font-medium">Member</th>
                <th scope="col" className="px-4 py-3 text-right font-medium">Paid</th>
                <th scope="col" className="px-4 py-3 text-right font-medium">Share</th>
                <th scope="col" className="px-4 py-3 text-right font-medium">Sent</th>
                <th scope="col" className="px-4 py-3 text-right font-medium">Received</th>
                <th scope="col" className="px-4 py-3 text-right font-medium">Net</th>
              </tr>
            </thead>
            <tbody>
              {detail.members
                .filter((m) => !onlyMine || m.id === me)
                .map((m) => {
                  const b = detail.balances.find((x) => x.memberId === m.id);
                  if (!b) return null;
                  return (
                    <tr key={m.id} className="border-b border-line/70 last:border-0">
                      <td className="px-4 py-3">
                        <span className="flex items-center gap-2">
                          <Avatar name={m.displayName} color={m.avatarColor} emoji={m.emoji} size="xs" />
                          <span className="font-medium">{m.displayName}{m.id === me ? " (you)" : ""}</span>
                        </span>
                      </td>
                      <td className="num px-4 py-3 text-right tabular-nums">{fmt(b.paidMinor)}</td>
                      <td className="num px-4 py-3 text-right tabular-nums">{fmt(b.shareMinor)}</td>
                      <td className="num px-4 py-3 text-right tabular-nums">{fmt(b.sentMinor)}</td>
                      <td className="num px-4 py-3 text-right tabular-nums">{fmt(b.receivedMinor)}</td>
                      <td className={`num px-4 py-3 text-right font-display font-semibold tabular-nums ${b.netMinor > 0 ? "text-brand-green" : b.netMinor < 0 ? "text-brand-coral" : "text-muted"}`}>
                        {b.netMinor > 0 ? "+" : ""}{fmt(b.netMinor)}
                      </td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}
