"use client";

import { useMemo, useState } from "react";
import { Copy, Download, FileText, Pencil, Plus, Search, Trash2, Zap } from "lucide-react";
import { Avatar, AvatarStack, Badge, Button, Card, ConfirmDialog, EmptyState, Input, Modal, Select } from "@/components/ui/primitives";
import { useToast } from "@/components/providers";
import { apiDelete, apiPost, errorMessage } from "@/lib/client/api";
import { formatMoney } from "@/lib/calculations/money";
import { DEFAULT_CATEGORIES } from "@/lib/constants/categories";
import { formatDayLabel } from "@/lib/utils";
import type { TripDetail } from "@/types/api";
import type { ExpenseRecord } from "@/types";

const METHOD_LABEL: Record<string, string> = {
  equal: "Split equally",
  exact: "Exact amounts",
  percentage: "Percentage split",
  shares: "Split by shares",
  itemwise: "Item-wise split",
  personal: "Private personal expense",
};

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
  const [busy, setBusy] = useState(false);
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

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted">{filtered.length} of {detail.expenses.length} expense{detail.expenses.length === 1 ? "" : "s"} · total {fmt(filtered.reduce((s, e) => s + e.amountMinor, 0))}</p>
        <div className="flex flex-wrap gap-2">
          <a href={`/api/trips/${detail.trip.id}/export/csv`} className="inline-flex h-9 items-center gap-1.5 rounded-2xl border border-line px-3.5 text-xs font-semibold transition hover:bg-surface-3">
            <Download className="h-3.5 w-3.5" /> CSV
          </a>
          {canAdd && (
            <>
              <Button size="sm" variant="soft" onClick={onQuick}><Zap className="h-3.5 w-3.5" /> Quick Contri</Button>
              <Button size="sm" onClick={onAdd}><Plus className="h-4 w-4" /> Add expense</Button>
            </>
          )}
        </div>
      </div>

      <Card className="space-y-3 p-4">
        <div className="relative">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search expenses, notes or categories" className="pl-10" aria-label="Search expenses" />
        </div>
        <div className="grid gap-2 sm:grid-cols-3">
          <Select value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Filter by category">
            <option value="all">All categories</option>
            {(categoriesInTrip.length ? categoriesInTrip : DEFAULT_CATEGORIES.map((c) => c.name)).map((c) => {
              const def = DEFAULT_CATEGORIES.find((d) => d.name === c);
              return <option key={c} value={c}>{def?.emoji ?? "📦"} {c}</option>;
            })}
          </Select>
          <Select value={memberFilter} onChange={(e) => setMemberFilter(e.target.value)} aria-label="Filter by member">
            <option value="all">All members</option>
            {detail.members.map((m) => <option key={m.id} value={m.id}>{m.displayName}</option>)}
          </Select>
          <Select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort expenses">
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
            <option value="highest">Highest amount</option>
            <option value="lowest">Lowest amount</option>
          </Select>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={onlyMine} onChange={(e) => setOnlyMine(e.target.checked)} className="h-4 w-4 accent-[#C6FF3D]" />
          Only expenses involving me
        </label>
      </Card>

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
        <div className="space-y-6">
          {grouped.map(([day, list]) => (
            <section key={day}>
              <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-muted">{formatDayLabel(day)} · {fmt(list.reduce((s, e) => s + e.amountMinor, 0))}</h3>
              <div className="space-y-2.5">
                {list.map((e) => {
                  const share = myShare(e);
                  const impact = e.isPrivate ? 0 : myPaid(e) - share;
                  return (
                    <button
                      key={e.id}
                      onClick={() => setSelected(e)}
                      className="flex w-full items-center gap-3 rounded-[22px] border border-line bg-surface-2 p-3.5 text-left transition hover:-translate-y-0.5 hover:bg-surface-2/70 sm:gap-4 sm:p-4"
                    >
                      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-surface-3 text-xl sm:h-12 sm:w-12 sm:text-2xl" aria-hidden>{e.categoryEmoji}</span>
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-1.5">
                          <span className="truncate font-semibold">{e.title}</span>
                          {e.isPrivate && <Badge tone="purple">Private</Badge>}
                          {e.receiptName && <FileText className="h-3.5 w-3.5 text-brand-lime" aria-label="Receipt attached" />}
                        </span>
                        <span className="mt-0.5 block truncate text-xs text-muted">
                          Paid by {e.payers.map((p) => (p.memberId === me ? "you" : nameOf(p.memberId))).join(" + ")} · {new Date(e.date).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}
                        </span>
                        <span className="mt-1.5 flex items-center gap-2">
                          <AvatarStack members={e.splits.map((s) => { const m = memberOf(s.memberId); return { id: s.memberId, displayName: m?.displayName ?? "?", avatarColor: m?.avatarColor ?? "#8B5CF6", emoji: m?.emoji }; })} size="xs" max={5} />
                          <span className="text-[11px] text-muted">{e.splits.length} {e.splits.length === 1 ? "person" : "people"}</span>
                        </span>
                      </span>
                      <span className="shrink-0 text-right">
                        <span className="block font-display text-base font-bold tabular-nums sm:text-lg">{fmt(e.amountMinor)}</span>
                        {!e.isPrivate && (
                          <>
                            <span className="mt-0.5 block text-[11px] text-muted">Your share {fmt(share)}</span>
                            <span className={`mt-0.5 block text-[11px] font-semibold ${impact > 0 ? "text-brand-lime" : impact < 0 ? "text-brand-coral" : "text-muted"}`}>
                              {impact > 0 ? `You get ${fmt(impact)}` : impact < 0 ? `You owe ${fmt(-impact)}` : "No balance change"}
                            </span>
                          </>
                        )}
                        {e.isPrivate && <span className="mt-0.5 block text-[11px] text-muted">Only visible to you</span>}
                      </span>
                    </button>
                  );
                })}
              </div>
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
            <div className="flex items-center justify-between rounded-2xl bg-surface-3/60 px-4 py-3">
              <span className="text-sm text-muted">Total amount</span>
              <span className="font-display text-2xl font-bold tabular-nums">{fmt(selected.amountMinor)}</span>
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
              <p className="flex items-center gap-2 text-xs text-brand-lime"><FileText className="h-4 w-4" /> Receipt attached: {selected.receiptName}</p>
            )}
            {selected.version > 1 && (
              <p className="text-xs text-muted">Edited {selected.version - 1} time{selected.version > 2 ? "s" : ""}. Last update {new Date(selected.updatedAt).toLocaleString("en-IN")}.</p>
            )}

            <div className="flex flex-wrap gap-2">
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

