"use client";

import { useMemo, useState } from "react";
import { ArrowRight } from "lucide-react";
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

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Segmented<View>
          value={view}
          onChange={setView}
          options={[
            { value: "cards", label: "Simple list" },
            { value: "flow", label: "Money flow" },
            { value: "table", label: "Table" },
          ]}
        />
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={onlyMine} onChange={(e) => setOnlyMine(e.target.checked)} className="h-4 w-4 accent-[#C6FF3D]" />
          Only show payments involving me
        </label>
      </div>

      {detail.balances.every((b) => b.netMinor === 0) && detail.totalExpensesMinor > 0 && (
        <Card className="flex items-center gap-3 border-brand-lime/30 bg-brand-lime/10">
          <span className="text-2xl" aria-hidden>😎</span>
          <div>
            <p className="font-display font-bold text-brand-lime">Debt-free looks good on you</p>
            <p className="text-xs text-muted">Every member&apos;s confirmed balance is zero.</p>
          </div>
        </Card>
      )}

      {view === "cards" && (
        <div className="grid gap-4 md:grid-cols-2">
          {members.map((m) => {
            const b = detail.balances.find((x) => x.memberId === m.id);
            if (!b) return null;
            const contribution = totalPaid > 0 ? Math.round((b.paidMinor / totalPaid) * 100) : 0;
            const tone = b.netMinor > 0 ? "border-brand-lime/40 bg-brand-lime/[0.06]" : b.netMinor < 0 ? "border-brand-coral/40 bg-brand-coral/[0.06]" : "border-line";
            return (
              <Card key={m.id} className={`${tone} ${m.status === "inactive" ? "opacity-60" : ""}`}>
                <div className="flex items-start gap-3">
                  <Avatar name={m.displayName} color={m.avatarColor} emoji={m.emoji} size="lg" />
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2 font-display text-lg font-bold">
                      {m.displayName}
                      {m.id === me && <Badge tone="purple">You</Badge>}
                      {m.status === "inactive" && <Badge>Inactive</Badge>}
                    </p>
                    <p className="text-xs text-muted">{m.role.charAt(0).toUpperCase() + m.role.slice(1)}{m.isGuest ? " · guest member" : ""}</p>
                  </div>
                  {b.netMinor > 0 && <Badge tone="lime">Will receive</Badge>}
                  {b.netMinor < 0 && <Badge tone="coral">Needs to pay</Badge>}
                  {b.netMinor === 0 && <Badge tone="neutral">Settled ✅</Badge>}
                </div>
                <div className="mt-4 grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-xl bg-surface-3/60 px-2 py-2">
                    <p className="text-[10px] font-bold uppercase text-muted">Paid</p>
                    <p className="mt-0.5 truncate font-display text-sm font-bold tabular-nums">{fmt(b.paidMinor)}</p>
                  </div>
                  <div className="rounded-xl bg-surface-3/60 px-2 py-2">
                    <p className="text-[10px] font-bold uppercase text-muted">Share</p>
                    <p className="mt-0.5 truncate font-display text-sm font-bold tabular-nums">{fmt(b.shareMinor)}</p>
                  </div>
                  <div className="rounded-xl bg-surface-3/60 px-2 py-2">
                    <p className="text-[10px] font-bold uppercase text-muted">Settled</p>
                    <p className="mt-0.5 truncate font-display text-sm font-bold tabular-nums">{fmt(b.sentMinor + b.receivedMinor)}</p>
                  </div>
                </div>
                <p className={`mt-3 font-display text-2xl font-bold tabular-nums ${b.netMinor > 0 ? "text-brand-lime" : b.netMinor < 0 ? "text-brand-coral" : "text-muted"}`}>
                  {b.netMinor === 0 ? fmt(0) : `${b.netMinor > 0 ? "+" : "−"}${fmt(Math.abs(b.netMinor))}`}
                </p>
                <p className="mt-1 text-xs leading-relaxed text-muted">{describeBalance(b, fmt)}</p>
                <div className="mt-3">
                  <div className="mb-1 flex justify-between text-[11px] text-muted">
                    <span>Contribution to group payments</span>
                    <span className="font-semibold text-fg/80">{contribution}%</span>
                  </div>
                  <Progress value={contribution} tone={b.netMinor >= 0 ? "lime" : "coral"} />
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {view === "flow" && (
        <Card>
          <p className="mb-4 text-xs font-bold uppercase tracking-wider text-muted">Who pays whom</p>
          {detail.plan.transfers.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-line px-4 py-10 text-center text-sm text-muted">No payments needed. Everyone is square.</p>
          ) : (
            <div className="space-y-3">
              {detail.plan.transfers
                .filter((t) => !onlyMine || t.fromMemberId === me || t.toMemberId === me)
                .map((t) => {
                  const from = memberOf(t.fromMemberId);
                  const to = memberOf(t.toMemberId);
                  return (
                    <div key={`${t.fromMemberId}-${t.toMemberId}`} className="flex items-center gap-2 rounded-2xl bg-surface-3/50 px-3 py-3 sm:gap-4 sm:px-5">
                      <div className="flex min-w-0 flex-1 items-center gap-2">
                        <Avatar name={nameOf(t.fromMemberId)} color={from?.avatarColor} emoji={from?.emoji} size="md" />
                        <span className="truncate text-sm font-semibold">{from?.displayName}</span>
                      </div>
                      <div className="flex shrink-0 flex-col items-center">
                        <span className="font-display text-sm font-bold tabular-nums text-brand-lime">{fmt(t.amountMinor)}</span>
                        <span className="flex items-center text-brand-lime">
                          <span className="hidden h-px w-10 bg-gradient-to-r from-transparent to-brand-lime sm:block" />
                          <ArrowRight className="h-4 w-4" />
                        </span>
                      </div>
                      <div className="flex min-w-0 flex-1 items-center justify-end gap-2">
                        <span className="truncate text-sm font-semibold">{to?.displayName}</span>
                        <Avatar name={nameOf(t.toMemberId)} color={to?.avatarColor} emoji={to?.emoji} size="md" />
                      </div>
                    </div>
                  );
                })}
            </div>
          )}
          <p className="mt-4 text-xs text-muted">
            {detail.plan.algorithm === "exact" ? "Exact search over small groups" : "Greedy largest-debtor to largest-creditor"} matched {detail.plan.beforeCount} possible obligations into {detail.plan.afterCount} payment{detail.plan.afterCount === 1 ? "" : "s"}
            {detail.plan.savedCount > 0 && `, saving ${detail.plan.savedCount} awkward conversation${detail.plan.savedCount === 1 ? "" : "s"}`}.
            {detail.plan.algorithm === "greedy" && " The greedy method is practical but not always the mathematical minimum."}
          </p>
        </Card>
      )}

      {view === "table" && (
        <Card className="overflow-x-auto p-0">
          <table className="w-full min-w-[560px] text-sm">
            <caption className="sr-only">Member balances</caption>
            <thead>
              <tr className="border-b border-line text-left text-[11px] font-bold uppercase tracking-wider text-muted">
                <th className="px-4 py-3">Member</th>
                <th className="px-4 py-3 text-right">Paid</th>
                <th className="px-4 py-3 text-right">Share</th>
                <th className="px-4 py-3 text-right">Sent</th>
                <th className="px-4 py-3 text-right">Received</th>
                <th className="px-4 py-3 text-right">Net</th>
              </tr>
            </thead>
            <tbody>
              {detail.members
                .filter((m) => !onlyMine || m.id === me)
                .map((m) => {
                  const b = detail.balances.find((x) => x.memberId === m.id);
                  if (!b) return null;
                  return (
                    <tr key={m.id} className="border-b border-line/60 last:border-0">
                      <td className="px-4 py-3">
                        <span className="flex items-center gap-2">
                          <Avatar name={m.displayName} color={m.avatarColor} emoji={m.emoji} size="xs" />
                          <span className="font-semibold">{m.displayName}{m.id === me ? " (you)" : ""}</span>
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums">{fmt(b.paidMinor)}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{fmt(b.shareMinor)}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{fmt(b.sentMinor)}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{fmt(b.receivedMinor)}</td>
                      <td className={`px-4 py-3 text-right font-display font-bold tabular-nums ${b.netMinor > 0 ? "text-brand-lime" : b.netMinor < 0 ? "text-brand-coral" : "text-muted"}`}>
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

