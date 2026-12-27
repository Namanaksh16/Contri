"use client";

import { useEffect, useMemo, useState } from "react";
import { Calculator, Copy, Download, Eye, EyeOff, FileText, Pencil, Plus, Search, Trash2, WifiOff, X, Zap } from "lucide-react";
import { Avatar, AvatarStack, Badge, Button, ConfirmDialog, EmptyState, Input, Modal, Select, Textarea } from "@/components/ui/primitives";
import { useToast } from "@/components/providers";
import { apiDelete, apiGet, apiPatch, apiPost, errorMessage } from "@/lib/client/api";
import { getOfflineExpenses, type QueuedOfflineExpense } from "@/lib/client/offline-queue";
import { formatMoney } from "@/lib/calculations/money";
import { DEFAULT_CATEGORIES } from "@/lib/constants/categories";
import { formatDayLabel } from "@/lib/utils";
import type { TripDetail } from "@/types/api";
import type { ExpenseRecord } from "@/types";
import { ExpenseCommentsSection } from "./ExpenseCommentsSection";

const METHOD_LABEL: Record<string, string> = {
  equal: "Split equally",
  exact: "Exact amounts",
  percentage: "Percentage split",
  shares: "Split by shares",
  itemwise: "Item-wise split",
  personal: "Private personal expense",
};

interface AuditEntry {
  id: string;
  action: "created" | "updated" | "deleted";
  actorMemberId: string;
  at: string;
  reason?: string;
  changes: { field: string; from: string; to: string }[];
}

interface DisputeEntry {
  id: string;
  kind: "question" | "correction";
  message: string;
  status: "open" | "resolved";
  raisedByMemberId: string;
  raisedByName: string;
  resolution: string | null;
  createdAt: string;
  replies: { id: string; authorMemberId: string; authorName: string; message: string; createdAt: string }[];
}

export function ExpensesTab({
  detail, onAdd, onQuick, onEdit, onChanged, canAdd,
}: {
  detail: TripDetail;
  onAdd: () => void;
  onQuick: () => void;
  onEdit: (e: ExpenseRecord) => void;
  onChanged: () => void;
  canAdd: boolean;
}) {
  const { toast } = useToast();
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("all");
  const [memberFilter, setMemberFilter] = useState("all");
  const [sort, setSort] = useState("newest");
  const [onlyMine, setOnlyMine] = useState(false);
  const [selected, setSelected] = useState<ExpenseRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ExpenseRecord | null>(null);
  const [calcOpen, setCalcOpen] = useState(false);
  const [offlineDrafts, setOfflineDrafts] = useState<QueuedOfflineExpense[]>([]);

  useEffect(() => {
    const syncQueue = () => {
      setOfflineDrafts(getOfflineExpenses().filter((item) => item.tripId === detail.trip.id));
    };
    syncQueue();
    window.addEventListener("contri-offline-queue-change", syncQueue);
    return () => window.removeEventListener("contri-offline-queue-change", syncQueue);
  }, [detail.trip.id]);
  const [busy, setBusy] = useState(false);
  const [audit, setAudit] = useState<AuditEntry[]>([]);
  const [disputes, setDisputes] = useState<DisputeEntry[]>([]);
  const [detailLoading, setDetailLoading] = useState(false);
  const [disputeKind, setDisputeKind] = useState<"question" | "correction">("question");
  const [disputeMsg, setDisputeMsg] = useState("");
  const [replyFor, setReplyFor] = useState<string | null>(null);
  const [replyMsg, setReplyMsg] = useState("");
  const [disputeBusy, setDisputeBusy] = useState(false);
  const currency = detail.trip.baseCurrency;
  const fmt = (m: number) => formatMoney(m, currency);
  const me = detail.currentMemberId;

  const memberOf = (id: string) => detail.members.find((m) => m.id === id);
  const nameOf = (id: string) => memberOf(id)?.displayName ?? "Unknown";

  const myShare = (e: ExpenseRecord) => e.splits.filter((s) => s.memberId === me).reduce((s, x) => s + x.amountMinor, 0);
  const myPaid = (e: ExpenseRecord) => e.payers.filter((s) => s.memberId === me).reduce((s, x) => s + x.amountMinor, 0);

  const filtered = useMemo(() => {
    let list = [...detail.expenses];
    const q = search.trim().toLowerCase();
    if (q) list = list.filter((e) => e.title.toLowerCase().includes(q) || e.notes.toLowerCase().includes(q) || e.categoryName.toLowerCase().includes(q));
    if (category !== "all") list = list.filter((e) => e.categoryName === category);
    if (memberFilter !== "all") list = list.filter((e) => [...e.payers, ...e.splits].some((a) => a.memberId === memberFilter));
    if (onlyMine) list = list.filter((e) => e.isPrivate || [...e.payers, ...e.splits].some((a) => a.memberId === me) || e.createdByMemberId === me);
    list.sort((a, b) => {
      switch (sort) {
        case "oldest": return a.date.localeCompare(b.date);
        case "highest": return b.amountMinor - a.amountMinor;
        case "lowest": return a.amountMinor - b.amountMinor;
        default: return b.date.localeCompare(a.date);
      }
    });
    return list;
  }, [detail.expenses, search, category, memberFilter, onlyMine, sort, me]);

  const grouped = useMemo(() => {
    const map = new Map<string, ExpenseRecord[]>();
    for (const e of filtered) {
      const day = e.date.slice(0, 10);
      map.set(day, [...(map.get(day) ?? []), e]);
    }
    return [...map.entries()];
  }, [filtered]);

  const categoriesInTrip = useMemo(() => [...new Set(detail.expenses.map((e) => e.categoryName))], [detail.expenses]);

  const reloadDetail = async (expenseId: string) => {
    setDetailLoading(true);
    try {
      const res = await apiGet<{ audit: AuditEntry[]; disputes: DisputeEntry[] }>(`/api/expenses/${expenseId}`);
      setAudit(res.data.audit ?? []);
      setDisputes(res.data.disputes ?? []);
    } catch {
      /* history is optional; the expense still shows */
    } finally {
      setDetailLoading(false);
    }
  };

  useEffect(() => {
    if (!selected) {
      setAudit([]);
      setDisputes([]);
      setReplyFor(null);
      setReplyMsg("");
      setDisputeMsg("");
      return;
    }
    setDisputeKind("question");
    setReplyFor(null);
    void reloadDetail(selected.id);
  }, [selected]);

  async function raiseDispute() {
    if (!selected || disputeMsg.trim().length < 2) {
      toast("Write a short note about the problem.", "error");
      return;
    }
    setDisputeBusy(true);
    try {
      await apiPost(`/api/expenses/${selected.id}/disputes`, { kind: disputeKind, message: disputeMsg.trim() });
      setDisputeMsg("");
      toast("Question added. Balances did not change.");
      await reloadDetail(selected.id);
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setDisputeBusy(false);
    }
  }

  async function replyDispute(disputeId: string) {
    if (!selected || !replyMsg.trim()) return;
    setDisputeBusy(true);
    try {
      await apiPatch(`/api/expenses/${selected.id}/disputes/${disputeId}`, { action: "reply", message: replyMsg.trim() });
      setReplyMsg("");
      setReplyFor(null);
      await reloadDetail(selected.id);
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setDisputeBusy(false);
    }
  }

  async function resolveDispute(disputeId: string) {
    if (!selected) return;
    setDisputeBusy(true);
    try {
      const resolution = replyFor === disputeId ? replyMsg.trim() : "";
      await apiPatch(`/api/expenses/${selected.id}/disputes/${disputeId}`, { action: "resolve", resolution });
      setReplyMsg("");
      setReplyFor(null);
      toast("Marked as resolved.");
      await reloadDetail(selected.id);
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setDisputeBusy(false);
    }
  }

  async function duplicate(e: ExpenseRecord) {
    setBusy(true);
    try {
      await apiPost(`/api/trips/${detail.trip.id}/expenses`, {
        title: `${e.title} (copy)`,
        amountMinor: e.amountMinor,
        categoryName: e.categoryName,
        categoryEmoji: e.categoryEmoji,
        splitMethod: e.splitMethod,
        paidBy: e.payers,
        splitBetween: e.splits.map((s) => s.memberId),
        exactSplits: e.splits,
        percentages: e.splits.map((s) => ({ memberId: s.memberId, percent: Math.round((s.amountMinor / e.amountMinor) * 10000) / 100 })),
        shares: e.splits.map((s) => ({ memberId: s.memberId, shares: Math.max(1, Math.round((s.amountMinor / e.amountMinor) * 100)) })),
        items: e.items,
        taxMinor: e.taxMinor,
        discountMinor: e.discountMinor,
        notes: e.notes,
        date: new Date().toISOString(),
        isPrivate: e.isPrivate,
        idempotencyKey: crypto.randomUUID(),
      });
      toast("Expense duplicated. Check the date and amount.");
      setSelected(null);
      onChanged();
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!deleteTarget) return;
    setBusy(true);
    try {
      await apiDelete(`/api/expenses/${deleteTarget.id}`);
      toast("Expense deleted. Balances recalculated.");
      setDeleteTarget(null);
      setSelected(null);
      onChanged();
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setBusy(false);
    }
  }

  async function toggleHide(e: ExpenseRecord) {
    setBusy(true);
    try {
      const res = await apiPost<ExpenseRecord>(`/api/expenses/${e.id}/hide`, { isHidden: !e.isHidden });
      toast(res.message ?? (res.data.isHidden ? "Expense hidden from calculations." : "Expense restored to calculations."));
      if (selected?.id === e.id) setSelected(res.data);
      onChanged();
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[13px] text-muted">
          Showing <span className="num font-medium text-fg">{filtered.length}</span> of <span className="num">{detail.expenses.length}</span> bills ·{" "}
          <span className="num font-medium text-fg">{fmt(filtered.filter((e) => !e.isHidden).reduce((s, e) => s + e.amountMinor, 0))}</span>
        </p>
        <div className="flex flex-wrap gap-2">
          {canAdd && (
            <>
              <Button size="sm" variant="outline" onClick={onQuick}><Zap className="h-3.5 w-3.5" aria-hidden /> Quick Contri</Button>
              <Button size="sm" onClick={onAdd}><Plus className="h-4 w-4" aria-hidden /> Add expense</Button>
            </>
          )}
        </div>
      </div>

      {calcOpen && <ExpenseCalculator onClose={() => setCalcOpen(false)} />}

      <div className="rounded-xl border border-line bg-surface-2 p-2.5">
        <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search bills, notes or categories" className="h-10 pl-9" aria-label="Search expenses" />
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:w-auto">
            <Select value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Filter by category" className="h-10 py-0 lg:w-[160px]">
              <option value="all">All categories</option>
              {(categoriesInTrip.length ? categoriesInTrip : DEFAULT_CATEGORIES.map((c) => c.name)).map((c) => {
                const def = DEFAULT_CATEGORIES.find((d) => d.name === c);
                return <option key={c} value={c}>{def?.name ?? c}</option>;
              })}
            </Select>
            <Select value={memberFilter} onChange={(e) => setMemberFilter(e.target.value)} aria-label="Filter by member" className="h-10 py-0 lg:w-[140px]">
              <option value="all">All members</option>
              {detail.members.map((m) => <option key={m.id} value={m.id}>{m.displayName}</option>)}
            </Select>
            <Select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort expenses" className="col-span-2 h-10 py-0 sm:col-span-1 lg:w-[150px]">
              <option value="newest">Newest first</option>
              <option value="oldest">Oldest first</option>
              <option value="highest">Highest amount</option>
              <option value="lowest">Lowest amount</option>
            </Select>
          </div>
        </div>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-line/70 px-1 pt-2">
          <label className="flex min-h-8 cursor-pointer items-center gap-2 text-[13px]">
            <input type="checkbox" checked={onlyMine} onChange={(e) => setOnlyMine(e.target.checked)} className="h-4 w-4 accent-[var(--brand-forest)]" />
            Only bills that involve me
          </label>
          <div className="flex items-center gap-1">
            <button type="button" onClick={() => setCalcOpen((v) => !v)} className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[12px] font-medium text-muted transition-colors hover:bg-surface-3 hover:text-fg">
              <Calculator className="h-3.5 w-3.5" aria-hidden /> Calculator
            </button>
            <a href={`/api/trips/${detail.trip.id}/export/csv`} className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[12px] font-medium text-muted transition-colors hover:bg-surface-3 hover:text-fg">
              <Download className="h-3.5 w-3.5" aria-hidden /> Export CSV
            </a>
          </div>
        </div>
      </div>

      {offlineDrafts.length > 0 && (
        <div className="mb-3 overflow-hidden rounded-2xl border border-amber-500/30 bg-surface-2">
          <div className="flex items-center justify-between gap-2 bg-amber-500/10 px-4 py-2 text-[12px] font-medium text-amber-300">
            <span className="flex items-center gap-1.5">
              <WifiOff className="h-3.5 w-3.5" aria-hidden />
              Pending offline sync ({offlineDrafts.length})
            </span>
            <span>Will sync automatically when online</span>
          </div>
          <ul className="divide-y divide-line">
            {offlineDrafts.map((item) => {
              const body = item.body as { amountMinor?: number; categoryEmoji?: string; date?: string };
              return (
                <li key={item.id} className="flex items-center gap-3 px-4 py-3 sm:px-5">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[10px] border border-line bg-surface text-lg" aria-hidden>
                    {body.categoryEmoji ?? "🧾"}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="truncate text-[14px] font-medium">{item.title}</span>
                      <Badge tone="amber">Pending sync</Badge>
                    </div>
                    <p className="mt-0.5 text-[12px] text-muted">
                      Saved offline · {new Date(item.queuedAt).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}
                    </p>
                  </div>
                  {typeof body.amountMinor === "number" && (
                    <span className="num text-[14px] font-semibold">{fmt(body.amountMinor)}</span>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {filtered.length === 0 ? (
        detail.expenses.length === 0 ? (
          <EmptyState
            emoji="🫣"
            title="Wow. A trip without spending money? Teach us your ways."
            hint="Add the first bill and Contri will do the awkward math."
            action={canAdd ? <Button onClick={onAdd}><Plus className="h-4 w-4" /> Add First Expense</Button> : undefined}
          />
        ) : (
          <EmptyState emoji="🔎" title="We looked everywhere. Even under the hotel bed." hint="Try a different search, category or member." />
        )
      ) : (
        <div className="overflow-hidden rounded-2xl border border-line bg-surface-2">
          {grouped.map(([day, list], gi) => (
            <section key={day} aria-label={formatDayLabel(day)} className={gi > 0 ? "border-t border-line" : ""}>
              <div className="flex items-center justify-between gap-3 bg-surface px-4 py-2 sm:px-5">
                <h3 className="text-[12px] font-medium text-muted">{formatDayLabel(day)}</h3>
                <span className="num text-[12px] text-muted">{fmt(list.filter((e) => !e.isHidden).reduce((s, e) => s + e.amountMinor, 0))}</span>
              </div>
              <ul className="divide-y divide-line border-t border-line">
                {list.map((e) => {
                  const share = myShare(e);
                  const impact = e.isPrivate || e.isHidden ? 0 : myPaid(e) - share;
                  const hidden = Boolean(e.isHidden);
                  return (
                    <li key={e.id}>
                      <div
                        onClick={() => setSelected(e)}
                        role="button"
                        tabIndex={0}
                        aria-label={`Open ${e.title}, ${fmt(e.amountMinor)}`}
                        onKeyDown={(ev) => {
                          if (ev.key === "Enter" || ev.key === " ") {
                            ev.preventDefault();
                            setSelected(e);
                          }
                        }}
                        className={`flex w-full cursor-pointer items-start gap-3 px-4 py-3.5 text-left transition-colors hover:bg-surface-3/40 sm:items-center sm:gap-4 sm:px-5 ${hidden ? "opacity-55" : ""}`}
                      >
                        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[10px] border border-line bg-surface text-lg" aria-hidden>{e.categoryEmoji}</span>
                        <span className="min-w-0 flex-1">
                          <span className="flex flex-wrap items-center gap-1.5">
                            <span className={`truncate text-[14px] font-medium ${hidden ? "line-through" : ""}`}>{e.title}</span>
                            {e.isPrivate && <Badge tone="purple">Private</Badge>}
                            {hidden && <Badge tone="amber">Hidden</Badge>}
                            {e.receiptName && <FileText className="h-3.5 w-3.5 shrink-0 text-muted" aria-label="Receipt attached" />}
                          </span>
                          <span className="mt-0.5 block truncate text-[12px] text-muted">
                            Paid by {e.payers.map((p) => (p.memberId === me ? "you" : nameOf(p.memberId))).join(" + ")} · {e.splits.length} {e.splits.length === 1 ? "person" : "people"} · {new Date(e.date).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}
                          </span>
                          <span className="mt-1.5 hidden items-center gap-1.5 sm:flex">
                            <AvatarStack members={e.splits.map((s) => { const m = memberOf(s.memberId); return { id: s.memberId, displayName: m?.displayName ?? "?", avatarColor: m?.avatarColor ?? "#164B36", emoji: m?.emoji }; })} size="xs" max={5} />
                            <span className="text-[11px] text-muted">{METHOD_LABEL[e.splitMethod] ?? e.splitMethod}</span>
                          </span>
                        </span>
                        <span className="flex shrink-0 items-start gap-1.5 text-right sm:items-center sm:gap-2">
                          <span>
                            <span className={`num block font-display text-[15px] font-semibold sm:text-[17px] ${hidden ? "line-through" : ""}`}>{fmt(e.amountMinor)}</span>
                            {hidden ? (
                              <span className="mt-0.5 block text-[11px] text-muted">Excluded from totals</span>
                            ) : !e.isPrivate ? (
                              <>
                                <span className="mt-0.5 block text-[11px] text-muted">Your share <span className="num">{fmt(share)}</span></span>
                                <span className={`mt-0.5 block text-[11px] font-medium ${impact > 0 ? "text-brand-green" : impact < 0 ? "text-brand-coral" : "text-muted"}`}>
                                  {impact > 0 ? `You get ${fmt(impact)}` : impact < 0 ? `You owe ${fmt(-impact)}` : "No balance change"}
                                </span>
                              </>
                            ) : (
                              <span className="mt-0.5 block text-[11px] text-muted">Only visible to you</span>
                            )}
                          </span>
                          {detail.role !== "viewer" && (
                            <button
                              type="button"
                              onClick={(ev) => {
                                ev.stopPropagation();
                                toggleHide(e);
                              }}
                              disabled={busy}
                              title={hidden ? "Unhide expense" : "Hide expense"}
                              aria-label={hidden ? `Unhide ${e.title}` : `Hide ${e.title}`}
                              className="grid h-9 w-9 place-items-center rounded-lg text-muted transition-colors hover:bg-surface-3 hover:text-fg"
                            >
                              {hidden ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                            </button>
                          )}
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      )}

      {/* Expense detail */}
      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected ? `${selected.categoryEmoji} ${selected.title}` : ""}
        subtitle={selected ? `${METHOD_LABEL[selected.splitMethod]} · ${new Date(selected.date).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}` : undefined}
      >
        {selected && (
          <div className="space-y-5">
            <div className="flex items-center justify-between rounded-xl border border-line bg-surface px-4 py-3">
              <span className="text-[13px] text-muted">Total amount</span>
              <span className="num font-display text-2xl font-semibold">{fmt(selected.amountMinor)}</span>
            </div>

            <div>
              <p className="mb-2 text-xs font-bold uppercase tracking-wider text-muted">Paid by</p>
              <ul className="space-y-1.5">
                {selected.payers.map((p) => {
                  const m = memberOf(p.memberId);
                  return (
                    <li key={p.memberId} className="flex items-center gap-2 text-sm">
                      <Avatar name={m?.displayName ?? "?"} color={m?.avatarColor} emoji={m?.emoji} size="xs" />
                      <span className="flex-1">{m?.displayName}{p.memberId === me ? " (you)" : ""}</span>
                      <span className="font-semibold tabular-nums">{fmt(p.amountMinor)}</span>
                    </li>
                  );
                })}
              </ul>
            </div>

            <div>
              <p className="mb-2 text-xs font-bold uppercase tracking-wider text-muted">Split between</p>
              <ul className="space-y-1.5">
                {selected.splits.map((s) => {
                  const m = memberOf(s.memberId);
                  return (
                    <li key={s.memberId} className="flex items-center gap-2 text-sm">
                      <Avatar name={m?.displayName ?? "?"} color={m?.avatarColor} emoji={m?.emoji} size="xs" />
                      <span className="flex-1">{m?.displayName}{s.memberId === me ? " (you)" : ""}</span>
                      <span className="font-semibold tabular-nums">{fmt(s.amountMinor)}</span>
                    </li>
                  );
                })}
              </ul>
            </div>

            {selected.items && selected.items.length > 0 && (
              <div>
                <p className="mb-2 text-xs font-bold uppercase tracking-wider text-muted">Items</p>
                <ul className="space-y-1.5 text-sm">
                  {selected.items.map((it, i) => (
                    <li key={`${it.name}-${i}`} className="flex justify-between gap-3">
                      <span className="truncate">{it.name} <span className="text-xs text-muted">· {it.memberIds.map((id) => nameOf(id)).join(", ")}</span></span>
                      <span className="tabular-nums">{fmt(it.amountMinor)}</span>
                    </li>
                  ))}
                </ul>
                {(selected.taxMinor || selected.tipMinor || selected.discountMinor) ? (
                  <p className="mt-2 text-xs text-muted">
                    {selected.taxMinor ? `Tax ${fmt(selected.taxMinor)} · ` : ""}{selected.tipMinor ? `Tip ${fmt(selected.tipMinor)} · ` : ""}{selected.discountMinor ? `Discount ${fmt(selected.discountMinor)}` : ""}
                  </p>
                ) : null}
              </div>
            )}

            {selected.notes && (
              <div>
                <p className="mb-1 text-xs font-bold uppercase tracking-wider text-muted">Notes</p>
                <p className="rounded-2xl bg-surface-3/60 px-4 py-3 text-sm">{selected.notes}</p>
              </div>
            )}
            {selected.receiptName && (
              <p className="flex items-center gap-2 text-[12px] text-muted"><FileText className="h-4 w-4" /> Receipt attached: {selected.receiptName}</p>
            )}
            {selected.version > 1 && (
              <p className="text-xs text-muted">Edited {selected.version - 1} time{selected.version > 2 ? "s" : ""}. Last update {new Date(selected.updatedAt).toLocaleString("en-IN")}.</p>
            )}

            {/* ---------- Expense history (audit trail) ---------- */}
            <div>
              <p className="mb-2 text-xs font-bold uppercase tracking-wider text-muted">History</p>
              {detailLoading && audit.length === 0 ? (
                <p className="text-[12px] text-muted">Loading history…</p>
              ) : audit.length === 0 ? (
                <p className="text-[12px] text-muted">No history recorded yet for this expense.</p>
              ) : (
                <ol className="space-y-2.5">
                  {[...audit].reverse().map((a) => (
                    <li key={a.id} className="rounded-xl border border-line bg-surface px-3 py-2.5 text-[12px]">
                      <p className="font-medium">
                        {a.action === "created" ? "Created" : a.action === "updated" ? "Edited" : "Deleted"} by {nameOf(a.actorMemberId)} · {new Date(a.at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}
                      </p>
                      {a.reason && <p className="mt-0.5 text-muted">Reason: {a.reason}</p>}
                      {a.changes.length > 0 && (
                        <ul className="mt-1 space-y-0.5 text-muted">
                          {a.changes.map((c, ci) => (
                            <li key={`${a.id}-${ci}`}>
                              <span className="text-fg/80">{c.field}:</span> {c.from || "—"} → {c.to || "—"}
                            </li>
                          ))}
                        </ul>
                      )}
                    </li>
                  ))}
                </ol>
              )}
            </div>

            {/* ---------- Questions and correction requests ---------- */}
            <div>
              <p className="mb-2 text-xs font-bold uppercase tracking-wider text-muted">Questions &amp; corrections</p>
              {disputes.length === 0 ? (
                <p className="text-[12px] text-muted">No questions on this expense. A question never changes balances.</p>
              ) : (
                <ul className="space-y-2.5">
                  {disputes.map((d) => (
                    <li key={d.id} className="rounded-xl border border-line bg-surface px-3 py-2.5 text-[12px]">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-medium">{d.raisedByName}</span>
                        <Badge tone={d.status === "open" ? "amber" : "green"}>{d.status === "open" ? (d.kind === "correction" ? "Correction requested" : "Question") : "Resolved"}</Badge>
                      </div>
                      <p className="mt-1">{d.message}</p>
                      {d.replies.length > 0 && (
                        <ul className="mt-2 space-y-1.5 border-l-2 border-line pl-2.5">
                          {d.replies.map((r) => (
                            <li key={r.id}><span className="font-medium">{r.authorName}:</span> {r.message}</li>
                          ))}
                        </ul>
                      )}
                      {d.status === "resolved" && (
                        <p className="mt-1.5 text-muted">Resolved{d.resolution ? `: ${d.resolution}` : " without changes."}</p>
                      )}
                      {d.status === "open" && (
                        <div className="mt-2 space-y-1.5">
                          {replyFor === d.id && (
                            <Textarea
                              value={replyMsg}
                              onChange={(e) => setReplyMsg(e.target.value)}
                              placeholder="Write a reply or a short resolution note…"
                              className="min-h-[56px] text-[12px]"
                              aria-label={`Reply to ${d.raisedByName}`}
                              maxLength={500}
                            />
                          )}
                          <div className="flex flex-wrap gap-2">
                            <Button size="sm" variant="soft" onClick={() => { setReplyFor(replyFor === d.id ? null : d.id); setReplyMsg(""); }}>
                              {replyFor === d.id ? "Close" : "Reply"}
                            </Button>
                            {replyFor === d.id && (
                              <Button size="sm" variant="outline" onClick={() => replyDispute(d.id)} loading={disputeBusy}>
                                Send reply
                              </Button>
                            )}
                            {(d.raisedByMemberId === me || detail.role === "owner" || detail.role === "admin") && (
                              <Button size="sm" variant="outline" onClick={() => resolveDispute(d.id)} loading={disputeBusy}>
                                Mark resolved
                              </Button>
                            )}
                          </div>
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              )}
              {detail.role !== "viewer" && (
                <div className="mt-2.5 space-y-2 rounded-xl border border-dashed border-line p-2.5">
                  <div className="flex gap-2">
                    <Button size="sm" variant={disputeKind === "question" ? "primary" : "soft"} onClick={() => setDisputeKind("question")}>Question</Button>
                    <Button size="sm" variant={disputeKind === "correction" ? "primary" : "soft"} onClick={() => setDisputeKind("correction")}>Request correction</Button>
                  </div>
                  <Textarea
                    value={disputeMsg}
                    onChange={(e) => setDisputeMsg(e.target.value)}
                    placeholder={disputeKind === "correction" ? "What is wrong with this bill?" : "Ask the group about this expense…"}
                    className="min-h-[56px] text-[12px]"
                    aria-label="Describe the question or correction"
                    maxLength={1000}
                  />
                  <Button size="sm" onClick={raiseDispute} loading={disputeBusy} disabled={disputeMsg.trim().length < 2}>
                    {disputeKind === "correction" ? "Request correction" : "Raise a question"}
                  </Button>
                  <p className="text-[11px] text-muted">A question or correction request does not change any balance. Edit the expense separately if the group agrees.</p>
                </div>
              )}
            </div>

            <ExpenseCommentsSection expenseId={selected.id} members={detail.members} />

            <div className="flex flex-wrap gap-2">
              {detail.role !== "viewer" && (
                <Button variant="soft" size="sm" onClick={() => toggleHide(selected)} loading={busy}>
                  {selected.isHidden ? <><Eye className="h-3.5 w-3.5" /> Unhide</> : <><EyeOff className="h-3.5 w-3.5" /> Hide</>}
                </Button>
              )}
              <Button
                variant="soft"
                size="sm"
                onClick={() => {
                  const exp = selected;
                  setSelected(null);
                  onEdit(exp);
                }}
              >
                <Pencil className="h-3.5 w-3.5" /> Edit
              </Button>
              <Button variant="soft" size="sm" onClick={() => duplicate(selected)} loading={busy}>
                <Copy className="h-3.5 w-3.5" /> Duplicate
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="text-brand-coral"
                onClick={() => {
                  setDeleteTarget(selected);
                }}
              >
                <Trash2 className="h-3.5 w-3.5" /> Delete
              </Button>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={remove}
        title={`Delete "${deleteTarget?.title}"?`}
        message={
          deleteTarget ? (
            <>
              This removes the expense from the trip. All member balances are recalculated on the server.
              {!deleteTarget.isPrivate && (
                <span className="mt-2 block font-semibold text-brand-coral">
                  Your net balance will change by {fmt(-(myPaid(deleteTarget) - myShare(deleteTarget)))}.
                </span>
              )}
              {deleteTarget.isPrivate && <span className="mt-2 block">This was a private expense, so group balances are not affected.</span>}
            </>
          ) : ""
        }
        confirmLabel="Delete expense"
        danger
        loading={busy}
      />
    </div>
  );
}

/* ------------------------------ 320x440 Calculator ------------------------------ */
function evaluateCalc(expr: string): string {
  const cleaned = expr.replace(/×/g, "*").replace(/÷/g, "/").trim();
  if (!cleaned || !/^[0-9+\-*/.%()\s]+$/.test(cleaned)) return "Error";
  try {
    const normalized = cleaned.replace(/(\d+(?:\.\d+)?)%/g, "($1/100)");
    const result = Function(`"use strict"; return (${normalized})`)() as unknown;
    if (typeof result !== "number" || !Number.isFinite(result)) return "Error";
    return Number.isInteger(result) ? String(result) : String(Math.round(result * 10000) / 10000);
  } catch {
    return "Error";
  }
}

function ExpenseCalculator({ onClose }: { onClose: () => void }) {
  const { toast } = useToast();
  const [expr, setExpr] = useState("0");
  const [justEvaluated, setJustEvaluated] = useState(false);

  const press = (key: string) => {
    if (key === "C") {
      setExpr("0");
      setJustEvaluated(false);
      return;
    }
    if (key === "⌫") {
      setExpr((prev) => (prev.length <= 1 || prev === "Error" ? "0" : prev.slice(0, -1)));
      setJustEvaluated(false);
      return;
    }
    if (key === "=") {
      const res = evaluateCalc(expr);
      setExpr(res);
      setJustEvaluated(true);
      return;
    }
    const isOp = ["+", "-", "×", "÷", "%"].includes(key);
    setExpr((prev) => {
      if (prev === "Error") return isOp ? "0" : key;
      if (justEvaluated && !isOp) {
        setJustEvaluated(false);
        return key === "." ? "0." : key;
      }
      setJustEvaluated(false);
      if (prev === "0" && !isOp && key !== ".") return key;
      return prev + key;
    });
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") { onClose(); return; }
      if (/^[0-9.]$/.test(e.key)) press(e.key);
      else if (e.key === "+") press("+");
      else if (e.key === "-") press("-");
      else if (e.key === "*") press("×");
      else if (e.key === "/") { e.preventDefault(); press("÷"); }
      else if (e.key === "%") press("%");
      else if (e.key === "Enter" || e.key === "=") { e.preventDefault(); press("="); }
      else if (e.key === "Backspace") press("⌫");
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expr, justEvaluated, onClose]);

  const buttons = [
    ["C", "⌫", "%", "÷"],
    ["7", "8", "9", "×"],
    ["4", "5", "6", "-"],
    ["1", "2", "3", "+"],
    ["0", ".", "="],
  ];

  return (
    <div className="fixed bottom-24 right-4 z-50 flex h-[440px] w-[320px] max-w-[calc(100vw-2rem)] flex-col rounded-[24px] border border-line bg-surface-2 p-4 shadow-2xl lg:bottom-5 lg:right-5">
      <div className="flex items-center justify-between">
        <span className="text-xs font-bold uppercase tracking-wider text-muted">Calculator</span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              navigator.clipboard?.writeText(expr).then(() => toast("Copied result")).catch(() => {});
            }}
            className="rounded-lg bg-surface-3 px-2 py-1 text-[11px] font-semibold text-muted hover:text-fg"
          >
            Copy
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close calculator"
            className="grid h-7 w-7 place-items-center rounded-lg text-muted hover:bg-surface-3 hover:text-fg"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="my-3 flex h-20 items-end justify-end overflow-hidden rounded-xl border border-line bg-surface px-4 py-3">
        <span className="num truncate font-display text-3xl font-semibold">{expr}</span>
      </div>

      <div className="grid flex-1 grid-cols-4 gap-2">
        {buttons.flat().map((b) => {
          const isOp = ["÷", "×", "-", "+"].includes(b);
          const isEq = b === "=";
          const isZero = b === "0";
          return (
            <button
              key={b}
              type="button"
              onClick={() => press(b)}
              className={`flex items-center justify-center rounded-2xl font-display text-lg font-bold transition active:scale-95 ${
                isZero ? "col-span-2" : ""
              } ${
                isEq
                  ? "bg-brand-forest text-paper hover:brightness-110"
                  : isOp
                    ? "bg-surface-3 text-brand-forest hover:brightness-95"
                    : b === "C" || b === "⌫" || b === "%"
                      ? "bg-surface-3 text-muted hover:text-fg"
                      : "bg-surface-3/60 text-fg hover:bg-surface-3"
              }`}
            >
              {b}
            </button>
          );
        })}
      </div>
    </div>
  );
}

