export type BudgetTone = "green" | "yellow" | "orange" | "red";

export interface BudgetStatus {
  budgetMinor: number;
  spentMinor: number;
  remainingMinor: number;
  usedPercent: number;
  tone: BudgetTone;
  alert: string | null;
}

export const BUDGET_ALERTS = [
  { at: 50, text: "Half your budget is gone. How's the trip going? 👀" },
  { at: 75, text: "Your wallet is getting a little nervous." },
  { at: 90, text: "Budget entering its final boss battle." },
  { at: 100, text: "Budget reached! Time to review your spending." },
] as const;

export function budgetTone(usedPercent: number): BudgetTone {
  if (usedPercent >= 100) return "red";
  if (usedPercent >= 90) return "orange";
  if (usedPercent >= 70) return "yellow";
  return "green";
}

export function budgetStatus(spentMinor: number, budgetMinor: number): BudgetStatus {
  if (budgetMinor <= 0) {
    return { budgetMinor: 0, spentMinor, remainingMinor: 0, usedPercent: 0, tone: "green", alert: null };
  }
  const usedPercent = Math.round((spentMinor / budgetMinor) * 100);
  const remainingMinor = budgetMinor - spentMinor;
  const alert = getBudgetAlert(usedPercent);
  return { budgetMinor, spentMinor, remainingMinor, usedPercent, tone: budgetTone(usedPercent), alert };
}

export function getBudgetAlert(usedPercent: number): string | null {
  let alert: string | null = null;
  for (const a of BUDGET_ALERTS) {
    if (usedPercent >= a.at) alert = a.text;
  }
  return alert;
}

/** Days in the trip range (inclusive). Falls back to 1. */
export function tripDays(startDate: string | null, endDate: string | null): number {
  if (!startDate) return 1;
  const start = new Date(startDate).getTime();
  const end = endDate ? new Date(endDate).getTime() : start;
  if (Number.isNaN(start) || Number.isNaN(end)) return 1;
  return Math.max(1, Math.round((end - start) / 86_400_000) + 1);
}

export interface BudgetCalculatorInput {
  members: number;
  days: number;
  fixedCostsMinor: number; // group-fixed (hotel, cab)
  perPersonCostsMinor: number; // per person per trip
  perDayCostsMinor: number; // per group per day
  perPersonPerDayCostsMinor: number;
  emergencyMinor: number;
}

export interface BudgetCalculatorResult {
  totalMinor: number;
  perPersonMinor: number;
  perPersonPerDayMinor: number;
}

/** Deterministic budget estimator. All inputs and outputs are minor units, except counts. */
export function estimateBudget(i: BudgetCalculatorInput): BudgetCalculatorResult {
  const members = Math.max(1, Math.floor(i.members));
  const days = Math.max(1, Math.floor(i.days));
  const total =
    i.fixedCostsMinor +
    i.perPersonCostsMinor * members +
    i.perDayCostsMinor * days +
    i.perPersonPerDayCostsMinor * members * days +
    i.emergencyMinor;
  return {
    totalMinor: total,
    perPersonMinor: Math.round(total / members),
    perPersonPerDayMinor: Math.round(total / members / days),
  };
}
