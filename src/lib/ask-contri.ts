// Ask Contri: deterministic answers from authorised trip records.
// No generated text invents a number. Every figure comes from the calculation engine.
import { formatMoney, parseAmountToMinor } from "@/lib/calculations/money";
import { tripDays } from "@/lib/calculations/budget-engine";
import { buildAnalytics, sharedExpenses } from "@/lib/analytics";
import type { TripDetail } from "@/types/api";

export interface AskContriAnswer {
  kind: string;
  answer: string;
}

const CATEGORY_HINTS: [RegExp, string][] = [
  [/\b(food|dinner|lunch|breakfast|snacks?|meal|restaurant)\b/i, "Food & Drinks"],
  [/\b(stay|hotel|resort|accommodation|room|hostel)\b/i, "Accommodation"],
  [/\b(cafe|coffee|tea)\b/i, "Cafe"],
  [/\b(fuel|petrol|diesel|gas)\b/i, "Fuel"],
  [/\b(cab|taxi|train|flight|travel|transport|bus|auto)\b/i, "Transportation"],
  [/\b(shop|shopping|souvenir|clothes)\b/i, "Shopping"],
  [/\b(entertainment|party|movie|game|water sports)\b/i, "Entertainment"],
];

function remainingAllowanceDays(detail: TripDetail): number {
  const trip = detail.trip;
  const totalTripDays = tripDays(trip.startDate, trip.endDate);
  if (!trip.endDate) return totalTripDays;
  const end = new Date(`${trip.endDate.slice(0, 10)}T23:59:59`).getTime();
  if (Number.isNaN(end)) return totalTripDays;
  const now = Date.now();
  if (now > end) return totalTripDays;
  const start = trip.startDate ? new Date(`${trip.startDate.slice(0, 10)}T00:00:00`).getTime() : now;
  const from = Math.max(start, now);
  return Math.max(1, Math.ceil((end - from) / 86_400_000));
}

export function answerTripQuestion(question: string, detail: TripDetail): AskContriAnswer {
  const q = question.trim().toLowerCase();
  const currency = detail.trip.baseCurrency;
  const fmt = (m: number) => formatMoney(m, currency);
  const analytics = buildAnalytics(detail);
  const expenses = sharedExpenses(detail);
  const nameOf = (id: string) => detail.members.find((m) => m.id === id)?.displayName ?? "Unknown";
  const me = detail.members.find((m) => m.id === detail.currentMemberId);
  const myName = me?.displayName ?? "You";

  if (!q) return { kind: "help", answer: "Ask me something like: How much did I spend on food? Who paid the most? How much budget remains?" };

  if (expenses.length === 0) {
    return { kind: "empty", answer: "This trip has no shared expenses yet. Add a bill first, then I can answer with real numbers." };
  }

  // Can we afford X?
  const affordMatch = /\b(afford|can we (?:spend|do|have))\b/i.test(q);
  if (affordMatch) {
    const amountMatch = /(?:₹|rs\.?|inr)?\s*(\d[\d,]*(?:\.\d{1,2})?)/i.exec(q);
    let amountMinor: number | null = null;
    if (amountMatch) {
      try {
        amountMinor = parseAmountToMinor(amountMatch[1].replace(/,/g, ""));
      } catch {
        amountMinor = null;
      }
    }
    if (amountMinor === null || amountMinor <= 0) {
      return { kind: "afford", answer: "Tell me the amount, like: Can we afford another ₹3000 dinner?" };
    }
    if (detail.trip.budgetMinor <= 0) {
      return {
        kind: "afford",
        answer: `No trip budget is set. Total shared spending is ${fmt(analytics.totalMinor)}. Add a trip budget to get an affordability estimate.`,
      };
    }
    const after = detail.budget.remainingMinor - amountMinor;
    if (after >= 0) {
      return {
        kind: "afford",
        answer: `Yes, on the current budget. ${fmt(amountMinor)} would leave ${fmt(after)} of the ${fmt(detail.trip.budgetMinor)} budget. This is an estimate, not a guarantee.`,
      };
    }
    return {
      kind: "afford",
      answer: `Not within the current budget. ${fmt(amountMinor)} would put the trip ${fmt(-after)} over the ${fmt(detail.trip.budgetMinor)} budget. This is an estimate, not a guarantee.`,
    };
  }

  // Budget remaining
  if (/\b(budget|remaining|left over|how much (?:can|do) we have)\b/i.test(q)) {
    if (detail.trip.budgetMinor <= 0) {
      return { kind: "budget", answer: `No trip budget is set yet. Total shared spending is ${fmt(analytics.totalMinor)}.` };
    }
    const days = remainingAllowanceDays(detail);
    if (detail.budget.remainingMinor >= 0) {
      const daily = Math.floor(detail.budget.remainingMinor / days);
      return {
        kind: "budget",
        answer: `You have ${fmt(detail.budget.remainingMinor)} remaining for ${days} day${days === 1 ? "" : "s"}. Recommended daily spending: ${fmt(daily)}. ${detail.budget.usedPercent}% of the budget is used. This is an estimate.`,
      };
    }
    return {
      kind: "budget",
      answer: `The trip is ${fmt(-detail.budget.remainingMinor)} over the ${fmt(detail.trip.budgetMinor)} budget (${detail.budget.usedPercent}% used).`,
    };
  }

  // Who paid the most
  if (/\b(who paid|paid the most|biggest payer|top payer)\b/i.test(q)) {
    const top = [...analytics.memberStats].sort((a, b) => b.paidMinor - a.paidMinor || a.name.localeCompare(b.name))[0];
    if (!top || top.paidMinor <= 0) return { kind: "payer", answer: "Nobody has paid for a shared expense yet." };
    return { kind: "payer", answer: `${top.name} paid the most: ${fmt(top.paidMinor)} across shared bills.` };
  }

  // Why do I owe <name>?
  if (/\bwhy\b.*\b(owe|pay|debt)\b/i.test(q) || /\bwhy do i owe\b/i.test(q)) {
    const target = detail.members.find(
      (m) => m.id !== detail.currentMemberId && q.includes(m.displayName.toLowerCase().split(/\s+/)[0] ?? "__none__"),
    );
    const fromMe = detail.plan.transfers.filter((t) => t.fromMemberId === detail.currentMemberId);
    const toTarget = target ? fromMe.find((t) => t.toMemberId === target.id) : undefined;
    const ex = detail.myExplanation;
    const base = `Your shared bills: you paid ${fmt(ex.paidMinor)} and your share is ${fmt(ex.shareMinor)}. Confirmed payments sent: ${fmt(ex.sentMinor)}; received: ${fmt(ex.receivedMinor)}. Your confirmed balance is ${ex.netMinor >= 0 ? "+" : "−"}${fmt(Math.abs(ex.netMinor))}.`;
    if (toTarget) {
      const theirs = detail.balances.find((b) => b.memberId === toTarget.toMemberId);
      const theyPaid = theirs?.paidMinor ?? 0;
      return {
        kind: "why-owe",
        answer: `${base} ${target!.displayName} paid ${fmt(theyPaid)} for shared bills, so the payment plan asks you to send ${fmt(toTarget.amountMinor)} to ${target!.displayName}.`,
      };
    }
    if (target) {
      if (ex.netMinor >= 0) {
        return { kind: "why-owe", answer: `${base} You do not owe ${target.displayName} in the current plan.` };
      }
      const other = fromMe.reduce((s, t) => s + t.amountMinor, 0);
      return {
        kind: "why-owe",
        answer: `${base} You still owe ${fmt(-ex.netMinor)} in total${other > 0 ? `, sent to ${fromMe.map((t) => nameOf(t.toMemberId)).join(" and ")}` : ""}. ${target.displayName} is not one of your receivers in the current plan.`,
      };
    }
    return { kind: "why-owe", answer: base };
  }

  // Biggest expense
  if (/\b(biggest|largest|most expensive)\b/i.test(q) && !/\bday\b/i.test(q)) {
    const top = [...expenses].sort((a, b) => b.amountMinor - a.amountMinor || a.title.localeCompare(b.title))[0];
    return {
      kind: "biggest-expense",
      answer: `The biggest expense was ${top.categoryEmoji} ${top.title} at ${fmt(top.amountMinor)}, paid by ${top.payers.map((p) => nameOf(p.memberId)).join(" and ")}.`,
    };
  }

  // Most expensive day
  if (/\b(day|date)\b/i.test(q) && /\b(expensive|highest|most|spent)\b/i.test(q)) {
    const day = analytics.highestDay;
    if (!day) return { kind: "day", answer: "No dated expenses yet." };
    return { kind: "day", answer: `${day.date} was the most expensive day: ${fmt(day.amountMinor)} across ${day.count} bill${day.count === 1 ? "" : "s"}.` };
  }

  // My spending
  if (/\b(i|my|me)\b/i.test(q) && /\b(spend|spent|spending|share)\b/i.test(q) && !/\b(everyone|we|group|trip|total|food|hotel|travel|cab|fuel|cafe|shop|party|stay|petrol|dinner|lunch|breakfast)\b/i.test(q)) {
    const personal = detail.personalSpendMinor;
    return {
      kind: "my-spending",
      answer: `${myName} paid ${fmt(detail.myPaidMinor)} and my share of shared bills is ${fmt(detail.myShareMinor)}${personal > 0 ? `, plus ${fmt(personal)} in private expenses` : ""}.`,
    };
  }

  // Category spending
  let categoryName: string | null = null;
  const known = analytics.categoryStats.find((c) => q.includes(c.name.toLowerCase()));
  if (known) categoryName = known.name;
  if (!categoryName) {
    for (const [re, name] of CATEGORY_HINTS) {
      if (re.test(q)) {
        categoryName = name;
        break;
      }
    }
  }
  if (categoryName) {
    const stat = analytics.categoryStats.find((c) => c.name.toLowerCase() === categoryName!.toLowerCase());
    if (!stat) return { kind: "category", answer: `No spending in ${categoryName} yet.` };
    return {
      kind: "category",
      answer: `${stat.emoji} ${stat.name}: ${fmt(stat.amountMinor)} across ${stat.count} bill${stat.count === 1 ? "" : "s"} (${stat.percent}% of shared spending).`,
    };
  }

  // Total spending
  if (/\b(total|altogether|in all|how much.*(we|trip|group))\b/i.test(q)) {
    return {
      kind: "total",
      answer: `The group spent ${fmt(analytics.totalMinor)} across ${expenses.length} shared bill${expenses.length === 1 ? "" : "s"}.`,
    };
  }
  if (/\b(my share|how much do i owe|what do i owe)\b/i.test(q)) {
    const net = detail.myNetMinor;
    return {
      kind: "my-share",
      answer:
        net > 0
          ? `You should receive ${fmt(net)}. Your share of shared bills is ${fmt(detail.myShareMinor)}.`
          : net < 0
            ? `You owe ${fmt(-net)}. Your share of shared bills is ${fmt(detail.myShareMinor)}.`
            : `You are settled up. Your share of shared bills is ${fmt(detail.myShareMinor)}.`,
    };
  }

  return {
    kind: "help",
    answer:
      "I can answer with this trip's real numbers. Try: How much did I spend on food? Who paid the most? Why do I owe Rahul? How much budget remains? What was our biggest expense? Can we afford another ₹3000 dinner?",
  };
}
