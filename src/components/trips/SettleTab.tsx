"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import confetti from "canvas-confetti";
import { ArrowRight, BellRing, Check, CheckCircle2, Copy, CreditCard, Download, ExternalLink, PartyPopper, Share2, Smartphone, X } from "lucide-react";
import { Avatar, Badge, Button, Card, Input, Label, Modal, Select, Textarea } from "@/components/ui/primitives";
import { useToast } from "@/components/providers";
import { apiPost, errorMessage } from "@/lib/client/api";
import { formatMoney, parseAmountToMinor } from "@/lib/calculations/money";
import { PAYMENT_METHODS } from "@/lib/constants/categories";
import { timeAgo } from "@/lib/utils";
import type { TripDetail } from "@/types/api";
import type { PaymentMethod, SettlementRecord } from "@/types";

const STATUS_TONE: Record<string, "amber" | "lime" | "coral" | "neutral"> = {
  pending: "amber",
  confirmed: "lime",
  rejected: "coral",
  cancelled: "neutral",
};
const STATUS_LABEL: Record<string, string> = {
  pending: "Awaiting confirmation",
  confirmed: "Confirmed",
  rejected: "Rejected",
  cancelled: "Cancelled",
};

const PERSONALITIES = [
  { id: "professional", label: "Professional", sample: "Formal and polite." },
  { id: "friendly", label: "Friendly", sample: "Soft nudge with a smile 😊" },
  { id: "funny", label: "Funny", sample: "Wallet nostalgia included 😂" },
  { id: "genz", label: "Gen Z", sample: "Needs its redemption arc 💀" },
  { id: "desi", label: "Desi", sample: "Full Hinglish emotion" },
  { id: "custom", label: "Custom", sample: "Write your own message" },
] as const;

export function SettleTab({ detail, onChanged }: { detail: TripDetail; onChanged: () => void }) {
  const { toast } = useToast();
  const trip = detail.trip;
  const currency = trip.baseCurrency;
  const fmt = (m: number) => formatMoney(m, currency);
  const me = detail.currentMemberId;
  const isManager = detail.role === "owner" || detail.role === "admin";
  const memberOf = (id: string) => detail.members.find((m) => m.id === id);
  const nameOf = (id: string) => memberOf(id)?.displayName ?? "Unknown";

  const [payTarget, setPayTarget] = useState<{ fromMemberId: string; toMemberId: string; amountMinor: number } | null>(null);
  const [payAmount, setPayAmount] = useState("");
  const [payMethod, setPayMethod] = useState<PaymentMethod>("upi");
  const [payRef, setPayRef] = useState("");
  const [payNotes, setPayNotes] = useState("");
  const [upiTarget, setUpiTarget] = useState<{ fromMemberId: string; toMemberId: string; amountMinor: number } | null>(null);
  const [upiId, setUpiId] = useState("");
  const [upiQr, setUpiQr] = useState<string | null>(null);
  const [upiOpened, setUpiOpened] = useState(false);
  const [remindTarget, setRemindTarget] = useState<SettlementRecord | null>(null);
  const [personality, setPersonality] = useState<(typeof PERSONALITIES)[number]["id"]>("friendly");
  const [customMessage, setCustomMessage] = useState("");
  const [remindPreview, setRemindPreview] = useState<string | null>(null);
  const [remindLink, setRemindLink] = useState<string | null>(null);
  const [rejectTarget, setRejectTarget] = useState<SettlementRecord | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [busy, setBusy] = useState(false);
  const idempotency = useMemo(() => crypto.randomUUID(), [payTarget]);

  const pending = detail.settlements.filter((s) => s.status === "pending");
  const history = detail.settlements;
  const fullySettled = detail.plan.transfers.length === 0 && detail.totalExpensesMinor > 0;
  const myPendingToMe = pending.filter((s) => s.toMemberId === me);

  function openPay(t: { fromMemberId: string; toMemberId: string; amountMinor: number }, method: PaymentMethod = "upi") {
    setPayTarget(t);
    setPayAmount((t.amountMinor / 100 % 1 === 0 ? String(t.amountMinor / 100) : (t.amountMinor / 100).toFixed(2)));
    setPayMethod(method);
    setPayRef("");
    setPayNotes("");
  }

  function openUpi(t: { fromMemberId: string; toMemberId: string; amountMinor: number }) {
    setUpiTarget(t);
    const profileUpi = memberOf(t.toMemberId)?.upiId ?? "";
    let saved = "";
    try {
      saved = localStorage.getItem(`contri-upi-${t.toMemberId}`) ?? "";
    } catch { /* ignore */ }
    setUpiId(profileUpi || saved);
    setUpiOpened(false);
  }

  useEffect(() => {
    if (!upiTarget) { setUpiQr(null); return; }
    const id = upiId.trim();
    if (!/^[\w.\-]{2,}@[a-zA-Z]{2,}$/.test(id)) {
      setUpiQr(null);
      return;
    }
    let active = true;
    const amount = (upiTarget.amountMinor / 100).toFixed(2);
    const note = `${trip.name} settlement via Contri`;
    const url = `upi://pay?pa=${encodeURIComponent(id)}&pn=${encodeURIComponent(nameOf(upiTarget.toMemberId))}&am=${amount}&cu=${currency}&tn=${encodeURIComponent(note)}`;
    import("qrcode")
      .then((mod) => mod.toDataURL(url, { width: 320, margin: 1, color: { dark: "#101014", light: "#FFFFFF" } }))
      .then((dataUrl) => { if (active) setUpiQr(dataUrl); })
      .catch(() => { if (active) setUpiQr(null); });
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [upiTarget, upiId]);

  function launchUpi() {
    if (!upiTarget) return;
    const id = upiId.trim();
    if (!/^[\w.\-]{2,}@[a-zA-Z]{2,}$/.test(id)) {
      toast("Enter a valid UPI ID like name@bank.", "error");
      return;
    }
    try {
      localStorage.setItem(`contri-upi-${upiTarget.toMemberId}`, id);
    } catch { /* ignore */ }
    const amount = (upiTarget.amountMinor / 100).toFixed(2);
    const note = `${trip.name} settlement via Contri`;
    const url = `upi://pay?pa=${encodeURIComponent(id)}&pn=${encodeURIComponent(nameOf(upiTarget.toMemberId))}&am=${amount}&cu=${currency}&tn=${encodeURIComponent(note)}`;
    setUpiOpened(true);
    window.location.href = url;
  }

  async function recordPayment() {
    if (!payTarget) return;
    let minor: number;
    try {
      minor = parseAmountToMinor(payAmount);
    } catch (err) {
      toast(errorMessage(err), "error");
      return;
    }
    if (minor <= 0) {
      toast("Enter an amount more than zero.", "error");
      return;
    }
    setBusy(true);
    try {
      await apiPost(`/api/trips/${trip.id}/settlements`, {
        fromMemberId: payTarget.fromMemberId,
        toMemberId: payTarget.toMemberId,
        amountMinor: minor,
        method: payMethod,
        reference: payRef.trim(),
        notes: payNotes.trim(),
        idempotencyKey: idempotency,
      });
      toast("Payment recorded. Waiting for the receiver to confirm.");
      setPayTarget(null);
      setUpiTarget(null);
      onChanged();
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setBusy(false);
    }
  }

  async function confirmPayment(s: SettlementRecord) {
    setBusy(true);
    try {
      const res = await apiPost<TripDetail>(`/api/settlements/${s.id}/confirm`);
      if (res.data.plan.transfers.length === 0) {
        confetti({ particleCount: 150, spread: 90, origin: { y: 0.6 }, colors: ["#D4F568", "#164B36", "#B08A3E", "#F7F6F2"] });
        toast("Payment confirmed. Everyone's square.");
      } else {
        toast("Payment confirmed. One less awkward conversation.");
      }
      onChanged();
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setBusy(false);
    }
  }

  async function rejectPayment() {
    if (!rejectTarget) return;
    setBusy(true);
    try {
      await apiPost(`/api/settlements/${rejectTarget.id}/reject`, { reason: rejectReason.trim() });
      toast("Payment rejected.");
      setRejectTarget(null);
      setRejectReason("");
      onChanged();
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setBusy(false);
    }
  }

  async function cancelPayment(s: SettlementRecord) {
    setBusy(true);
    try {
      await apiPost(`/api/settlements/${s.id}/cancel`);
      toast("Pending payment cancelled.");
      onChanged();
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setBusy(false);
    }
  }

  async function buildReminder() {
    if (!remindTarget) return;
    setBusy(true);
    try {
      const res = await apiPost<{ reminder: { message: string }; waUrl: string }>(`/api/settlements/${remindTarget.id}/remind`, {
        personality,
        customMessage: customMessage.trim() || undefined,
      });
      setRemindPreview(res.data.reminder.message);
      setRemindLink(res.data.waUrl);
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setBusy(false);
    }
  }

  function buildHisabMessage(): string {
    const lines = detail.plan.transfers.map(
      (t) => `• ${nameOf(t.fromMemberId)} → ${nameOf(t.toMemberId)}: ${fmt(t.amountMinor)}`,
    );
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    const link = origin ? `\nSettle here: ${origin}/trips/${trip.id}?tab=settle` : "";
    return [
      `${trip.emoji} ${trip.name} — Final Hisab`,
      `Total spent: ${fmt(detail.totalExpensesMinor)} · ${detail.members.length} friends`,
      "",
      ...lines,
      "",
      `Just ${detail.plan.transfers.length} payment${detail.plan.transfers.length === 1 ? "" : "s"} and we're done!${link}`,
      "Settled with Contri 💚",
    ].join("\n");
  }

  async function copyHisab() {
    try {
      await navigator.clipboard.writeText(buildHisabMessage());
      toast("Final hisab copied for WhatsApp!");
    } catch {
      toast("Could not copy automatically. Use the WhatsApp button instead.", "error");
    }
  }

  return (
    <div className="space-y-6">
      {/* Celebration */}
      {fullySettled ? (
        <Card className="relative overflow-hidden border-brand-forest bg-brand-forest p-6 text-paper sm:p-9">
          <div className="flex flex-col items-start gap-5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="mono text-[11px] font-semibold uppercase tracking-[0.14em] text-paper/65">Settle up · {trip.name}</p>
              <h2 className="mt-2 font-display text-[2.2rem] font-semibold leading-[1.02] tracking-tight sm:text-[2.9rem]">
                Everyone&apos;s square.
              </h2>
              <p className="mt-2 max-w-md text-sm leading-relaxed text-paper/75">
                Every confirmed balance is zero. Total trip damage: <span className="num font-medium text-paper">{fmt(detail.totalExpensesMinor)}</span>.
              </p>
            </div>
            <span className="stamp-in inline-flex shrink-0 items-center gap-2 rounded-lg border-2 border-brand-lime px-3.5 py-2 mono text-[12px] font-semibold uppercase tracking-[0.12em] text-brand-lime" aria-hidden>
              <CheckCircle2 className="h-4 w-4" /> Settled
            </span>
          </div>
          <div className="mt-7 flex flex-wrap gap-2 border-t border-paper/20 pt-5">
            <a href={`/api/trips/${trip.id}/export/csv`}>
              <Button size="sm" variant="soft" className="bg-paper/10 text-paper hover:bg-paper/20"><Download className="h-4 w-4" aria-hidden /> Final report</Button>
            </a>
            <a
              target="_blank"
              rel="noreferrer"
              href={`https://wa.me/?text=${encodeURIComponent(`${trip.name} is fully settled. Total: ${fmt(detail.totalExpensesMinor)}. Nobody owes anybody. Contri — Good trips. Bad decisions. Clear accounts.`)}`}
            >
              <Button size="sm" variant="soft" className="bg-paper/10 text-paper hover:bg-paper/20"><Share2 className="h-4 w-4" aria-hidden /> Share summary</Button>
            </a>
            <Link href={`/trips/${trip.id}/wrapped`}><Button size="sm" variant="soft" className="bg-paper/10 text-paper hover:bg-paper/20">View Trip Wrapped</Button></Link>
            <Link href="/trips/new"><Button size="sm" variant="accent"><PartyPopper className="h-4 w-4" aria-hidden /> Start another trip</Button></Link>
          </div>
        </Card>
      ) : (
        <div>
          {pending.length > 0 && (
            <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-line bg-surface-2 px-4 py-3">
              <BellRing className="mt-0.5 h-4 w-4 shrink-0 text-brand-amber" aria-hidden />
              <div>
                <p className="text-[13px] font-medium text-brand-amber">
                  {pending.length} payment{pending.length === 1 ? "" : "s"} waiting for confirmation · <span className="num">{fmt(pending.reduce((s, x) => s + x.amountMinor, 0))}</span>
                </p>
                <p className="mt-0.5 text-[12px] leading-relaxed text-muted">Pending payments do not reduce balances. The plan below still shows the full confirmed amount.</p>
              </div>
            </div>
          )}
          {detail.plan.transfers.length === 0 ? (
            <Card className="text-center text-sm text-muted">No payments needed yet. Add an expense to see who pays whom.</Card>
          ) : (
            <>
              <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
                <div>
                  <p className="eyebrow">Settle up</p>
                  <h2 className="mt-1.5 font-display text-2xl font-semibold">Who pays whom</h2>
                  <p className="mt-1 max-w-xl text-[13px] leading-relaxed text-muted">
                    {detail.plan.savedCount > 0 ? (
                      <>{detail.plan.beforeCount} possible payments reduced to {detail.plan.afterCount}. That saves you {detail.plan.savedCount} awkward conversation{detail.plan.savedCount === 1 ? "" : "s"}.</>
                    ) : (
                      <>{detail.plan.afterCount} payment{detail.plan.afterCount === 1 ? "" : "s"} settle everything.</>
                    )}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button size="sm" variant="outline" onClick={copyHisab}>
                    <Copy className="h-3.5 w-3.5" aria-hidden /> Copy hisab
                  </Button>
                  <a
                    target="_blank"
                    rel="noreferrer"
                    href={`https://wa.me/?text=${encodeURIComponent(buildHisabMessage())}`}
                  >
                    <Button size="sm" variant="soft">
                      <Share2 className="h-3.5 w-3.5" aria-hidden /> WhatsApp
                    </Button>
                  </a>
                  <Badge tone="neutral">{detail.plan.algorithm === "exact" ? "Exact search" : "Greedy netting"}</Badge>
                </div>
              </div>
              <Card className="overflow-hidden p-0">
                <ul className="divide-y divide-line">
                  {detail.plan.transfers.map((t) => {
                    const from = memberOf(t.fromMemberId);
                    const to = memberOf(t.toMemberId);
                    const mine = t.fromMemberId === me || t.toMemberId === me;
                    const pendingForThis = pending.filter((s) => s.fromMemberId === t.fromMemberId && s.toMemberId === t.toMemberId).reduce((s, x) => s + x.amountMinor, 0);
                    const iAmSender = t.fromMemberId === me;
                    const canRecord = iAmSender || (isManager && from?.userId === null);
                    return (
                      <li key={`${t.fromMemberId}-${t.toMemberId}`} className={mine ? "bg-[color-mix(in_srgb,var(--lime)_10%,transparent)]" : ""}>
                        <div className="flex flex-col gap-3 px-4 py-4 sm:px-5">
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                            <div className="flex min-w-0 items-center gap-2">
                              <Avatar name={from?.displayName ?? "?"} color={from?.avatarColor} emoji={from?.emoji} size="sm" />
                              <div className="min-w-0">
                                <p className="truncate text-[13px] font-medium">{from?.displayName}{t.fromMemberId === me ? " (you)" : ""}</p>
                                <p className="text-[11px] text-muted">sends</p>
                              </div>
                            </div>
                            <ArrowRight className="h-4 w-4 shrink-0 text-muted" aria-hidden />
                            <div className="flex min-w-0 items-center gap-2">
                              <Avatar name={to?.displayName ?? "?"} color={to?.avatarColor} emoji={to?.emoji} size="sm" />
                              <div className="min-w-0">
                                <p className="truncate text-[13px] font-medium">{to?.displayName}{t.toMemberId === me ? " (you)" : ""}</p>
                                <p className="text-[11px] text-muted">receives</p>
                              </div>
                            </div>
                            <div className="ml-auto text-right">
                              <p className="num font-display text-[1.35rem] font-semibold leading-none">{fmt(t.amountMinor)}</p>
                              {mine && <p className="mt-1 text-[11px] font-medium text-brand-forest">Includes you</p>}
                            </div>
                          </div>
                          {pendingForThis > 0 && (
                            <p className="rounded-lg border border-line bg-surface px-3 py-2 text-[12px] text-brand-amber">
                              <span className="num font-medium">{fmt(pendingForThis)}</span> recorded and waiting for {to?.displayName} to confirm.
                            </p>
                          )}
                          <div className="flex flex-wrap gap-2">
                            <Button size="sm" onClick={() => openUpi(t)} disabled={pendingForThis >= t.amountMinor}>
                              <Smartphone className="h-3.5 w-3.5" aria-hidden /> Pay via UPI
                            </Button>
                            <Button size="sm" variant="outline" onClick={() => openPay(t)} disabled={!canRecord}>
                              Record payment
                            </Button>
                            <RemindButton
                              disabled={pendingForThis <= 0}
                              onOpen={() => {
                                const s = pending.find((x) => x.fromMemberId === t.fromMemberId && x.toMemberId === t.toMemberId);
                                if (s) {
                                  setRemindTarget(s);
                                  setPersonality("friendly");
                                  setCustomMessage("");
                                  setRemindPreview(null);
                                  setRemindLink(null);
                                } else toast("Record the payment first, then send a reminder to the receiver.", "info");
                              }}
                            />
                          </div>
                          {!canRecord && iAmSender === false && (
                            <p className="text-[12px] leading-relaxed text-muted">Only {from?.displayName} or a trip manager can record this payment. You can still pay via UPI and ask them to record it.</p>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
                <p className="border-t border-line bg-surface px-4 py-3 text-[12px] leading-relaxed text-muted sm:px-5">
                  Contri tracks who owes whom. It does not hold or move money. Payments happen in your own UPI app or in cash, then the receiver confirms here.
                </p>
              </Card>
            </>
          )}
        </div>
      )}

      {/* Confirm requests that involve me */}
      {myPendingToMe.length > 0 && (
        <Card className="border-brand-forest/30 p-0">
          <div className="border-b border-line px-4 py-3 sm:px-5">
            <p className="text-[13px] font-medium">Waiting for your confirmation</p>
            <p className="mt-0.5 text-[12px] text-muted">Someone recorded a payment to you. Confirm it only after you receive the money.</p>
          </div>
          <ul className="divide-y divide-line">
            {myPendingToMe.map((s) => (
              <li key={s.id} className="flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:px-5">
                <div className="flex flex-1 items-center gap-3">
                  <Avatar name={nameOf(s.fromMemberId)} color={memberOf(s.fromMemberId)?.avatarColor} emoji={memberOf(s.fromMemberId)?.emoji} size="sm" />
                  <div className="min-w-0">
                    <p className="text-[13px] font-medium">
                      {nameOf(s.fromMemberId)} says they paid you <span className="num">{fmt(s.amountMinor)}</span>
                    </p>
                    <p className="text-[12px] text-muted">{PAYMENT_METHODS.find((m) => m.id === s.method)?.label ?? s.method} · {timeAgo(s.createdAt)}{s.reference ? ` · ref ${s.reference}` : ""}</p>
                  </div>
                </div>
                <div className="flex gap-2">
                  <Button size="sm" onClick={() => confirmPayment(s)} loading={busy}><Check className="h-3.5 w-3.5" aria-hidden /> Confirm received</Button>
                  <Button size="sm" variant="outline" className="text-brand-coral" onClick={() => setRejectTarget(s)}><X className="h-3.5 w-3.5" aria-hidden /> Reject</Button>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {/* Payment history */}
      <div>
        <h3 className="mb-3 font-display text-xl font-semibold">Payment history</h3>
        {history.length === 0 ? (
          <Card className="text-[13px] text-muted">No payments recorded yet.</Card>
        ) : (
          <Card className="divide-y divide-line p-0">
            {history.map((s) => {
              const receiver = memberOf(s.toMemberId);
              const canConfirm = s.status === "pending" && (s.toMemberId === me || (isManager && receiver?.userId === null));
              const canCancel = s.status === "pending" && (s.fromMemberId === me || isManager);
              return (
                <div key={s.id} className="flex flex-col gap-2 px-4 py-3.5 sm:flex-row sm:items-center sm:px-5">
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[10px] border border-line bg-surface text-muted" aria-hidden><CreditCard className="h-4 w-4" /></span>
                    <div className="min-w-0">
                      <p className="truncate text-[13px] font-medium">
                        {nameOf(s.fromMemberId)} <span className="text-muted">pays</span> {nameOf(s.toMemberId)}
                      </p>
                      <p className="truncate text-[12px] text-muted">
                        {PAYMENT_METHODS.find((m) => m.id === s.method)?.label ?? s.method} · {new Date(s.createdAt).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}
                        {s.reference ? ` · ${s.reference}` : ""}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                    <span className="num mr-1 font-display text-[15px] font-semibold">{fmt(s.amountMinor)}</span>
                    <Badge tone={STATUS_TONE[s.status]}>{STATUS_LABEL[s.status]}</Badge>
                    {canConfirm && <Button size="sm" onClick={() => confirmPayment(s)} loading={busy}>Confirm</Button>}
                    {canCancel && <Button size="sm" variant="outline" onClick={() => cancelPayment(s)} loading={busy}>Cancel</Button>}
                  </div>
                </div>
              );
            })}
          </Card>
        )}
      </div>

      {/* Record payment modal */}
      <Modal
        open={Boolean(payTarget)}
        onClose={() => setPayTarget(null)}
        title="Record a payment"
        subtitle={payTarget ? `${nameOf(payTarget.fromMemberId)} → ${nameOf(payTarget.toMemberId)} · suggested ${fmt(payTarget.amountMinor)}` : undefined}
        maxWidth="max-w-md"
      >
        <div className="space-y-4">
          <div>
            <Label htmlFor="pay-amount">Amount ({currency})</Label>
            <Input id="pay-amount" value={payAmount} onChange={(e) => setPayAmount(e.target.value.replace(/[^\d.]/g, ""))} inputMode="decimal" className="num h-12 font-display text-2xl font-semibold" />
            <p className="mt-1 text-xs text-muted">Partial payments are fine. The rest stays outstanding.</p>
          </div>
          <div>
            <Label htmlFor="pay-method">Payment method</Label>
            <Select id="pay-method" value={payMethod} onChange={(e) => setPayMethod(e.target.value as PaymentMethod)}>
              {PAYMENT_METHODS.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
            </Select>
          </div>
          <div>
            <Label htmlFor="pay-ref">Reference (optional)</Label>
            <Input id="pay-ref" value={payRef} onChange={(e) => setPayRef(e.target.value)} placeholder="UPI ref, cash note, transaction ID" maxLength={80} />
          </div>
          <div>
            <Label htmlFor="pay-notes">Notes (optional)</Label>
            <Textarea id="pay-notes" value={payNotes} onChange={(e) => setPayNotes(e.target.value)} className="min-h-[60px]" maxLength={300} />
          </div>
          <p className="rounded-xl bg-surface-3/60 px-3 py-2 text-xs text-muted">
            Recording a payment does not settle it. The receiver confirms it first. Contri never asks for UPI PINs, OTPs or card details.
          </p>
          <div className="flex gap-3">
            <Button variant="soft" className="flex-1" onClick={() => setPayTarget(null)}>Cancel</Button>
            <Button className="flex-1" onClick={recordPayment} loading={busy}>Record payment</Button>
          </div>
        </div>
      </Modal>

      {/* UPI modal */}
      <Modal open={Boolean(upiTarget)} onClose={() => setUpiTarget(null)} title="Pay via UPI" subtitle="Check the recipient and amount before opening your UPI app." maxWidth="max-w-md">
        {upiTarget && (
          <div className="space-y-4">
            <div className="rounded-xl border border-line bg-surface p-4 text-center">
              <p className="eyebrow">Paying to</p>
              <p className="mt-1 font-display text-xl font-semibold">{nameOf(upiTarget.toMemberId)}</p>
              <p className="num mt-2 font-display text-3xl font-semibold text-fg">{fmt(upiTarget.amountMinor)}</p>
              <p className="mt-1 text-[12px] text-muted">For {trip.name} · {nameOf(upiTarget.fromMemberId)} pays {nameOf(upiTarget.toMemberId)}</p>
            </div>
            <div>
              <Label htmlFor="upi-id">Recipient UPI ID</Label>
              <Input id="upi-id" value={upiId} onChange={(e) => setUpiId(e.target.value)} placeholder="name@bank" autoComplete="off" />
              <p className="mt-1 text-xs text-muted">
                {memberOf(upiTarget.toMemberId)?.upiId && upiId === memberOf(upiTarget.toMemberId)?.upiId
                  ? `Auto-filled from ${nameOf(upiTarget.toMemberId)}'s Contri profile.`
                  : "Ask the recipient for their UPI ID or enter the one saved on this device."}
              </p>
            </div>
            {upiQr && (
              <div className="flex flex-col items-center gap-1.5 rounded-2xl bg-surface-3/60 p-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={upiQr} alt="UPI payment QR code" className="h-36 w-36 rounded-xl bg-white p-1.5" />
                <p className="text-[11px] text-muted">Scan with GPay, PhonePe, Paytm or any UPI app</p>
              </div>
            )}
            {upiOpened && (
              <p className="rounded-xl border border-line bg-surface-3/60 px-3.5 py-2.5 text-[12px] leading-relaxed text-brand-amber">
                Your UPI app was opened. Contri cannot see if the payment worked. After paying, tap &ldquo;I&apos;ve paid — record it&rdquo; so the receiver can confirm.
              </p>
            )}
            <div className="flex flex-col gap-2">
              <Button onClick={launchUpi}><ExternalLink className="h-4 w-4" /> Open UPI app to pay {fmt(upiTarget.amountMinor)}</Button>
              <Button variant="soft" onClick={() => openPay(upiTarget, "upi")}>I&apos;ve paid — record it</Button>
              <Button variant="ghost" onClick={() => setUpiTarget(null)}>Cancel</Button>
            </div>
            <p className="text-[11px] text-muted">Contri never collects UPI PINs, OTPs, banking passwords or card details. Payments happen in your own UPI app.</p>
          </div>
        )}
      </Modal>

      {/* Remind modal */}
      <Modal open={Boolean(remindTarget)} onClose={() => setRemindTarget(null)} title="Send a polite reminder" subtitle={remindTarget ? `About ${fmt(remindTarget.amountMinor)} from ${nameOf(remindTarget.fromMemberId)}` : undefined} maxWidth="max-w-md">
        <div className="space-y-4">
          <div>
            <Label htmlFor="remind-personality">Reminder personality</Label>
            <Select id="remind-personality" value={personality} onChange={(e) => setPersonality(e.target.value as typeof personality)}>
              {PERSONALITIES.map((p) => <option key={p.id} value={p.id}>{p.label} — {p.sample}</option>)}
            </Select>
          </div>
          {personality === "custom" && (
            <div>
              <Label htmlFor="remind-custom">Your message</Label>
              <Textarea id="remind-custom" value={customMessage} onChange={(e) => setCustomMessage(e.target.value)} maxLength={300} placeholder="Write something friendly…" />
            </div>
          )}
          {remindPreview && (
            <div className="rounded-2xl bg-surface-3/60 p-4 text-sm">
              <p className="mb-1 text-xs font-bold uppercase tracking-wider text-muted">Message preview</p>
              <p>{remindPreview}</p>
              <p className="mt-2 text-[11px] text-muted">A link to the Settle Up tab is added. The receiver must sign in to see it, so no financial details leak.</p>
            </div>
          )}
          <div className="flex flex-col gap-2">
            {!remindLink ? (
              <Button onClick={buildReminder} loading={busy}><BellRing className="h-4 w-4" /> Generate message</Button>
            ) : (
              <a href={remindLink} target="_blank" rel="noreferrer" onClick={() => setRemindTarget(null)}>
                <Button className="w-full"><Share2 className="h-4 w-4" /> Share on WhatsApp</Button>
              </a>
            )}
            <Button variant="ghost" onClick={() => setRemindTarget(null)}>Close</Button>
          </div>
          <p className="text-[11px] text-muted">Nothing is sent automatically. You choose when to share the message.</p>
        </div>
      </Modal>

      {/* Reject modal */}
      <Modal open={Boolean(rejectTarget)} onClose={() => setRejectTarget(null)} title="Reject this payment?" maxWidth="max-w-sm">
        <p className="text-sm text-muted">Tell them why so they can fix it. Rejected payments never affect balances.</p>
        <Textarea className="mt-3 min-h-[70px]" value={rejectReason} onChange={(e) => setRejectReason(e.target.value)} placeholder="I haven't received this yet." maxLength={200} />
        <div className="mt-4 flex gap-3">
          <Button variant="soft" className="flex-1" onClick={() => setRejectTarget(null)}>Cancel</Button>
          <Button variant="coral" className="flex-1" onClick={rejectPayment} loading={busy}>Reject payment</Button>
        </div>
      </Modal>
    </div>
  );
}

function RemindButton({ onOpen, disabled }: { onOpen: () => void; disabled: boolean }) {
  return (
    <Button size="sm" variant="outline" onClick={onOpen} title={disabled ? "Send a reminder after recording a payment" : undefined}>
      <BellRing className="h-3.5 w-3.5" /> Remind
    </Button>
  );
}
