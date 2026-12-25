// Contri Wrapped: deterministic story statistics from real trip data.
import { formatMoney } from "@/lib/calculations/money";
import { tripDays } from "@/lib/calculations/budget-engine";
import type { TripDetail } from "@/types/api";
import { sharedExpenses } from "@/lib/analytics";
import type { ExpenseRecord, TripMemberRecord } from "@/types";

export interface WrappedAward {
  icon: string;
  title: string;
  memberName: string;
  detail: string;
}

export interface WrappedStats {
  tripName: string;
  destination: string;
  emoji: string;
  cover: string;
  startDate: string | null;
  endDate: string | null;
  days: number;
  memberCount: number;
  expenseCount: number;
  totalMinor: number;
  currency: string;
  memberName: string;
  personalShareMinor: number;
  personalPerDayMinor: number;
  personalPaidMinor: number;
  personalNetMinor: number;
  categories: { name: string; emoji: string; color: string; amountMinor: number; percent: number }[];
  biggest: { title: string; emoji: string; amountMinor: number } | null;
  busiestDay: { date: string; count: number; amountMinor: number } | null;
  awards: WrappedAward[];
  facts: string[];
  budget: { budgetMinor: number; spentMinor: number; diffMinor: number; under: boolean } | null;
  settlement: {
    originalCount: number;
    simplifiedCount: number;
    savedCount: number;
    confirmedMinor: number;
    pendingMinor: number;
    outstandingMinor: number;
    settledMembers: number;
    totalMembers: number;
    fullySettled: boolean;
  };
}

function pickTop<T>(items: T[], score: (t: T) => number): T | null {
  let best: T | null = null;
  let bestScore = 0;
  for (const it of items) {
    const s = score(it);
    if (s > bestScore) {
      best = it;
      bestScore = s;
    }
  }
  return best;
}

export function buildWrapped(detail: TripDetail, memberId: string): WrappedStats {
  const trip = detail.trip;
  const currency = trip.baseCurrency;
  const fmt = (m: number) => formatMoney(m, currency);
  const expenses = sharedExpenses(detail);
  const totalMinor = expenses.reduce((s, e) => s + e.amountMinor, 0);
  const activeMembers = detail.members.filter((m) => m.status === "active");
  const member = detail.members.find((m) => m.id === memberId) ?? activeMembers[0];
  const myBalance = detail.balances.find((b) => b.memberId === member?.id);
  const days = tripDays(trip.startDate, trip.endDate);

  // Categories
  const catMap = new Map<string, { name: string; emoji: string; color: string; amountMinor: number }>();
  for (const e of expenses) {
    const def = { name: e.categoryName, emoji: e.categoryEmoji, color: "#8B5CF6" };
    const cur = catMap.get(e.categoryName) ?? { ...def, amountMinor: 0 };
    cur.amountMinor += e.amountMinor;
    catMap.set(e.categoryName, cur);
  }
  const categoryColors = ["#8B5CF6", "#FF8FD8", "#4B8BFF", "#C6FF3D", "#FF647C", "#FFB020", "#22D3EE", "#F97316"];
  const categories = [...catMap.values()]
    .sort((a, b) => b.amountMinor - a.amountMinor)
    .map((c, i) => ({ ...c, color: categoryColors[i % categoryColors.length], percent: totalMinor ? Math.round((c.amountMinor / totalMinor) * 1000) / 10 : 0 }));

  // Biggest expense
  const biggestExp = expenses.reduce<ExpenseRecord | null>((a, b) => (!a || b.amountMinor > a.amountMinor ? b : a), null);
  // Busiest day
  const dayMap = new Map<string, { date: string; count: number; amountMinor: number }>();
  for (const e of expenses) {
    const d = e.date.slice(0, 10);
    const cur = dayMap.get(d) ?? { date: d, count: 0, amountMinor: 0 };
    cur.count += 1;
    cur.amountMinor += e.amountMinor;
    dayMap.set(d, cur);
  }
  const daysArr = [...dayMap.values()];
  const busiest = daysArr.length ? daysArr.reduce((a, b) => (b.amountMinor > a.amountMinor ? b : a)) : null;

  // Awards (only when supported by data)
  const awards: WrappedAward[] = [];
  const nameOf = (m?: TripMemberRecord | null) => m?.displayName ?? "";
  const byActivities = pickTop(activeMembers, (m) => detail.activities.filter((a) => a.actorMemberId === m.id).length);
  if (byActivities) awards.push({ icon: "👑", title: "The Organizer", memberName: byActivities.displayName, detail: "Most trip management activity." });
  const byCreated = pickTop(activeMembers, (m) => expenses.filter((e) => e.createdByMemberId === m.id).length);
  if (byCreated) awards.push({ icon: "🧾", title: "The Accountant", memberName: byCreated.displayName, detail: "Most expenses recorded." });
  const byReceipts = pickTop(activeMembers, (m) => expenses.filter((e) => e.createdByMemberId === m.id && e.receiptName).length);
  if (byReceipts) awards.push({ icon: "📸", title: "Receipt Royalty", memberName: byReceipts.displayName, detail: "Most receipts uploaded." });
  const byFood = pickTop(activeMembers, (m) => expenses.filter((e) => e.createdByMemberId === m.id && (e.categoryName === "Food & Drinks" || e.categoryName === "Cafe")).length);
  if (byFood) awards.push({ icon: "🍕", title: "Food Explorer", memberName: byFood.displayName, detail: "Most food and cafe expenses recorded." });
  const byGames = pickTop(activeMembers, (m) => detail.games.filter((g) => g.winnerMemberId === m.id).length);
  if (byGames) awards.push({ icon: "🎮", title: "Game Master", memberName: byGames.displayName, detail: "Most Fun Zone victories." });
  const byPaid = pickTop(activeMembers, (m) => detail.balances.find((b) => b.memberId === m.id)?.paidMinor ?? 0);
  if (byPaid && totalMinor > 0) awards.push({ icon: "🤝", title: "Group MVP", memberName: byPaid.displayName, detail: "Paid the most towards group expenses." });

  // Facts supported by data
  const facts: string[] = [];
  if (expenses.length > 0) facts.push(`You recorded ${expenses.length} shared expense${expenses.length === 1 ? "" : "s"}.`);
  const foodStats = categories.find((c) => c.name === "Food & Drinks");
  const foodCafeCount = expenses.filter((e) => e.categoryName === "Food & Drinks" || e.categoryName === "Cafe").length;
  if (foodCafeCount > 0) facts.push(`Your squad had ${foodCafeCount} food and cafe stop${foodCafeCount === 1 ? "" : "s"}.`);
  if (foodStats) facts.push(`Your group spent ${fmt(foodStats.amountMinor)} on food & drinks.`);
  const rides = expenses.filter((e) => e.categoryName === "Transportation").length;
  if (rides > 0) facts.push(`You logged ${rides} cab or transport expense${rides === 1 ? "" : "s"}.`);
  if (busiest) {
    const weekday = new Date(`${busiest.date}T00:00:00`).toLocaleDateString("en-IN", { weekday: "long" });
    facts.push(`${weekday} was your most expensive day (${fmt(busiest.amountMinor)}).`);
  }
  if (categories[0]) facts.push(`Your most frequently used category was ${categories[0].emoji} ${categories[0].name}.`);
  if (detail.games.length > 0) facts.push(`Your squad played ${detail.games.length} mini-game${detail.games.length === 1 ? "" : "s"}.`);

  // Budget
  const budget =
    trip.budgetMinor > 0
      ? {
          budgetMinor: trip.budgetMinor,
          spentMinor: totalMinor,
          diffMinor: trip.budgetMinor - totalMinor,
          under: totalMinor <= trip.budgetMinor,
        }
      : null;

  const confirmedMinor = detail.settlements.filter((s) => s.status === "confirmed").reduce((s, x) => s + x.amountMinor, 0);
  const pendingMinor = detail.settlements.filter((s) => s.status === "pending").reduce((s, x) => s + x.amountMinor, 0);
  const settledMembers = detail.balances.filter((b) => b.netMinor === 0).length;

  return {
    tripName: trip.name,
    destination: trip.destination,
    emoji: trip.emoji,
    cover: trip.cover,
    startDate: trip.startDate,
    endDate: trip.endDate,
    days,
    memberCount: activeMembers.length,
    expenseCount: expenses.length,
    totalMinor,
    currency,
    memberName: member?.displayName ?? "",
    personalShareMinor: myBalance?.shareMinor ?? 0,
    personalPerDayMinor: Math.round((myBalance?.shareMinor ?? 0) / days),
    personalPaidMinor: myBalance?.paidMinor ?? 0,
    personalNetMinor: myBalance?.netMinor ?? 0,
    categories,
    biggest: biggestExp ? { title: biggestExp.title, emoji: biggestExp.categoryEmoji, amountMinor: biggestExp.amountMinor } : null,
    busiestDay: busiest,
    awards,
    facts,
    budget,
    settlement: {
      originalCount: detail.plan.beforeCount,
      simplifiedCount: detail.plan.afterCount,
      savedCount: detail.plan.savedCount,
      confirmedMinor,
      pendingMinor,
      outstandingMinor: detail.plan.totalTransferMinor,
      settledMembers,
      totalMembers: detail.members.length,
      fullySettled: detail.plan.transfers.length === 0 && detail.members.length > 0,
    },
  };
}
