"use client";

import { useEffect, useState } from "react";
import { Pencil, Wallet } from "lucide-react";
import { Button, Card, Input, Label, Modal, Progress } from "@/components/ui/primitives";
import { useToast } from "@/components/providers";
import { apiGet, apiPut, errorMessage } from "@/lib/client/api";
import { formatMoney, parseAmountToMinor } from "@/lib/calculations/money";
import { DEFAULT_CATEGORIES } from "@/lib/constants/categories";
import type { BudgetStatus } from "@/lib/calculations/budget-engine";
import type { TripDetail } from "@/types/api";

interface BudgetsPayload {
  trip: BudgetStatus;
  daily: BudgetStatus;
  personal: BudgetStatus;
  categories: Array<BudgetStatus & { name: string }>;
  raw: {
    dailyMinor: number;
    personalMinor: number;
    categories: Record<string, number>;
  };
}

export function BudgetsSection({ detail }: { detail: TripDetail }) {
  const { toast } = useToast();
  const [data, setData] = useState<BudgetsPayload | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [dailyInput, setDailyInput] = useState("");
  const [personalInput, setPersonalInput] = useState("");
  const [catInputs, setCatInputs] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const currency = detail.trip.baseCurrency;
  const fmt = (m: number) => formatMoney(m, currency);
  const isManager = detail.role === "owner" || detail.role === "admin";

  useEffect(() => {
    apiGet<BudgetsPayload>(`/api/trips/${detail.trip.id}/budgets`)
      .then((res) => setData(res.data))
      .catch(() => {});
  }, [detail.trip.id, detail.totalExpensesMinor]);

  function openEdit() {
    if (!data) return;
    setDailyInput(data.raw.dailyMinor > 0 ? String(data.raw.dailyMinor / 100) : "");
    setPersonalInput(data.raw.personalMinor > 0 ? String(data.raw.personalMinor / 100) : "");
    const cats: Record<string, string> = {};
    for (const c of DEFAULT_CATEGORIES.slice(0, 6)) {
      const m = data.raw.categories[c.name] ?? 0;
      cats[c.name] = m > 0 ? String(m / 100) : "";
    }
    setCatInputs(cats);
    setEditOpen(true);
  }

  async function save() {
    setSaving(true);
    try {
      const personalMinor = personalInput.trim() ? parseAmountToMinor(personalInput) : 0;
      const payload: {
        personalMinor: number;
        dailyMinor?: number;
        categories?: Record<string, number>;
      } = { personalMinor };

      if (isManager) {
        payload.dailyMinor = dailyInput.trim() ? parseAmountToMinor(dailyInput) : 0;
        const categories: Record<string, number> = {};
        for (const [name, val] of Object.entries(catInputs)) {
          if (val.trim()) categories[name] = parseAmountToMinor(val);
        }
        payload.categories = categories;
      }

      const res = await apiPut<BudgetsPayload>(`/api/trips/${detail.trip.id}/budgets`, payload);
      setData(res.data);
      setEditOpen(false);
      toast("Budgets updated.");
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setSaving(false);
    }
  }

  if (!data) return null;

  const bars = [
    { label: "Today's spend (daily budget)", status: data.daily },
    { label: "Your personal budget", status: data.personal },
    ...data.categories.map((c) => ({ label: `${c.name} budget`, status: c })),
  ].filter((b) => b.status.budgetMinor > 0);

  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Wallet className="h-4 w-4 text-brand-lime" />
          <div>
            <h3 className="font-display text-lg font-bold">Daily, category &amp; personal budgets</h3>
            <p className="text-xs text-muted">Track daily limits, category caps, and your own personal ceiling.</p>
          </div>
        </div>
        <Button size="sm" variant="soft" onClick={openEdit}>
          <Pencil className="h-3.5 w-3.5" /> Edit budgets
        </Button>
      </div>

      {bars.length === 0 ? (
        <p className="mt-4 rounded-xl border border-dashed border-line px-4 py-5 text-center text-xs text-muted">
          No daily, category, or personal budgets set yet. Tap <strong>Edit budgets</strong> to add alerts.
        </p>
      ) : (
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {bars.map((b) => (
            <div key={b.label} className="rounded-xl bg-surface-3/60 p-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold">{b.label}</span>
                <span className="tabular-nums text-muted">
                  {fmt(b.status.spentMinor)} / {fmt(b.status.budgetMinor)} ({b.status.usedPercent}%)
                </span>
              </div>
              <Progress
                className="mt-2 h-2"
                value={Math.min(b.status.usedPercent, 100)}
                tone={b.status.tone === "green" || b.status.tone === "yellow" ? "lime" : b.status.tone === "orange" ? "purple" : "coral"}
              />
              {b.status.alert && <p className="mt-1.5 text-[11px] text-amber-300">{b.status.alert}</p>}
            </div>
          ))}
        </div>
      )}

      <Modal open={editOpen} onClose={() => setEditOpen(false)} title="Edit budgets" maxWidth="max-w-md">
        <div className="space-y-4">
          <div>
            <Label htmlFor="b-personal">Your personal budget ({currency})</Label>
            <Input id="b-personal" value={personalInput} onChange={(e) => setPersonalInput(e.target.value)} placeholder="e.g. 5000" inputMode="decimal" />
          </div>
          {isManager && (
            <>
              <div>
                <Label htmlFor="b-daily">Group daily budget ({currency})</Label>
                <Input id="b-daily" value={dailyInput} onChange={(e) => setDailyInput(e.target.value)} placeholder="e.g. 3000" inputMode="decimal" />
              </div>
              <div className="space-y-2">
                <Label>Category budgets ({currency})</Label>
                <div className="grid grid-cols-2 gap-2">
                  {DEFAULT_CATEGORIES.slice(0, 6).map((c) => (
                    <div key={c.name}>
                      <span className="mb-1 block text-[11px] text-muted">{c.emoji} {c.name}</span>
                      <Input
                        value={catInputs[c.name] ?? ""}
                        onChange={(e) => setCatInputs((prev) => ({ ...prev, [c.name]: e.target.value }))}
                        placeholder="Optional"
                        inputMode="decimal"
                      />
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
          <div className="flex gap-2">
            <Button variant="ghost" className="flex-1" onClick={() => setEditOpen(false)}>Cancel</Button>
            <Button className="flex-1" onClick={save} loading={saving}>Save budgets</Button>
          </div>
        </div>
      </Modal>
    </Card>
  );
}

