"use client";

import { useMemo, useState } from "react";
import { ArrowDownLeft, ArrowRight, ArrowUpRight, CheckCircle2, HelpCircle, Sparkles } from "lucide-react";
import { Avatar, Badge, Button, Card, Input, Modal, Progress, Segmented } from "@/components/ui/primitives";
import { useToast } from "@/components/providers";
import { apiPost, errorMessage } from "@/lib/client/api";
import { formatMoney, parseAmountToMinor } from "@/lib/calculations/money";
import { describeBalance } from "@/lib/calculations/balance-engine";
import type { PayerSuggestion, TripDetail } from "@/types/api";

type View = "cards" | "flow" | "table";

export function BalancesTab({ detail }: { detail: TripDetail }) {
  const [view, setView] = useState<View>("cards");
  const [onlyMine, setOnlyMine] = useState(false);
  const [explainOpen, setExplainOpen] = useState(false);
  const [sgAmount, setSgAmount] = useState("");
  const [sgParts, setSgParts] = useState<string[]>(() => detail.members.filter((m) => m.status === "active").map((m) => m.id));
  const [sgLoading, setSgLoading] = useState(false);
  const [sgResult, setSgResult] = useState<PayerSuggestion | null>(null);
  const [sgError, setSgError] = useState<string | null>(null);
  const { toast } = useToast();
  const currency = detail.trip.baseCurrency;
  const fmt = (m: number) => formatMoney(m, currency);
  const me = detail.currentMemberId;
  const ex = detail.myExplanation;

  async function askWhoPays() {
    setSgError(null);
    let amountMinor = 0;
    try {
      amountMinor = parseAmountToMinor(sgAmount || "0");
    } catch {
      setSgError("Enter a valid amount.");
      return;
    }
    if (amountMinor <= 0) {
      setSgError("Enter an amount more than zero.");
      return;
    }
    if (sgParts.length === 0) {
      setSgError("Pick at least one participant.");
      return;
    }
    setSgLoading(true);
    try {
      const res = await apiPost<PayerSuggestion>(`/api/trips/${detail.trip.id}/suggest-payer`, { amountMinor, participantIds: sgParts });
      setSgResult(res.data);
    } catch (err) {
      const message = errorMessage(err);
      setSgError(message);
      toast(message, "error");
    } finally {
      setSgLoading(false);
    }
  }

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
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex min-h-9 cursor-pointer items-center gap-2 text-[13px]">
            <input type="checkbox" checked={onlyMine} onChange={(e) => setOnlyMine(e.target.checked)} className="h-4 w-4 accent-[var(--brand-forest)]" />
            Only show what involves me
          </label>
          <Button size="sm" variant="outline" onClick={() => setExplainOpen(true)}>
            <HelpCircle className="h-3.5 w-3.5" aria-hidden /> Explain my balance
          </Button>
        </div>
      </div>

      {/* ---------- Who should pay next (hypothetical, never saves) ---------- */}
      <Card className="p-4">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-brand-forest" aria-hidden />
          <p className="text-sm font-semibold">Who should pay next?</p>
        </div>
        <p className="mt-1 text-[12px] text-muted">Try a hypothetical bill. Contri checks the current balances and suggests a payer. Nothing is saved.</p>
        <div className="mt-3 grid gap-3 sm:grid-cols-[140px_1fr_auto] sm:items-end">
          <div>
            <label htmlFor="sg-amount" className="text-[11px] font-medium text-muted">Bill amount ({currency})</label>
            <Input id="sg-amount" value={sgAmount} onChange={(e) => setSgAmount(e.target.value.replace(/[^\d.,]/g, ""))} inputMode="decimal" placeholder="0" className="mt-1 h-10" />
          </div>
          <div>
            <p className="text-[11px] font-medium text-muted">Split between</p>
            <div className="mt-1 flex flex-wrap gap-1.5">
              {detail.members.filter((m) => m.status === "active").map((m) => {
                const on = sgParts.includes(m.id);
                return (
                  <button
                    key={m.id}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setSgParts((prev) => (on ? prev.filter((x) => x !== m.id) : [...prev, m.id]))}
                    className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors ${on ? "border-brand-forest bg-brand-forest text-paper" : "border-line bg-surface-3/50 text-muted hover:text-fg"}`}
                  >
                    {m.displayName}
                  </button>
                );
              })}
            </div>
          </div>
          <Button size="sm" onClick={askWhoPays} loading={sgLoading} className="h-10">Suggest a payer</Button>
        </div>
        {sgError && <p className="mt-2 text-[12px] text-brand-coral" role="alert">{sgError}</p>}
        {sgResult && (
          <div className="mt-3 rounded-xl border border-dashed border-line bg-surface p-3" aria-live="polite">
            <p className="text-[13px] font-medium">
              {sgResult.recommendedMemberId ? `Suggested payer: ${detail.members.find((m) => m.id === sgResult.recommendedMemberId)?.displayName ?? "—"}` : "No suggestion available."}
            </p>
            <p className="mt-1 text-[12px] leading-relaxed text-muted">{sgResult.note}</p>
            <ul className="mt-2 space-y-1.5">
              {sgResult.projections.slice(0, 3).map((p) => (
                <li key={p.memberId} className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
                  <span>If <span className="font-medium text-fg">{p.name}</span> pays {fmt(sgResult.amountMinor)}</span>
                  <span className="num text-muted">{p.planCount} payment{p.planCount === 1 ? "" : "s"} · largest balance {fmt(p.maxAbsNetMinor)}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </Card>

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

      {/* ---------- Explain my balance ---------- */}
      <Modal
        open={explainOpen}
        onClose={() => setExplainOpen(false)}
        title="Explain my balance"
        subtitle={`${ex.memberName} · ${detail.trip.name}`}
        maxWidth="max-w-xl"
      >
        <div className="space-y-5">
          <p className="text-[13px] leading-relaxed text-muted">
            Every line below comes from your trip&apos;s saved expenses and payments. Pending payments are shown separately and do not change your confirmed balance.
          </p>

          <div>
            <p className="eyebrow">Expenses you paid for or shared</p>
            {ex.expenses.length === 0 ? (
              <p className="mt-2 text-[13px] text-muted">No shared expenses involve you yet.</p>
            ) : (
              <ul className="mt-2 divide-y divide-line rounded-xl border border-line bg-surface-2">
                {ex.expenses.map((row) => (
                  <li key={row.expenseId} className="px-3.5 py-2.5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-[13px] font-medium">{row.categoryEmoji} {row.title}</p>
                        <p className="text-[11px] text-muted">
                          You paid <span className="num">{fmt(row.paidMinor)}</span> · your share <span className="num">{fmt(row.shareMinor)}</span>
                        </p>
                      </div>
                      <span className={`num shrink-0 text-[13px] font-semibold ${row.netMinor > 0 ? "text-brand-green" : row.netMinor < 0 ? "text-brand-coral" : "text-muted"}`}>
                        {row.netMinor > 0 ? "+" : row.netMinor < 0 ? "−" : ""}{fmt(Math.abs(row.netMinor))}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <dl className="space-y-1.5 rounded-xl border border-line bg-surface p-3.5 text-[13px]">
            <div className="flex justify-between gap-3"><dt className="text-muted">Paid for shared bills</dt><dd className="num font-medium">+{fmt(ex.paidMinor)}</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-muted">Your share of shared bills</dt><dd className="num font-medium">−{fmt(ex.shareMinor)}</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-muted">Confirmed payments you sent</dt><dd className="num font-medium">+{fmt(ex.sentMinor)}</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-muted">Confirmed payments you received</dt><dd className="num font-medium">−{fmt(ex.receivedMinor)}</dd></div>
            <div className="flex justify-between gap-3 border-t border-line pt-1.5">
              <dt className="font-semibold">Final confirmed balance</dt>
              <dd className={`num font-display text-base font-semibold ${ex.netMinor > 0 ? "text-brand-green" : ex.netMinor < 0 ? "text-brand-coral" : "text-muted"}`}>
                {ex.netMinor > 0 ? "+" : ex.netMinor < 0 ? "−" : ""}{fmt(Math.abs(ex.netMinor))} {ex.netMinor > 0 ? "to receive" : ex.netMinor < 0 ? "to pay" : "square"}
              </dd>
            </div>
          </dl>

          {(ex.settlementsSent.length > 0 || ex.settlementsReceived.length > 0) && (
            <div>
              <p className="eyebrow">Confirmed payments</p>
              <ul className="mt-2 space-y-1.5 text-[13px]">
                {ex.settlementsSent.map((s) => (
                  <li key={s.settlementId} className="flex justify-between gap-3"><span>Sent to {s.name}</span><span className="num">{fmt(s.amountMinor)}</span></li>
                ))}
                {ex.settlementsReceived.map((s) => (
                  <li key={s.settlementId} className="flex justify-between gap-3"><span>Received from {s.name}</span><span className="num">{fmt(s.amountMinor)}</span></li>
                ))}
              </ul>
            </div>
          )}

          {(ex.pendingSent.length > 0 || ex.pendingReceived.length > 0) && (
            <div className="rounded-xl border border-line bg-[color-mix(in_srgb,var(--warning)_10%,var(--surface-2))] p-3.5">
              <p className="text-[12px] font-semibold text-fg">Pending payments (not included in the balance)</p>
              <ul className="mt-2 space-y-1.5 text-[13px]">
                {ex.pendingSent.map((s) => (
                  <li key={s.settlementId} className="flex justify-between gap-3"><span>You recorded {fmt(s.amountMinor)} to {s.name} · waiting for confirmation</span><span className="num text-muted">{fmt(s.amountMinor)}</span></li>
                ))}
                {ex.pendingReceived.map((s) => (
                  <li key={s.settlementId} className="flex justify-between gap-3"><span>{s.name} says they paid you · waiting for your confirmation</span><span className="num text-muted">{fmt(s.amountMinor)}</span></li>
                ))}
              </ul>
              <p className="mt-2 text-[12px] text-muted">Pending sent: <span className="num">{fmt(ex.pendingSentMinor)}</span> · pending to confirm: <span className="num">{fmt(ex.pendingReceivedMinor)}</span></p>
            </div>
          )}
        </div>
      </Modal>
    </div>
  );
}
