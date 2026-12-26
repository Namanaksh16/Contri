"use client";

import { useMemo, useState } from "react";
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import { Lightbulb, MessageCircleQuestion, Send } from "lucide-react";
import { Badge, Button, Card, Input, Progress, Segmented, Select } from "@/components/ui/primitives";
import { BudgetsSection } from "./BudgetsSection";
import { apiPost, errorMessage } from "@/lib/client/api";
import { buildAnalytics, sharedExpenses } from "@/lib/analytics";
import { formatMoney } from "@/lib/calculations/money";
import type { TripDetail } from "@/types/api";
import type { ExpenseRecord } from "@/types";

type Period = "all" | "today" | "yesterday" | "7d";
type Scope = "shared" | "personal";

const CHART_TOOLTIP = {
  contentStyle: {
    background: "var(--surface-2)",
    border: "1px solid var(--line)",
    borderRadius: 14,
    fontSize: 12,
    color: "var(--fg)",
    boxShadow: "0 12px 32px -12px rgba(0,0,0,0.35)",
  },
  itemStyle: { color: "var(--fg)", fontWeight: 600 },
  labelStyle: { color: "var(--muted)", fontWeight: 600 },
};

function dayKey(offset: number): string {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function AnalyticsTab({ detail, onGoTab, onAdd }: { detail: TripDetail; onGoTab: (tab: string) => void; onAdd: () => void }) {
  const currency = detail.trip.baseCurrency;
  const fmt = (m: number) => formatMoney(m, currency);
  const [period, setPeriod] = useState<Period>("all");
  const [scope, setScope] = useState<Scope>("shared");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [memberMetric, setMemberMetric] = useState<"paid" | "share" | "net">("paid");
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [askQuestion, setAskQuestion] = useState("");
  const [askAnswer, setAskAnswer] = useState<string | null>(null);
  const [askBusy, setAskBusy] = useState(false);
  const [askError, setAskError] = useState<string | null>(null);

  async function askContri(question?: string) {
    const text = (question ?? askQuestion).trim();
    if (text.length < 2 || askBusy) return;
    if (question) setAskQuestion(question);
    setAskBusy(true);
    setAskError(null);
    try {
      const res = await apiPost<{ answer: string }>(`/api/trips/${detail.trip.id}/ask`, { question: text });
      setAskAnswer(res.data.answer);
    } catch (err) {
      const message = errorMessage(err);
      setAskError(message);
      setAskAnswer(null);
    } finally {
      setAskBusy(false);
    }
  }

  const ASK_EXAMPLES = ["How much did I spend on food?", "Who paid the most?", "How much budget remains?", "What was our biggest expense?"];

  const base = useMemo(() => buildAnalytics(detail), [detail]);

  const filtered = useMemo(() => {
    const today = dayKey(0);
    const yesterday = dayKey(-1);
    const week = dayKey(-6);
    return detail.expenses.filter((e) => {
      const day = e.date.slice(0, 10);
      if (scope === "shared" && e.isPrivate) return false;
      if (scope === "personal" && !e.isPrivate) return false;
      if (period === "today" && day !== today) return false;
      if (period === "yesterday" && day !== yesterday) return false;
      if (period === "7d" && day < week) return false;
      if (categoryFilter !== "all" && e.categoryName !== categoryFilter) return false;
      return true;
    });
  }, [detail.expenses, period, scope, categoryFilter]);

  const isFiltered = period !== "all" || scope !== "shared" || categoryFilter !== "all";
  const analytics = useMemo(
    () => (isFiltered ? buildAnalytics(detail, sharedExpenses({ ...detail, expenses: filtered })) : base),
    [isFiltered, detail, filtered, base],
  );

  const categoryList = useMemo(() => categoryFilter === "all" ? analytics.categoryStats : analytics.categoryStats.filter((c) => c.name === categoryFilter), [analytics.categoryStats, categoryFilter]);
  const categoriesInTrip = useMemo(() => [...new Set(detail.expenses.map((e) => e.categoryName))], [detail.expenses]);

  const heatDays = useMemo(() => {
    const dates = analytics.dailyStats.map((d) => d.date);
    if (dates.length === 0) return [];
    const start = detail.trip.startDate && detail.trip.startDate <= dates[0] ? detail.trip.startDate.slice(0, 10) : dates[0];
    const end = detail.trip.endDate && detail.trip.endDate >= dates[dates.length - 1] ? detail.trip.endDate.slice(0, 10) : dates[dates.length - 1];
    const out: { date: string; amountMinor: number; count: number }[] = [];
    const s = new Date(`${start}T00:00:00`);
    const e = new Date(`${end}T00:00:00`);
    const diff = Math.min(93, Math.round((e.getTime() - s.getTime()) / 86_400_000));
    if (diff < 0 || Number.isNaN(diff)) return analytics.dailyStats.map((d) => ({ ...d }));
    for (let i = 0; i <= diff; i++) {
      const d = new Date(s);
      d.setDate(d.getDate() + i);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      const found = analytics.dailyStats.find((x) => x.date === key);
      out.push({ date: key, amountMinor: found?.amountMinor ?? 0, count: found?.count ?? 0 });
    }
    return out;
  }, [analytics.dailyStats, detail.trip.startDate, detail.trip.endDate]);
  const heatMax = Math.max(1, ...heatDays.map((d) => d.amountMinor));

  const selectedCategoryExpenses: ExpenseRecord[] = selectedCategory ? filtered.filter((e) => e.categoryName === selectedCategory) : [];
  const selectedDayExpenses: ExpenseRecord[] = selectedDay ? filtered.filter((e) => e.date.slice(0, 10) === selectedDay) : [];

  const budgetTone = analytics.budget.tone;

  if (detail.expenses.length === 0) {
    return (
      <Card className="text-center">
        <span className="text-5xl" aria-hidden>📊</span>
        <h3 className="mt-3 font-display text-xl font-bold">Analytics need data</h3>
        <p className="mt-1 text-sm text-muted">Add a few expenses and this page will fill up with charts, heatmaps and honest insights.</p>
        <button onClick={onAdd} className="mt-4 rounded-2xl bg-brand-lime px-4 py-2 text-sm font-bold text-ink">Add an expense</button>
      </Card>
    );
  }

  return (
    <div className="space-y-5">
      {/* Filters */}
      <Card className="grid gap-2 p-4 sm:grid-cols-3">
        <Select value={period} onChange={(e) => setPeriod(e.target.value as Period)} aria-label="Time period">
          <option value="all">Entire trip</option>
          <option value="today">Today</option>
          <option value="yesterday">Yesterday</option>
          <option value="7d">Last 7 days</option>
        </Select>
        <Select
          value={categoryFilter}
          onChange={(e) => {
            setCategoryFilter(e.target.value);
            setSelectedCategory(null);
          }}
          aria-label="Category filter"
        >
          <option value="all">All categories</option>
          {categoriesInTrip.map((c) => <option key={c} value={c}>{c}</option>)}
        </Select>
        <Select value={scope} onChange={(e) => setScope(e.target.value as Scope)} aria-label="Expense scope">
          <option value="shared">Shared expenses</option>
          <option value="personal">Personal (private) expenses</option>
        </Select>
      </Card>

      {isFiltered && (
        <p className="text-xs text-muted">Showing {filtered.length} filtered expense{filtered.length === 1 ? "" : "s"}. Charts reflect the filter. Insights always use the full trip.</p>
      )}

      {/* Ask Contri: deterministic answers from this trip's saved records */}
      <Card>
        <div className="flex items-center gap-2">
          <MessageCircleQuestion className="h-4 w-4 text-brand-forest" aria-hidden />
          <h3 className="font-display text-lg font-bold">Ask Contri</h3>
        </div>
        <p className="mt-0.5 text-xs text-muted">Answers come from this trip&apos;s saved bills, payments and budget. Contri calculates every number; it never guesses.</p>
        <div className="mt-3 flex flex-col gap-2 sm:flex-row">
          <Input
            value={askQuestion}
            onChange={(e) => setAskQuestion(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void askContri();
              }
            }}
            placeholder="Ask something like: Why do I owe Rahul?"
            maxLength={300}
            aria-label="Ask a question about this trip"
            className="flex-1"
          />
          <Button type="button" onClick={() => askContri()} loading={askBusy} className="sm:w-auto">
            <Send className="h-3.5 w-3.5" aria-hidden /> Ask
          </Button>
        </div>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {ASK_EXAMPLES.map((ex) => (
            <button
              key={ex}
              type="button"
              onClick={() => askContri(ex)}
              className="rounded-lg border border-line bg-surface px-2.5 py-1 text-[12px] text-muted transition-colors hover:bg-surface-3 hover:text-fg"
            >
              {ex}
            </button>
          ))}
        </div>
        {askError && <p className="mt-3 text-[13px] text-brand-coral" role="alert">{askError}</p>}
        {askAnswer && (
          <p className="mt-3 rounded-xl border border-line bg-surface px-3.5 py-3 text-[13px] leading-relaxed" aria-live="polite">
            {askAnswer}
          </p>
        )}
      </Card>

      {/* Chart 1 & 2 */}
      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <h3 className="font-display text-lg font-bold">Category breakdown</h3>
          <p className="text-xs text-muted">Tap a slice to see the expenses inside it.</p>
          {categoryList.length === 0 ? (
            <EmptyChart />
          ) : (
            <>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={categoryList}
                      dataKey="amountMinor"
                      nameKey="name"
                      innerRadius="58%"
                      outerRadius="86%"
                      paddingAngle={2}
                      stroke="none"
                      onClick={(entry: { name?: string }) => setSelectedCategory(entry.name ?? null)}
                    >
                      {categoryList.map((c) => (
                        <Cell key={c.name} fill={c.color} opacity={selectedCategory && selectedCategory !== c.name ? 0.35 : 1} className="cursor-pointer" />
                      ))}
                    </Pie>
                    <Tooltip {...CHART_TOOLTIP} formatter={(v: number) => fmt(v)} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <ul className="mt-2 grid grid-cols-1 gap-1.5 text-xs sm:grid-cols-2">
                {categoryList.map((c) => (
                  <li key={c.name} className="flex items-center gap-2">
                    <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: c.color }} />
                    <span className="min-w-0 flex-1 truncate">{c.emoji} {c.name}</span>
                    <span className="font-semibold tabular-nums">{c.percent}%</span>
                    <span className="text-muted tabular-nums">{fmt(c.amountMinor)}</span>
                  </li>
                ))}
              </ul>
              {selectedCategory && (
                <div className="mt-4 rounded-2xl bg-surface-3/60 p-3">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-bold uppercase tracking-wider text-muted">{selectedCategory} expenses ({selectedCategoryExpenses.length})</p>
                    <button onClick={() => setSelectedCategory(null)} className="text-xs font-bold text-brand-lime">Clear</button>
                  </div>
                  <ul className="mt-2 max-h-40 space-y-1.5 overflow-y-auto text-sm">
                    {selectedCategoryExpenses.map((e) => (
                      <li key={e.id} className="flex justify-between gap-3">
                        <span className="truncate">{e.categoryEmoji} {e.title}</span>
                        <span className="tabular-nums">{fmt(e.amountMinor)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          )}
        </Card>

        <Card>
          <h3 className="font-display text-lg font-bold">Daily spending</h3>
          <p className="text-xs text-muted">
            Average per active day {fmt(analytics.averageDailyMinor)}
            {analytics.highestDay && ` · Highest ${fmt(analytics.highestDay.amountMinor)}`}
            {analytics.lowestDay && ` · Lowest ${fmt(analytics.lowestDay.amountMinor)}`}
          </p>
          {analytics.dailyStats.length === 0 ? (
            <EmptyChart />
          ) : (
            <div className="mt-3 h-64">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={analytics.dailyStats.map((d) => ({ ...d, label: d.date.slice(5) }))} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                  <defs>
                    <linearGradient id="dailyFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#164B36" stopOpacity={0.35} />
                      <stop offset="100%" stopColor="#164B36" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.15)" vertical={false} />
                  <XAxis dataKey="label" tick={{ fill: "#a3a3b2", fontSize: 11 }} axisLine={false} tickLine={false} />
                  <YAxis tickFormatter={(v: number) => `₹${Math.round(v / 100)}`} tick={{ fill: "#a3a3b2", fontSize: 11 }} axisLine={false} tickLine={false} width={56} />
                  <Tooltip {...CHART_TOOLTIP} formatter={(v: number) => [fmt(v), "Spent"]} labelFormatter={(l) => `Day ${l}`} />
                  <ReferenceLine y={analytics.averageDailyMinor} stroke="#B08A3E" strokeDasharray="5 5" />
                  <Area type="monotone" dataKey="amountMinor" stroke="#A78BFA" strokeWidth={2.5} fill="url(#dailyFill)" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>
      </div>

      {/* Chart 3 & 4 */}
      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-lg font-bold">Member contributions</h3>
              <p className="text-xs text-muted">Paid, actual share and net balance per member.</p>
            </div>
            <Segmented
              size="sm"
              value={memberMetric}
              onChange={setMemberMetric}
              options={[
                { value: "paid", label: "Paid" },
                { value: "share", label: "Share" },
                { value: "net", label: "Net" },
              ]}
            />
          </div>
          <div className="mt-3 h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={base.memberStats.map((m) => ({
                  name: m.name.split(" ")[0],
                  paidMinor: m.paidMinor,
                  shareMinor: m.shareMinor,
                  netMinor: m.netMinor,
                }))}
                margin={{ top: 8, right: 8, left: -12, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.15)" vertical={false} />
                <XAxis dataKey="name" tick={{ fill: "#a3a3b2", fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis tickFormatter={(v: number) => `₹${Math.round(v / 100)}`} tick={{ fill: "#a3a3b2", fontSize: 11 }} axisLine={false} tickLine={false} width={56} />
                <Tooltip {...CHART_TOOLTIP} formatter={(v: number) => fmt(v)} />
                <ReferenceLine y={0} stroke="rgba(148,163,184,0.4)" />
                <Bar dataKey={`${memberMetric}Minor`} radius={[8, 8, 0, 0]} maxBarSize={44}>
                  {base.memberStats.map((m) => (
                    <Cell key={m.memberId} fill={memberMetric === "net" ? (m.netMinor >= 0 ? "#168453" : "#C6523C") : m.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card>
          <h3 className="font-display text-lg font-bold">Budget vs actual</h3>
          <p className="text-xs text-muted">Green below 70% · yellow 70–89% · orange 90–99% · red 100%+</p>
          {analytics.budget.budgetMinor > 0 ? (
            <>
              <div className="mt-4 flex flex-wrap items-end justify-between gap-2">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-muted">Actual spending</p>
                  <p className="font-display text-3xl font-bold tabular-nums">{fmt(analytics.budget.spentMinor)}</p>
                </div>
                <div className="text-right">
                  <p className="text-xs font-bold uppercase tracking-wider text-muted">Planned</p>
                  <p className="font-display text-xl font-bold tabular-nums text-muted">{fmt(analytics.budget.budgetMinor)}</p>
                </div>
              </div>
              <Progress
                className="mt-4 h-3"
                value={Math.min(analytics.budget.usedPercent, 100)}
                tone={budgetTone === "green" || budgetTone === "yellow" ? "lime" : budgetTone === "orange" ? "purple" : "coral"}
              />
              <div className="mt-2 flex items-center justify-between text-xs">
                <span className="font-semibold">{analytics.budget.usedPercent}% used</span>
                <span className={analytics.budget.remainingMinor >= 0 ? "text-brand-lime" : "text-brand-coral"}>
                  {analytics.budget.remainingMinor >= 0 ? `${fmt(analytics.budget.remainingMinor)} remaining` : `${fmt(-analytics.budget.remainingMinor)} over budget`}
                </span>
              </div>
              {analytics.budget.alert && <p className="mt-3 rounded-xl bg-surface-3/70 px-3 py-2.5 text-sm">{analytics.budget.alert}</p>}
            </>
          ) : (
            <p className="mt-4 rounded-2xl border border-dashed border-line px-4 py-8 text-center text-sm text-muted">
              No budget set. Edit the trip to add one and track your spending against it.
            </p>
          )}

          <div className="mt-5 border-t border-line pt-4">
            <h4 className="mb-3 font-display text-base font-bold">Settlement progress</h4>
            <div className="grid grid-cols-2 gap-2 text-center text-xs sm:grid-cols-4">
              <div className="rounded-xl bg-brand-lime/10 px-2 py-2.5">
                <p className="font-bold uppercase tracking-wide text-muted">Confirmed</p>
                <p className="mt-1 font-display text-sm font-bold text-brand-lime tabular-nums">{fmt(base.settlement.confirmedMinor)}</p>
              </div>
              <div className="rounded-xl bg-brand-amber/10 px-2 py-2.5">
                <p className="font-bold uppercase tracking-wide text-muted">Pending</p>
                <p className="mt-1 font-display text-sm font-bold text-amber-300 tabular-nums">{fmt(base.settlement.pendingMinor)}</p>
              </div>
              <div className="rounded-xl bg-brand-coral/10 px-2 py-2.5">
                <p className="font-bold uppercase tracking-wide text-muted">Outstanding</p>
                <p className="mt-1 font-display text-sm font-bold text-brand-coral tabular-nums">{fmt(base.settlement.outstandingMinor)}</p>
              </div>
              <div className="rounded-xl bg-surface-3 px-2 py-2.5">
                <p className="font-bold uppercase tracking-wide text-muted">Members settled</p>
                <p className="mt-1 font-display text-sm font-bold tabular-nums">{base.settlement.settledMembers}/{base.settlement.totalMembers}</p>
              </div>
            </div>
            <p className="mt-2 text-[11px] text-muted">Outstanding is calculated from confirmed balances only, so pending payments are never counted twice.</p>
            <button onClick={() => onGoTab("settle")} className="mt-3 text-xs font-bold text-brand-lime hover:underline">Open Settle Up →</button>
          </div>
        </Card>
      </div>

      {/* Chart 5 heatmap */}
      <BudgetsSection detail={detail} />

      <Card>
        <h3 className="font-display text-lg font-bold">Spending heatmap</h3>
        <p className="text-xs text-muted">Stronger colour means more spending. Tap a day to see its expenses.</p>
        {heatDays.length === 0 ? (
          <EmptyChart />
        ) : (
          <>
            <div className="mt-4 flex flex-wrap gap-2">
              {heatDays.map((d) => {
                const intensity = d.amountMinor === 0 ? 0 : 0.18 + (d.amountMinor / heatMax) * 0.82;
                return (
                  <button
                    key={d.date}
                    onClick={() => setSelectedDay(selectedDay === d.date ? null : d.date)}
                    title={`${d.date} · ${fmt(d.amountMinor)}`}
                    aria-label={`${d.date}, spent ${fmt(d.amountMinor)}`}
                    className={`flex h-16 w-16 flex-col items-center justify-center rounded-2xl border text-[10px] font-semibold transition hover:scale-105 sm:h-18 sm:w-18 ${selectedDay === d.date ? "border-brand-lime" : "border-line"}`}
                    style={{ background: d.amountMinor === 0 ? "var(--surface-3)" : `rgba(198, 255, 61, ${intensity})`, color: intensity > 0.55 ? "#101014" : "var(--fg)" }}
                  >
                    <span>{d.date.slice(8)}</span>
                    <span className="text-[9px] opacity-80">{new Date(`${d.date}T00:00:00`).toLocaleDateString("en-IN", { month: "short" })}</span>
                    {d.amountMinor > 0 && <span className="font-display text-[11px] font-bold">₹{Math.round(d.amountMinor / 100).toLocaleString("en-IN")}</span>}
                  </button>
                );
              })}
            </div>
            {selectedDay && (
              <div className="mt-4 rounded-2xl bg-surface-3/60 p-3">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-bold uppercase tracking-wider text-muted">
                    {new Date(`${selectedDay}T00:00:00`).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" })} · {fmt(selectedDayExpenses.reduce((s, e) => s + e.amountMinor, 0))}
                  </p>
                  <button onClick={() => setSelectedDay(null)} className="text-xs font-bold text-brand-lime">Clear</button>
                </div>
                {selectedDayExpenses.length === 0 ? (
                  <p className="mt-2 text-sm text-muted">No expenses on this day.</p>
                ) : (
                  <ul className="mt-2 space-y-1.5 text-sm">
                    {selectedDayExpenses.map((e) => (
                      <li key={e.id} className="flex justify-between gap-3">
                        <span className="truncate">{e.categoryEmoji} {e.title}</span>
                        <span className="tabular-nums">{fmt(e.amountMinor)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </>
        )}
      </Card>

      {/* Insights */}
      <Card className="bg-gradient-to-br from-brand-purple/15 to-transparent">
        <h3 className="flex items-center gap-2 font-display text-lg font-bold"><Lightbulb className="h-5 w-5 text-brand-lime" /> Smart insights</h3>
        <p className="text-xs text-muted">Generated from your real trip data with simple, repeatable math.</p>
        {base.insights.length === 0 ? (
          <p className="mt-3 text-sm text-muted">Add more expenses to unlock insights.</p>
        ) : (
          <ul className="mt-4 space-y-2.5">
            {base.insights.map((ins) => (
              <li key={ins} className="flex items-start gap-2.5 text-sm">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-brand-lime" />
                <span>{ins}</span>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-4 flex flex-wrap gap-2">
          <Badge tone="purple">Deterministic</Badge>
          <Badge tone="neutral">Estimates are labelled</Badge>
        </div>
      </Card>
    </div>
  );
}

function EmptyChart() {
  return <p className="mt-4 rounded-2xl border border-dashed border-line px-4 py-10 text-center text-sm text-muted">No data for this filter yet.</p>;
}
