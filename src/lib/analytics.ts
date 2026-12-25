// Pure analytics built from authoritative trip data. Used on server and client.
import { formatMoney } from "@/lib/calculations/money";
import { budgetStatus, type BudgetStatus } from "@/lib/calculations/budget-engine";
import { categoryByName } from "@/lib/constants/categories";
import type { TripDetail } from "@/types/api";
import type { ExpenseRecord } from "@/types";

export interface CategoryStat {
  name: string;
  emoji: string;
  color: string;
  amountMinor: number;
  count: number;
  percent: number;
}

export interface DailyStat {
  date: string;
  amountMinor: number;
  count: number;
}

export interface MemberStat {
  memberId: string;
  name: string;
  color: string;
  emoji: string;
  paidMinor: number;
  shareMinor: number;
  netMinor: number;
}

export interface SettlementAnalytics {
  confirmedMinor: number;
  pendingMinor: number;
  outstandingMinor: number;
  settledMembers: number;
  totalMembers: number;
  percentSettled: number;
  originalCount: number;
  simplifiedCount: number;
  savedCount: number;
}

export interface AnalyticsData {
  currency: string;
  categoryStats: CategoryStat[];
  dailyStats: DailyStat[];
  memberStats: MemberStat[];
  budget: BudgetStatus;
  settlement: SettlementAnalytics;
  insights: string[];
  totalMinor: number;
  averageDailyMinor: number;
  highestDay: DailyStat | null;
  lowestDay: DailyStat | null;
}

export function sharedExpenses(detail: TripDetail): ExpenseRecord[] {
  return detail.expenses.filter((e) => !e.isPrivate && !e.isHidden && !e.deletedAt);
}

export function buildAnalytics(detail: TripDetail, expensesOverride?: ExpenseRecord[]): AnalyticsData {
  const currency = detail.trip.baseCurrency;
  const fmt = (m: number) => formatMoney(m, currency);
  const expenses = expensesOverride ?? sharedExpenses(detail);
  const totalMinor = expenses.reduce((s, e) => s + e.amountMinor, 0);

  // Category breakdown
  const catMap = new Map<string, CategoryStat>();
  for (const e of expenses) {
    const def = categoryByName(e.categoryName);
    const cur = catMap.get(e.categoryName) ?? { name: e.categoryName, emoji: e.categoryEmoji || def.emoji, color: def.color, amountMinor: 0, count: 0, percent: 0 };
    cur.amountMinor += e.amountMinor;
    cur.count += 1;
    catMap.set(e.categoryName, cur);
  }
  const categoryStats = [...catMap.values()]
    .map((c) => ({ ...c, percent: totalMinor > 0 ? Math.round((c.amountMinor / totalMinor) * 1000) / 10 : 0 }))
    .sort((a, b) => b.amountMinor - a.amountMinor || a.name.localeCompare(b.name));

  // Daily spending
  const dayMap = new Map<string, DailyStat>();
  for (const e of expenses) {
    const date = e.date.slice(0, 10);
    const cur = dayMap.get(date) ?? { date, amountMinor: 0, count: 0 };
    cur.amountMinor += e.amountMinor;
    cur.count += 1;
    dayMap.set(date, cur);
  }
  const dailyStats = [...dayMap.values()].sort((a, b) => a.date.localeCompare(b.date));
  const highestDay = dailyStats.length ? dailyStats.reduce((a, b) => (b.amountMinor > a.amountMinor ? b : a)) : null;
  const lowestDay = dailyStats.length ? dailyStats.reduce((a, b) => (b.amountMinor < a.amountMinor ? b : a)) : null;
  const averageDailyMinor = dailyStats.length ? Math.round(totalMinor / dailyStats.length) : 0;

  // Member contributions
  const memberStats: MemberStat[] = detail.members.map((m) => {
    const b = detail.balances.find((x) => x.memberId === m.id);
    return {
      memberId: m.id,
      name: m.displayName,
      color: m.avatarColor,
      emoji: m.emoji,
      paidMinor: b?.paidMinor ?? 0,
      shareMinor: b?.shareMinor ?? 0,
      netMinor: b?.netMinor ?? 0,
    };
  });

  // Budget
  const budget = budgetStatus(totalMinor, detail.trip.budgetMinor);

  // Settlements
  const confirmed = detail.settlements.filter((s) => s.status === "confirmed");
  const pending = detail.settlements.filter((s) => s.status === "pending");
  const confirmedMinor = confirmed.reduce((s, x) => s + x.amountMinor, 0);
  const pendingMinor = pending.reduce((s, x) => s + x.amountMinor, 0);
  const settledMembers = detail.balances.filter((b) => b.netMinor === 0).length;
  const settlement: SettlementAnalytics = {
    confirmedMinor,
    pendingMinor,
    outstandingMinor: detail.plan.totalTransferMinor,
    settledMembers,
    totalMembers: detail.members.length,
    percentSettled: detail.members.length ? Math.round((settledMembers / detail.members.length) * 100) : 100,
    originalCount: detail.plan.beforeCount,
    simplifiedCount: detail.plan.afterCount,
    savedCount: detail.plan.savedCount,
  };

  const insights = buildInsights({ detail, categoryStats, dailyStats, averageDailyMinor, budget, settlement, totalMinor, fmt });

  return { currency, categoryStats, dailyStats, memberStats, budget, settlement, insights, totalMinor, averageDailyMinor, highestDay, lowestDay };
}

function buildInsights(args: {
  detail: TripDetail;
  categoryStats: CategoryStat[];
  dailyStats: DailyStat[];
  averageDailyMinor: number;
  budget: BudgetStatus;
  settlement: SettlementAnalytics;
  totalMinor: number;
  fmt: (m: number) => string;
}): string[] {
  const { detail, categoryStats, dailyStats, averageDailyMinor, budget, settlement, totalMinor, fmt } = args;
  const out: string[] = [];
  if (totalMinor === 0) return out;

  if (detail.trip.budgetMinor > 0) {
    if (budget.remainingMinor >= 0) {
      out.push(`You have ${fmt(budget.remainingMinor)} remaining in your trip budget (${budget.usedPercent}% used).`);
    } else {
      out.push(`You are ${fmt(-budget.remainingMinor)} over your trip budget.`);
    }
  }
  const top = categoryStats[0];
  if (top) {
    out.push(`${top.emoji} ${top.name} made up ${top.percent}% of all spending (${fmt(top.amountMinor)}).`);
  }
  if (averageDailyMinor > 0) {
    out.push(`Your average daily expense is ${fmt(averageDailyMinor)}.`);
  }
  const second = categoryStats[1];
  if (second) {
    out.push(`${second.name} was your second-largest expense.`);
  }
  if (settlement.savedCount > 0) {
    out.push(`Splitting expenses saved your group from making ${settlement.savedCount} additional transactions.`);
  }
  if (dailyStats.length >= 2) {
    const today = dailyStats[dailyStats.length - 1];
    const prev = dailyStats[dailyStats.length - 2];
    if (prev.amountMinor > 0) {
      const change = Math.round(((today.amountMinor - prev.amountMinor) / prev.amountMinor) * 100);
      if (Math.abs(change) >= 10) {
        out.push(`You spent ${Math.abs(change)}% ${change > 0 ? "more" : "less"} on ${today.date} than on ${prev.date}.`);
      }
    }
  }
  if (detail.trip.budgetMinor > 0 && budget.remainingMinor > 0 && averageDailyMinor > 0) {
    const daysLeft = Math.ceil(budget.remainingMinor / averageDailyMinor);
    const projected = averageDailyMinor * dailyStats.length + budget.remainingMinor;
    if (projected > budget.budgetMinor && daysLeft <= 30) {
      out.push(`Estimate: at your current spending rate, you may reach your budget in about ${daysLeft} more spending day${daysLeft === 1 ? "" : "s"}.`);
    }
  }
  return out;
}
