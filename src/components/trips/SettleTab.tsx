"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import confetti from "canvas-confetti";
import { BellRing, Check, Download, ExternalLink, PartyPopper, Share2, Smartphone, X } from "lucide-react";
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
        confetti({ particleCount: 180, spread: 90, origin: { y: 0.6 }, colors: ["#C6FF3D", "#8B5CF6", "#FF8FD8", "#4B8BFF", "#FF647C"] });
        toast("Payment confirmed. Everyone is settled up! 🎉");
      } else {
        toast("Payment confirmed. One less awkward conversation!");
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

  return (
    <div className="space-y-6">
      {/* Celebration */}
      {fullySettled ? (
        <Card className="relative overflow-hidden border-brand-lime/40 bg-gradient-to-br from-brand-lime/15 via-surface-2 to-brand-purple/15 text-center">
          <span className="text-6xl" aria-hidden>🎉</span>
          <h2 className="mt-3 font-display text-3xl font-black tracking-tight sm:text-5xl">NO MORE DEBTS! 🎉</h2>
          <p className="mt-2 font-display text-lg font-bold text-brand-lime">Friendship restored successfully.</p>
          <p className="mt-1 text-sm text-muted">Everyone is officially financially free.</p>
          <div className="mx-auto mt-6 flex max-w-xl flex-wrap justify-center gap-2.5">
            <a href={`/api/trips/${trip.id}/export/csv`}>
              <Button size="sm" variant="soft"><Download className="h-4 w-4" /> Download Final Report</Button>
            </a>
            <a
              target="_blank"
              rel="noreferrer"
              href={`https://wa.me/?text=${encodeURIComponent(`🎉 ${trip.name} is fully settled! Total damage: ${fmt(detail.totalExpensesMinor)}. Nobody owes anybody. Contri — Good trips. Bad decisions. Clear accounts.`)}`}
            >
              <Button size="sm" variant="soft"><Share2 className="h-4 w-4" /> Share Settlement Summary</Button>
            </a>
            <Link href={`/trips/${trip.id}/wrapped`}><Button size="sm" variant="soft">✨ View Trip Wrapped</Button></Link>
            <Link href="/trips/new"><Button size="sm"><PartyPopper className="h-4 w-4" /> Start Another Trip</Button></Link>
          </div>
        </Card>
      ) : (
        <div>
          {pending.length > 0 && (
            <Card className="mb-4 border-brand-amber/30 bg-brand-amber/5">
              <p className="flex items-center gap-2 text-sm font-semibold text-amber-300">
                <BellRing className="h-4 w-4" /> {pending.length} payment{pending.length === 1 ? "" : "s"} awaiting confirmation ({fmt(pending.reduce((s, x) => s + x.amountMinor, 0))})
              </p>
              <p className="mt-1 text-xs text-muted">Pending payments do not reduce balances. The suggested payments below still show the full confirmed amount.</p>
            </Card>
          )}
          {detail.plan.transfers.length === 0 ? (
            <Card className="text-center text-sm text-muted">No payments needed yet. Add an expense to see who pays whom.</Card>
          ) : (
            <>
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-2xl font-bold">Who pays whom</h2>
                  <p className="mt-0.5 text-sm text-muted">
                    {detail.plan.savedCount > 0 ? (
                      <>&ldquo;{detail.plan.beforeCount} payments reduced to {detail.plan.afterCount}.&rdquo; We just saved you {detail.plan.savedCount} awkward conversation{detail.plan.savedCount === 1 ? "" : "s"}.</>
                    ) : (
                      <>{detail.plan.afterCount} payment{detail.plan.afterCount === 1 ? "" : "s"} to settle everything.</>
                    )}
                  </p>
                </div>
                <Badge tone="purple">{detail.plan.algorithm === "exact" ? "Exact search" : "Greedy netting"}</Badge>
              </div>
              <div className="grid gap-4 md:grid-cols-2">
                {detail.plan.transfers.map((t) => {
                  const from = memberOf(t.fromMemberId);
                  const to = memberOf(t.toMemberId);
                  const mine = t.fromMemberId === me || t.toMemberId === me;
                  const pendingForThis = pending.filter((s) => s.fromMemberId === t.fromMemberId && s.toMemberId === t.toMemberId).reduce((s, x) => s + x.amountMinor, 0);
                  const iAmSender = t.fromMemberId === me;
                  const canRecord = iAmSender || (isManager && from?.userId === null);
                  return (
                    <Card key={`${t.fromMemberId}-${t.toMemberId}`} className={mine ? "border-brand-purple/40" : ""}>
                      <div className="flex items-center justify-center gap-3 sm:gap-5">
                        <div className="flex flex-col items-center gap-1.5 text-center">
                          <Avatar name={from?.displayName ?? "?"} color={from?.avatarColor} emoji={from?.emoji} size="lg" />
                          <span className="max-w-24 truncate text-sm font-semibold">{from?.displayName}{t.fromMemberId === me ? " (you)" : ""}</span>
                        </div>
                        <div className="flex flex-col items-center">
                          <span className="text-xs font-bold uppercase tracking-wider text-muted">pays</span>
                          <span className="font-display text-2xl font-bold tabular-nums text-brand-coral sm:text-3xl">{fmt(t.amountMinor)}</span>
                          <span className="text-xs text-muted">to</span>
                        </div>
                        <div className="flex flex-col items-center gap-1.5 text-center">
                          <Avatar name={to?.displayName ?? "?"} color={to?.avatarColor} emoji={to?.emoji} size="lg" />
                          <span className="max-w-24 truncate text-sm font-semibold">{to?.displayName}{t.toMemberId === me ? " (you)" : ""}</span>
                        </div>
                      </div>
                      {pendingForThis > 0 && (
                        <p className="mt-3 rounded-xl bg-brand-amber/10 px-3 py-2 text-center text-xs font-medium text-amber-300">
                          {fmt(pendingForThis)} recorded and awaiting confirmation.
                        </p>
                      )}
                      <div className="mt-4 flex flex-wrap justify-center gap-2">
                        <Button size="sm" onClick={() => openUpi(t)} disabled={pendingForThis >= t.amountMinor}>
                          <Smartphone className="h-3.5 w-3.5" /> Pay via UPI
                        </Button>
                        <Button size="sm" variant="soft" onClick={() => openPay(t)} disabled={!canRecord}>
                          Record Payment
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
                        <p className="mt-2 text-center text-[11px] text-muted">Only {from?.displayName} or a trip manager can record this payment. You can still pay via UPI and ask them to record it.</p>
                      )}
                    </Card>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}

      {/* Confirm requests that involve me */}
      {myPendingToMe.length > 0 && (
        <Card className="border-brand-lime/30">
          <p className="mb-3 text-xs font-bold uppercase tracking-wider text-brand-lime">Confirm payments you received</p>
          <ul className="space-y-3">
            {myPendingToMe.map((s) => (
              <li key={s.id} className="flex flex-col gap-3 rounded-2xl bg-surface-3/60 p-4 sm:flex-row sm:items-center">
                <div className="flex flex-1 items-center gap-3">
                  <Avatar name={nameOf(s.fromMemberId)} color={memberOf(s.fromMemberId)?.avatarColor} emoji={memberOf(s.fromMemberId)?.emoji} size="sm" />
                  <div>
                    <p className="text-sm font-semibold">{nameOf(s.fromMemberId)} says they paid you {fmt(s.amountMinor)}</p>
                    <p className="text-xs text-muted">{PAYMENT_METHODS.find((m) => m.id === s.method)?.label ?? s.method} · {timeAgo(s.createdAt)}{s.reference ? ` · ref ${s.reference}` : ""}</p>
                  </div>
                </div>
                <div className="flex gap-2">
                  <Button size="sm" onClick={() => confirmPayment(s)} loading={busy}><Check className="h-3.5 w-3.5" /> Confirm received</Button>
                  <Button size="sm" variant="outline" className="text-brand-coral" onClick={() => setRejectTarget(s)}><X className="h-3.5 w-3.5" /> Reject</Button>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {/* Payment history */}
      <div>
        <h3 className="mb-3 font-display text-xl font-bold">Payment history</h3>
        {history.length === 0 ? (
          <Card className="text-sm text-muted">No payments recorded yet.</Card>
        ) : (
          <Card className="divide-y divide-line p-0">
            {history.map((s) => {
              const receiver = memberOf(s.toMemberId);
              const canConfirm = s.status === "pending" && (s.toMemberId === me || (isManager && receiver?.userId === null));
              const canCancel = s.status === "pending" && (s.fromMemberId === me || isManager);
              return (
                <div key={s.id} className="flex flex-col gap-2 p-4 sm:flex-row sm:items-center">
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <span className="text-lg" aria-hidden>{PAYMENT_METHODS.find((m) => m.id === s.method)?.emoji ?? "💸"}</span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold">{nameOf(s.fromMemberId)} → {nameOf(s.toMemberId)}</p>
                      <p className="truncate text-xs text-muted">
                        {PAYMENT_METHODS.find((m) => m.id === s.method)?.label ?? s.method} · {new Date(s.createdAt).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}
                        {s.reference ? ` · ${s.reference}` : ""}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                    <span className="font-display font-bold tabular-nums">{fmt(s.amountMinor)}</span>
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
            <Input id="pay-amount" value={payAmount} onChange={(e) => setPayAmount(e.target.value.replace(/[^\d.]/g, ""))} inputMode="decimal" className="text-2xl font-bold tabular-nums" />
            <p className="mt-1 text-xs text-muted">Partial payments are fine. The rest stays outstanding.</p>
          </div>
          <div>
            <Label htmlFor="pay-method">Payment method</Label>
            <Select id="pay-method" value={payMethod} onChange={(e) => setPayMethod(e.target.value as PaymentMethod)}>
              {PAYMENT_METHODS.map((m) => <option key={m.id} value={m.id}>{m.emoji} {m.label}</option>)}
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
            <div className="rounded-2xl bg-surface-3/60 p-4 text-center">
              <p className="text-xs font-bold uppercase tracking-wider text-muted">Recipient</p>
              <p className="mt-1 font-display text-xl font-bold">{nameOf(upiTarget.toMemberId)}</p>
              <p className="mt-2 font-display text-3xl font-bold tabular-nums text-brand-coral">{fmt(upiTarget.amountMinor)}</p>
              <p className="mt-1 text-xs text-muted">For {trip.name} · {nameOf(upiTarget.fromMemberId)} → {nameOf(upiTarget.toMemberId)}</p>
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
              <p className="rounded-xl bg-brand-amber/10 px-3 py-2 text-xs text-amber-300">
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
