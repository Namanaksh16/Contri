"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import confetti from "canvas-confetti";
import { MapPin, Mic, Plus, Trash2, Wand2, Zap } from "lucide-react";
import { Avatar, Button, FieldError, Input, Label, Modal, Segmented, Select, Textarea } from "@/components/ui/primitives";
import { useToast } from "@/components/providers";
import { apiPatch, apiPost, errorMessage } from "@/lib/client/api";
import { formatMoney, parseAmountToMinor } from "@/lib/calculations/money";
import { DEFAULT_CATEGORIES } from "@/lib/constants/categories";
import { todayInput } from "@/lib/utils";
import { QUICK_CONTRI_EXAMPLES } from "@/lib/quick-contri/parser";
import type { ExpensePreview, TripDetail } from "@/types/api";
import type { ExpenseRecord, SplitMethod } from "@/types";

type Method = SplitMethod;

const SPLIT_METHODS: { value: Method; label: string }[] = [
  { value: "equal", label: "Equally" },
  { value: "exact", label: "Exact amounts" },
  { value: "percentage", label: "Percentage" },
  { value: "shares", label: "Shares" },
  { value: "itemwise", label: "Item-wise" },
  { value: "personal", label: "Personal" },
];

interface ItemRow {
  key: string;
  name: string;
  amount: string;
  memberIds: string[];
}

function minorFromInput(v: string): number | null {
  if (!v.trim()) return 0;
  try {
    return parseAmountToMinor(v);
  } catch {
    return null;
  }
}

function majorString(minor: number): string {
  return minor % 100 === 0 ? String(minor / 100) : (minor / 100).toFixed(2);
}

export function AddExpenseModal({
  open,
  onClose,
  detail,
  onSaved,
  editing = null,
  startQuick = false,
}: {
  open: boolean;
  onClose: () => void;
  detail: TripDetail;
  onSaved: () => void;
  editing?: ExpenseRecord | null;
  startQuick?: boolean;
}) {
  const { toast } = useToast();
  const trip = detail.trip;
  const currency = trip.baseCurrency;
  const members = useMemo(() => detail.members.filter((m) => m.status === "active"), [detail.members]);
  const me = detail.currentMemberId;

  const [mode, setMode] = useState<"form" | "quick">(startQuick ? "quick" : "form");
  const [title, setTitle] = useState("");
  const [amount, setAmount] = useState("");
  const [categoryName, setCategoryName] = useState("Food & Drinks");
  const [date, setDate] = useState(todayInput());
  const [notes, setNotes] = useState("");
  const [receiptName, setReceiptName] = useState<string | null>(null);
  const [method, setMethod] = useState<Method>("equal");
  const [singlePayer, setSinglePayer] = useState(me);
  const [multiPayer, setMultiPayer] = useState(false);
  const [payerAmounts, setPayerAmounts] = useState<Record<string, string>>({});
  const [participants, setParticipants] = useState<string[]>(members.map((m) => m.id));
  const [exact, setExact] = useState<Record<string, string>>({});
  const [percents, setPercents] = useState<Record<string, string>>({});
  const [shares, setShares] = useState<Record<string, string>>({});
  const [items, setItems] = useState<ItemRow[]>([{ key: crypto.randomUUID(), name: "", amount: "", memberIds: [] }]);
  const [tax, setTax] = useState("");
  const [tip, setTip] = useState("");
  const [discount, setDiscount] = useState("");
  const [preview, setPreview] = useState<ExpensePreview | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [quickText, setQuickText] = useState("");
  const [quickWarnings, setQuickWarnings] = useState<string[]>([]);
  const [quickLoading, setQuickLoading] = useState(false);
  const [listening, setListening] = useState(false);
  const idempotencyKey = useRef(crypto.randomUUID());

  const reset = useCallback(() => {
    setTitle("");
    setAmount("");
    setCategoryName("Food & Drinks");
    setDate(todayInput());
    setNotes("");
    setReceiptName(null);
    setMethod("equal");
    setSinglePayer(me);
    setMultiPayer(false);
    setPayerAmounts({});
    setParticipants(members.map((m) => m.id));
    setExact({});
    setPercents({});
    setShares({});
    setItems([{ key: crypto.randomUUID(), name: "", amount: "", memberIds: [] }]);
    setTax("");
    setTip("");
    setDiscount("");
    setPreview(null);
    setPreviewError(null);
    setFormError(null);
    setQuickText("");
    setQuickWarnings([]);
    idempotencyKey.current = crypto.randomUUID();
  }, [me, members]);

  useEffect(() => {
    if (!open) return;
    setMode(startQuick ? "quick" : "form");
    if (editing) {
      idempotencyKey.current = crypto.randomUUID();
      setTitle(editing.title);
      setAmount(majorString(editing.amountMinor));
      setCategoryName(editing.categoryName);
      setDate(editing.date.slice(0, 16));
      setNotes(editing.notes);
      setReceiptName(editing.receiptName ?? null);
      setMethod(editing.splitMethod);
      const payerList = editing.payers;
      if (payerList.length > 1) {
        setMultiPayer(true);
        setPayerAmounts(Object.fromEntries(payerList.map((p) => [p.memberId, majorString(p.amountMinor)])));
      } else {
        setMultiPayer(false);
        setSinglePayer(payerList[0]?.memberId ?? me);
      }
      const ids = editing.splits.map((s) => s.memberId);
      setParticipants(ids.length ? ids : members.map((m) => m.id));
      setExact(Object.fromEntries(editing.splits.map((s) => [s.memberId, majorString(s.amountMinor)])));
      setPercents(Object.fromEntries(editing.splits.map((s) => [s.memberId, ((s.amountMinor / Math.max(editing.amountMinor, 1)) * 100).toFixed(2)])));
      setShares(Object.fromEntries(editing.splits.map((s) => [s.memberId, String(s.amountMinor)])));
      setItems(
        editing.items?.length
          ? editing.items.map((it) => ({ key: crypto.randomUUID(), name: it.name, amount: majorString(it.amountMinor), memberIds: it.memberIds }))
          : [{ key: crypto.randomUUID(), name: "", amount: "", memberIds: [] }],
      );
      setTax(editing.taxMinor ? majorString(editing.taxMinor) : "");
      setTip(editing.tipMinor ? majorString(editing.tipMinor) : "");
      setDiscount(editing.discountMinor ? majorString(editing.discountMinor) : "");
    } else {
      reset();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editing, startQuick]);

  const category = DEFAULT_CATEGORIES.find((c) => c.name === categoryName) ?? DEFAULT_CATEGORIES[0];

  const amountMinor = useMemo(() => {
    if (method === "itemwise") {
      return items.reduce((s, it) => s + (minorFromInput(it.amount) ?? 0), 0) + (minorFromInput(tax) ?? 0) + (minorFromInput(tip) ?? 0) - (minorFromInput(discount) ?? 0);
    }
    return minorFromInput(amount) ?? 0;
  }, [method, amount, items, tax, tip, discount]);

  const payers = useMemo(() => {
    if (method === "personal") return [{ memberId: me, amountMinor }];
    if (!multiPayer) return [{ memberId: singlePayer, amountMinor }];
    return Object.entries(payerAmounts)
      .map(([memberId, v]) => ({ memberId, amountMinor: minorFromInput(v) ?? 0 }))
      .filter((p) => p.amountMinor > 0);
  }, [method, me, amountMinor, multiPayer, singlePayer, payerAmounts]);

  const payload = useMemo(() => {
    if (amountMinor <= 0) return null;
    const base = {
      title: title.trim() || "Expense",
      amountMinor,
      categoryName,
      categoryEmoji: category.emoji,
      splitMethod: method,
      paidBy: payers,
      splitBetween: participants,
      notes,
      date: new Date(date || todayInput()).toISOString(),
      isPrivate: method === "personal",
      receiptName,
    };
    if (method === "exact") {
      return { ...base, exactSplits: participants.map((id) => ({ memberId: id, amountMinor: minorFromInput(exact[id] ?? "") ?? 0 })) };
    }
    if (method === "percentage") {
      return { ...base, percentages: participants.map((id) => ({ memberId: id, percent: Number(percents[id] ?? 0) })) };
    }
    if (method === "shares") {
      return { ...base, shares: participants.map((id) => ({ memberId: id, shares: Number(shares[id] ?? 0) })) };
    }
    if (method === "itemwise") {
      return {
        ...base,
        items: items.filter((it) => it.name.trim() && (minorFromInput(it.amount) ?? 0) > 0).map((it) => ({ name: it.name.trim(), amountMinor: minorFromInput(it.amount) ?? 0, memberIds: it.memberIds })),
        taxMinor: minorFromInput(tax) ?? 0,
        tipMinor: minorFromInput(tip) ?? 0,
        discountMinor: minorFromInput(discount) ?? 0,
      };
    }
    return base;
  }, [amountMinor, title, categoryName, category.emoji, method, payers, participants, notes, date, receiptName, exact, percents, shares, items, tax, tip, discount]);

  // Live preview (debounced)
  useEffect(() => {
    if (!open || !payload || mode !== "form") return;
    if (payload.paidBy.length === 0) {
      setPreview(null);
      setPreviewError("Select who paid.");
      return;
    }
    const t = setTimeout(async () => {
      try {
        const res = await apiPost<ExpensePreview>("/api/expenses/preview", { ...payload, tripId: trip.id });
        setPreview(res.data);
        setPreviewError(null);
      } catch (err) {
        setPreview(null);
        setPreviewError(errorMessage(err));
      }
    }, 350);
    return () => clearTimeout(t);
  }, [open, payload, mode, trip.id]);

  function toggleParticipant(id: string) {
    setParticipants((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  function pickExample(text: string) {
    setQuickText(text);
  }

  async function parseQuick() {
    if (!quickText.trim()) return;
    setQuickLoading(true);
    setQuickWarnings([]);
    try {
      const res = await apiPost<{
        title: string;
        amountMinor: number | null;
        categoryName: string;
        categoryEmoji: string;
        payerIds: string[];
        participantIds: string[];
        warnings: string[];
      }>("/api/expenses/parse", { tripId: trip.id, text: quickText });
      const p = res.data;
      setTitle(p.title === "Expense" ? "" : p.title);
      setAmount(p.amountMinor ? majorString(p.amountMinor) : "");
      setCategoryName(p.categoryName);
      setMethod("equal");
      setParticipants(p.participantIds.length ? p.participantIds : members.map((m) => m.id));
      const parsedAmount = p.amountMinor;
      if (p.payerIds.length > 1 && parsedAmount) {
        setMultiPayer(true);
        const each = Math.floor(parsedAmount / p.payerIds.length);
        const newMap: Record<string, string> = {};
        p.payerIds.forEach((id, i) => {
          newMap[id] = majorString(i === 0 ? parsedAmount - each * (p.payerIds.length - 1) : each);
        });
        setPayerAmounts(newMap);
      } else {
        setMultiPayer(false);
        setSinglePayer(p.payerIds[0] ?? me);
      }
      setMode("form");
      setQuickWarnings(p.warnings);
      toast(p.warnings.length ? "Preview loaded. Check the warnings and edit before saving." : "Preview loaded. Check everything before saving.", p.warnings.length ? "info" : "success");
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setQuickLoading(false);
    }
  }

  function startVoice() {
    type SpeechCtor = new () => {
      lang: string;
      interimResults: boolean;
      start: () => void;
      stop: () => void;
      onresult: (e: { results: ArrayLike<{ 0: { transcript: string } }> }) => void;
      onend: () => void;
      onerror: () => void;
    };
    const w = window as unknown as { webkitSpeechRecognition?: SpeechCtor; SpeechRecognition?: SpeechCtor };
    const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!Ctor) {
      toast("Voice input is not supported in this browser. Type your expense instead.", "info");
      return;
    }
    const rec = new Ctor();
    rec.lang = "en-IN";
    rec.interimResults = false;
    rec.onresult = (e) => setQuickText((prev) => `${prev} ${e.results[0][0].transcript}`.trim());
    rec.onend = () => setListening(false);
    rec.onerror = () => setListening(false);
    setListening(true);
    rec.start();
  }

  async function save() {
    setFormError(null);
    if (!title.trim()) {
      setFormError("Give the expense a title.");
      return;
    }
    if (!payload || amountMinor <= 0) {
      setFormError("Enter an amount more than zero.");
      return;
    }
    if (method !== "personal") {
      const paid = payers.reduce((s, p) => s + p.amountMinor, 0);
      if (paid !== amountMinor) {
        setFormError(`Payer amounts total ${formatMoney(paid, currency)} but the expense is ${formatMoney(amountMinor, currency)}.`);
        return;
      }
      if (participants.length === 0) {
        setFormError("Select at least one person to split with.");
        return;
      }
    }
    setSaving(true);
    try {
      const body = { ...payload, idempotencyKey: idempotencyKey.current };
      if (editing) {
        await apiPatch<ExpenseRecord>(`/api/expenses/${editing.id}`, body);
        toast("Expense updated. Balances recalculated.");
      } else {
        await apiPost<ExpenseRecord>(`/api/trips/${trip.id}/expenses`, body);
        toast("Damage recorded successfully 💸");
        if (!payload.isPrivate) confetti({ particleCount: 70, spread: 70, origin: { y: 0.7 }, colors: ["#C6FF3D", "#8B5CF6", "#FF8FD8", "#4B8BFF"] });
      }
      idempotencyKey.current = crypto.randomUUID();
      onSaved();
      onClose();
    } catch (err) {
      setFormError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  const itemsTotal = items.reduce((s, it) => s + (minorFromInput(it.amount) ?? 0), 0);
  const netAdj = (minorFromInput(tax) ?? 0) + (minorFromInput(tip) ?? 0) - (minorFromInput(discount) ?? 0);
  const multiPaid = Object.values(payerAmounts).reduce((s, v) => s + (minorFromInput(v) ?? 0), 0);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editing ? "Edit expense" : "Add expense"}
      subtitle={editing ? "Changes recalculate all balances on the server." : `${trip.name} · ${currency}`}
      maxWidth="max-w-2xl"
    >
      <Segmented
        className="mb-5"
        value={mode}
        onChange={(v) => setMode(v)}
        options={[
          { value: "form", label: "Expense form" },
          { value: "quick", label: "Quick Contri ⚡" },
        ]}
      />

      {mode === "quick" ? (
        <div className="space-y-4">
          <div>
            <Label htmlFor="quick-text">Describe the expense like you would tell a friend</Label>
            <Textarea
              id="quick-text"
              value={quickText}
              onChange={(e) => setQuickText(e.target.value)}
              placeholder="Priya paid 1200 for pizza split between Aryan, Rahul and Priya."
              className="text-base"
            />
            <p className="mt-1.5 text-xs text-muted">English and Hinglish both work. Contri never saves anything until you confirm the preview.</p>
          </div>
          <div className="flex gap-2">
            <Button type="button" onClick={parseQuick} loading={quickLoading} className="flex-1">
              <Wand2 className="h-4 w-4" /> Build preview
            </Button>
            <Button type="button" variant="outline" onClick={startVoice} aria-label="Start voice input">
              <Mic className={`h-4 w-4 ${listening ? "text-brand-coral" : ""}`} /> {listening ? "Listening…" : "Voice"}
            </Button>
          </div>
          <div>
            <p className="mb-2 text-xs font-bold uppercase tracking-wider text-muted">Try an example</p>
            <div className="flex flex-wrap gap-2">
              {QUICK_CONTRI_EXAMPLES.slice(0, 6).map((ex) => (
                <button key={ex} type="button" onClick={() => pickExample(ex)} className="rounded-xl border border-line bg-surface-3/60 px-3 py-1.5 text-left text-xs transition hover:bg-surface-3">
                  {ex}
                </button>
              ))}
            </div>
          </div>
          {quickWarnings.length > 0 && (
            <ul className="list-disc space-y-1 rounded-2xl bg-brand-amber/10 px-5 py-3 text-xs text-amber-300">
              {quickWarnings.map((w) => <li key={w}>{w}</li>)}
            </ul>
          )}
        </div>
      ) : (
        <div className="space-y-5">
          {/* Amount hero */}
          {method !== "itemwise" ? (
            <div className="rounded-[22px] border border-line bg-gradient-to-br from-brand-purple/15 to-transparent p-4">
              <Label htmlFor="expense-amount">{method === "personal" ? "Personal amount" : "Amount"} ({currency})</Label>
              <div className="flex items-center gap-2">
                <span className="font-display text-3xl font-bold text-muted">₹</span>
                <input
                  id="expense-amount"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value.replace(/[^\d.,]/g, ""))}
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="0"
                  className="w-full bg-transparent font-display text-4xl font-bold tabular-nums outline-none placeholder:text-muted/40 sm:text-5xl"
                  aria-label="Expense amount"
                />
              </div>
              <p className="mt-1 text-xs text-muted">{amountMinor > 0 ? formatMoney(amountMinor, currency) : "Tap the number and use your numeric keyboard."}</p>
            </div>
          ) : (
            <div className="rounded-[22px] border border-line bg-brand-lime/10 p-4">
              <p className="text-xs font-bold uppercase tracking-wider text-muted">Item-wise total</p>
              <p className="mt-1 font-display text-3xl font-bold tabular-nums text-brand-lime">{formatMoney(Math.max(amountMinor, 0), currency)}</p>
              <p className="mt-1 text-xs text-muted">Items {formatMoney(itemsTotal, currency)} {netAdj >= 0 ? "+" : "−"} adjustments {formatMoney(Math.abs(netAdj), currency)}</p>
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="expense-title">Title</Label>
              <Input id="expense-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Dinner at Beach Cafe" maxLength={100} />
            </div>
            <div>
              <Label htmlFor="expense-category">Category</Label>
              <Select id="expense-category" value={categoryName} onChange={(e) => setCategoryName(e.target.value)}>
                {DEFAULT_CATEGORIES.map((c) => (
                  <option key={c.name} value={c.name}>{c.emoji} {c.name}</option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor="expense-date">Date and time</Label>
              <Input id="expense-date" type="datetime-local" value={date} onChange={(e) => setDate(e.target.value)} />
            </div>
            <div>
              <Label htmlFor="expense-receipt">Receipt</Label>
              <Input
                id="expense-receipt"
                type="file"
                accept="image/*,application/pdf"
                capture="environment"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  if (f.size > 5 * 1024 * 1024) {
                    toast("Receipt file must be 5 MB or smaller.", "error");
                    return;
                  }
                  setReceiptName(f.name);
                  toast("Receipt attached to this expense.");
                }}
              />
              {receiptName && <p className="mt-1 truncate text-xs text-brand-lime">📎 {receiptName}</p>}
            </div>
          </div>

          {/* Split method */}
          <div>
            <Label>Split method</Label>
            <div className="flex flex-wrap gap-2">
              {SPLIT_METHODS.map((m) => (
                <button
                  key={m.value}
                  type="button"
                  onClick={() => setMethod(m.value)}
                  aria-pressed={method === m.value}
                  className={`rounded-xl px-3 py-2 text-xs font-bold transition ${method === m.value ? "bg-brand-purple text-white" : "bg-surface-3 text-muted hover:text-fg"}`}
                >
                  {m.label}
                </button>
              ))}
            </div>
            {method === "personal" && (
              <p className="mt-2 rounded-xl bg-surface-3/70 px-3 py-2 text-xs text-muted">
                Personal expenses are private. They count in your personal spending, never in group balances or shared feeds.
              </p>
            )}
          </div>

          {/* Paid by */}
          {method !== "personal" && (
            <div className="rounded-2xl border border-line p-4">
              <div className="mb-3 flex items-center justify-between">
                <Label className="mb-0">Paid by</Label>
                <button type="button" onClick={() => setMultiPayer((v) => !v)} className="text-xs font-bold text-brand-lime hover:underline">
                  {multiPayer ? "Switch to one payer" : "+ Multiple payers"}
                </button>
              </div>
              {!multiPayer ? (
                <div className="flex flex-wrap gap-2">
                  {members.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setSinglePayer(m.id)}
                      aria-pressed={singlePayer === m.id}
                      className={`flex items-center gap-2 rounded-2xl border px-3 py-2 text-sm font-semibold transition ${singlePayer === m.id ? "border-brand-lime bg-brand-lime/10 text-brand-lime" : "border-line bg-surface-3/50 hover:bg-surface-3"}`}
                    >
                      <Avatar name={m.displayName} color={m.avatarColor} emoji={m.emoji} size="xs" />
                      {m.displayName}{m.id === me && " (you)"}
                    </button>
                  ))}
                </div>
              ) : (
                <div className="space-y-2">
                  {members.map((m) => (
                    <div key={m.id} className="flex items-center gap-3">
                      <Avatar name={m.displayName} color={m.avatarColor} emoji={m.emoji} size="xs" />
                      <span className="flex-1 truncate text-sm">{m.displayName}</span>
                      <Input
                        value={payerAmounts[m.id] ?? ""}
                        onChange={(e) => setPayerAmounts((p) => ({ ...p, [m.id]: e.target.value.replace(/[^\d.]/g, "") }))}
                        inputMode="decimal"
                        placeholder="0"
                        className="w-28 py-2 text-right tabular-nums"
                        aria-label={`Amount paid by ${m.displayName}`}
                      />
                    </div>
                  ))}
                  <p className={`text-xs font-semibold ${multiPaid === amountMinor ? "text-brand-lime" : "text-brand-coral"}`}>
                    Payers total {formatMoney(multiPaid, currency)} {multiPaid === amountMinor ? "· matches the bill ✓" : `· needs ${formatMoney(amountMinor - multiPaid, currency)} more`}
                  </p>
                </div>
              )}
            </div>
          )}

          {/* Participants + split config */}
          {method !== "personal" && (
            <div className="rounded-2xl border border-line p-4">
              <div className="mb-3 flex items-center justify-between">
                <Label className="mb-0">Split between</Label>
                {method !== "itemwise" && (
                  <div className="flex gap-3">
                    <button type="button" onClick={() => setParticipants(members.map((m) => m.id))} className="text-xs font-bold text-brand-lime hover:underline">Everyone</button>
                    <button type="button" onClick={() => setParticipants([])} className="text-xs font-bold text-muted hover:underline">Clear</button>
                  </div>
                )}
              </div>

              {method === "itemwise" ? (
                <div className="space-y-4">
                  {items.map((it) => (
                    <div key={it.key} className="rounded-2xl bg-surface-3/50 p-3">
                      <div className="flex gap-2">
                        <Input
                          value={it.name}
                          onChange={(e) => setItems((list) => list.map((x) => (x.key === it.key ? { ...x, name: e.target.value } : x)))}
                          placeholder="Item name (e.g. Farmhouse Pizza)"
                          aria-label="Item name"
                        />
                        <Input
                          value={it.amount}
                          onChange={(e) => setItems((list) => list.map((x) => (x.key === it.key ? { ...x, amount: e.target.value.replace(/[^\d.]/g, "") } : x)))}
                          inputMode="decimal"
                          placeholder="₹0"
                          className="w-28 text-right tabular-nums"
                          aria-label="Item amount"
                        />
                        {items.length > 1 && (
                          <button type="button" onClick={() => setItems((list) => list.filter((x) => x.key !== it.key))} aria-label="Remove item" className="rounded-xl p-2 text-muted hover:text-brand-coral">
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {members.map((m) => {
                          const on = it.memberIds.includes(m.id);
                          return (
                            <button
                              key={m.id}
                              type="button"
                              onClick={() => setItems((list) => list.map((x) => (x.key === it.key ? { ...x, memberIds: on ? x.memberIds.filter((id) => id !== m.id) : [...x.memberIds, m.id] } : x)))}
                              aria-pressed={on}
                              className={`rounded-full px-2.5 py-1 text-[11px] font-bold transition ${on ? "bg-brand-lime text-ink" : "bg-surface-2 text-muted hover:text-fg"}`}
                            >
                              {m.displayName}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                  <Button type="button" variant="outline" size="sm" onClick={() => setItems((list) => [...list, { key: crypto.randomUUID(), name: "", amount: "", memberIds: [] }])}>
                    <Plus className="h-4 w-4" /> Add item
                  </Button>
                  <div className="grid grid-cols-3 gap-2">
                    <div><Label>Tax / fees</Label><Input value={tax} onChange={(e) => setTax(e.target.value.replace(/[^\d.]/g, ""))} inputMode="decimal" placeholder="0" /></div>
                    <div><Label>Tip</Label><Input value={tip} onChange={(e) => setTip(e.target.value.replace(/[^\d.]/g, ""))} inputMode="decimal" placeholder="0" /></div>
                    <div><Label>Discount</Label><Input value={discount} onChange={(e) => setDiscount(e.target.value.replace(/[^\d.]/g, ""))} inputMode="decimal" placeholder="0" /></div>
                  </div>
                  <p className="text-xs text-muted">Tax, tip and discount are shared in proportion to each person&apos;s items.</p>
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap gap-2">
                    {members.map((m) => {
                      const on = participants.includes(m.id);
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => toggleParticipant(m.id)}
                          aria-pressed={on}
                          className={`flex items-center gap-2 rounded-2xl border px-3 py-2 text-sm font-semibold transition ${on ? "border-brand-purple bg-brand-purple/15 text-fg" : "border-line bg-surface-3/40 text-muted hover:bg-surface-3"}`}
                        >
                          <Avatar name={m.displayName} color={m.avatarColor} emoji={m.emoji} size="xs" />
                          {m.displayName}
                        </button>
                      );
                    })}
                  </div>

                  {participants.length > 0 && method !== "equal" && (
                    <div className="mt-4 space-y-2">
                      {participants.map((id) => {
                        const m = members.find((x) => x.id === id)!;
                        const val = method === "exact" ? exact[id] ?? "" : method === "percentage" ? percents[id] ?? "" : shares[id] ?? "";
                        const setVal = (v: string) =>
                          method === "exact"
                            ? setExact((p) => ({ ...p, [id]: v }))
                            : method === "percentage"
                              ? setPercents((p) => ({ ...p, [id]: v }))
                              : setShares((p) => ({ ...p, [id]: v }));
                        return (
                          <div key={id} className="flex items-center gap-3">
                            <Avatar name={m.displayName} color={m.avatarColor} emoji={m.emoji} size="xs" />
                            <span className="flex-1 truncate text-sm">{m.displayName}</span>
                            <div className="relative w-32">
                              <Input
                                value={val}
                                onChange={(e) => setVal(e.target.value.replace(/[^\d.]/g, ""))}
                                inputMode="decimal"
                                placeholder="0"
                                className="py-2 pr-8 text-right tabular-nums"
                                aria-label={`${method} for ${m.displayName}`}
                              />
                              <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted">
                                {method === "exact" ? "₹" : method === "percentage" ? "%" : "sh"}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                      <SplitHelper method={method} participants={participants} exact={exact} percents={percents} shares={shares} amountMinor={amountMinor} currency={currency} onQuick={() => {
                        const n = participants.length;
                        if (method === "exact") {
                          const each = Math.floor(amountMinor / n);
                          let rem = amountMinor - each * n;
                          setExact(Object.fromEntries(participants.map((id) => { const extra = rem > 0 ? 1 : 0; if (rem > 0) rem--; return [id, majorString(each + extra)]; })));
                        } else if (method === "percentage") {
                          const bp = Math.floor(10000 / n);
                          let rem = 10000 - bp * n;
                          setPercents(Object.fromEntries(participants.map((id) => { const extra = rem > 0 ? 1 : 0; if (rem > 0) rem--; return [id, String((bp + extra) / 100)]; })));
                        } else {
                          setShares(Object.fromEntries(participants.map((id) => [id, "1"])));
                        }
                      }} />
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          <div>
            <div className="mb-1 flex items-center justify-between gap-2">
              <Label htmlFor="expense-notes" className="mb-0">Notes (optional)</Label>
              <button
                type="button"
                onClick={() => {
                  if (!navigator.geolocation) {
                    toast("Location is not supported in this browser.", "error");
                    return;
                  }
                  navigator.geolocation.getCurrentPosition(
                    (pos) => {
                      const link = `https://maps.google.com/?q=${pos.coords.latitude.toFixed(5)},${pos.coords.longitude.toFixed(5)}`;
                      setNotes((prev) => (prev.trim() ? `${prev.trim()}\n📍 ${link}` : `📍 ${link}`));
                      toast("Location tagged in notes!");
                    },
                    () => toast("Allow location access to tag this expense.", "error"),
                  );
                }}
                className="inline-flex items-center gap-1 rounded-lg bg-surface-3 px-2 py-1 text-[11px] font-semibold text-muted transition hover:text-fg"
              >
                <MapPin className="h-3 w-3 text-brand-lime" /> Tag location
              </button>
            </div>
            <Textarea id="expense-notes" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Anything the squad should remember." className="min-h-[70px]" maxLength={500} />
          </div>

          {/* Live preview */}
          <div className="rounded-2xl border border-dashed border-line bg-surface-3/40 p-4" aria-live="polite">
            <p className="text-xs font-bold uppercase tracking-wider text-muted">Live calculation preview</p>
            {previewError ? (
              <p className="mt-2 text-sm text-brand-coral">{previewError}</p>
            ) : preview ? (
              <ul className="mt-2 space-y-1.5 text-sm">
                {preview.rows.map((r) => (
                  <li key={r.memberId} className="flex items-center justify-between gap-3">
                    <span className="truncate">
                      {r.memberId === me ? "You" : r.name}{" "}
                      {r.netMinor > 0 ? <span className="text-brand-lime">will receive</span> : r.netMinor < 0 ? <span className="text-brand-coral">will owe</span> : <span className="text-muted">is settled</span>}
                    </span>
                    <span className={`font-display font-bold tabular-nums ${r.netMinor > 0 ? "text-brand-lime" : r.netMinor < 0 ? "text-brand-coral" : "text-muted"}`}>
                      {r.netMinor === 0 ? formatMoney(0, currency) : formatMoney(Math.abs(r.netMinor), currency)}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-sm text-muted">Enter an amount to see who owes what.</p>
            )}
          </div>

          {formError && <FieldError>{formError}</FieldError>}

          <div className="flex flex-col-reverse gap-3 sm:flex-row">
            <Button type="button" variant="soft" className="flex-1" onClick={onClose}>Cancel</Button>
            <Button type="button" className="flex-[1.4]" onClick={save} loading={saving}>
              {editing ? "Save changes" : method === "personal" ? "Save personal expense" : "Save expense"}
            </Button>
          </div>
        </div>
      )}
    </Modal>
  );
}

function SplitHelper({
  method, participants, exact, percents, shares, amountMinor, currency, onQuick,
}: {
  method: Method;
  participants: string[];
  exact: Record<string, string>;
  percents: Record<string, string>;
  shares: Record<string, string>;
  amountMinor: number;
  currency: string;
  onQuick?: () => void;
}) {
  let status = "";
  let ok = true;
  if (method === "exact") {
    const sum = participants.reduce((s, id) => s + (minorFromInput(exact[id] ?? "") ?? 0), 0);
    ok = sum === amountMinor;
    status = ok ? `Matches ${formatMoney(amountMinor, currency)} ✓` : `Total ${formatMoney(sum, currency)} · needs ${formatMoney(amountMinor - sum, currency)}`;
  } else if (method === "percentage") {
    const sum = participants.reduce((s, id) => s + (Number(percents[id] ?? 0) || 0), 0);
    ok = Math.abs(sum - 100) < 0.001;
    status = ok ? "Totals 100% ✓" : `Totals ${sum.toFixed(2)}% · must be exactly 100%`;
  } else if (method === "shares") {
    const sum = participants.reduce((s, id) => s + (Number(shares[id] ?? 0) || 0), 0);
    ok = sum > 0;
    status = sum > 0 ? `${sum} shares total` : "Add at least one share";
  }
  return (
    <div className="mt-2 flex items-center justify-between gap-2">
      <p className={`text-xs font-semibold ${ok ? "text-brand-lime" : "text-brand-coral"}`}>{status}</p>
      {onQuick && (
        <button type="button" onClick={onQuick} className="flex items-center gap-1 text-xs font-bold text-brand-lime hover:underline">
          <Zap className="h-3 w-3" /> Fill equally
        </button>
      )}
    </div>
  );
}
