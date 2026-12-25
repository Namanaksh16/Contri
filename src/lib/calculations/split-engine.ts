// Deterministic split engine. Never uses floating point for stored amounts.
import { FinancialError, assertMinor } from "./money";
import type { Allocation, ExpenseItemInput } from "@/types";

export interface WeightedMember {
  memberId: string;
  weight: number;
}

/**
 * Allocate `totalMinor` proportionally to integer weights using the largest remainder method.
 * Ties are broken by input order, so the result is deterministic.
 * The allocations always sum exactly to `totalMinor`.
 */
export function allocateByWeights(totalMinor: number, weights: WeightedMember[]): Allocation[] {
  assertMinor(totalMinor);
  if (totalMinor < 0) throw new FinancialError("INVALID_AMOUNT", "Amount cannot be negative.");
  if (weights.length === 0) throw new FinancialError("EMPTY_PARTICIPANTS", "Select at least one member.");
  const ids = new Set<string>();
  let weightSum = 0;
  for (const w of weights) {
    if (ids.has(w.memberId)) throw new FinancialError("DUPLICATE_MEMBER", "A member is listed more than once.");
    ids.add(w.memberId);
    if (!Number.isInteger(w.weight) || w.weight < 0) {
      throw new FinancialError("INVALID_WEIGHTS", "Weights must be non-negative integers.");
    }
    weightSum += w.weight;
  }
  if (weightSum <= 0) throw new FinancialError("INVALID_WEIGHTS", "The split weights must add up to more than zero.");

  const floors: number[] = [];
  const remainders: number[] = [];
  let allocated = 0;
  for (const w of weights) {
    const product = totalMinor * w.weight;
    const base = Math.floor(product / weightSum);
    floors.push(base);
    remainders.push(product % weightSum);
    allocated += base;
  }
  let leftover = totalMinor - allocated;
  const order = weights
    .map((_, i) => i)
    .filter((i) => weights[i].weight > 0)
    .sort((a, b) => remainders[b] - remainders[a] || a - b);
  for (let k = 0; leftover > 0; k++, leftover--) {
    floors[order[k % order.length]] += 1;
  }
  return weights.map((w, i) => ({ memberId: w.memberId, amountMinor: floors[i] }));
}

export function splitEqual(totalMinor: number, memberIds: string[]): Allocation[] {
  assertMinor(totalMinor);
  if (totalMinor <= 0) throw new FinancialError("INVALID_AMOUNT", "A shared expense must be more than zero.");
  return allocateByWeights(totalMinor, memberIds.map((memberId) => ({ memberId, weight: 1 })));
}

export function splitExact(totalMinor: number, entries: Allocation[]): Allocation[] {
  assertMinor(totalMinor);
  if (totalMinor <= 0) throw new FinancialError("INVALID_AMOUNT", "Amount must be more than zero.");
  if (entries.length === 0) throw new FinancialError("EMPTY_PARTICIPANTS", "Select at least one member.");
  let sum = 0;
  const seen = new Set<string>();
  for (const e of entries) {
    assertMinor(e.amountMinor, "split amount");
    if (seen.has(e.memberId)) throw new FinancialError("DUPLICATE_MEMBER", "A member is listed more than once.");
    seen.add(e.memberId);
    if (e.amountMinor < 0) throw new FinancialError("INVALID_SPLIT", "Split amounts cannot be negative.");
    sum += e.amountMinor;
  }
  if (sum !== totalMinor) {
    throw new FinancialError("INVALID_SPLIT", "The split amounts must equal the total expense.");
  }
  return entries.map((e) => ({ ...e }));
}

/** Percentages are given as numbers like 33.33 and converted to basis points (integers). */
export function splitPercentage(totalMinor: number, entries: { memberId: string; percent: number }[]): Allocation[] {
  if (entries.length === 0) throw new FinancialError("EMPTY_PARTICIPANTS", "Select at least one member.");
  const weights = entries.map((e) => {
    if (!Number.isFinite(e.percent) || e.percent < 0) {
      throw new FinancialError("INVALID_SPLIT", "Percentages cannot be negative.");
    }
    const bp = Math.round(e.percent * 100);
    if (Math.abs(e.percent * 100 - bp) > 1e-6) {
      throw new FinancialError("INVALID_SPLIT", "Use at most two decimal places for percentages.");
    }
    return { memberId: e.memberId, weight: bp };
  });
  const totalBp = weights.reduce((s, w) => s + w.weight, 0);
  if (totalBp !== 10000) {
    throw new FinancialError("INVALID_SPLIT", "Percentages must total exactly 100%.");
  }
  return allocateByWeights(totalMinor, weights);
}

export function splitShares(totalMinor: number, entries: { memberId: string; shares: number }[]): Allocation[] {
  if (entries.length === 0) throw new FinancialError("EMPTY_PARTICIPANTS", "Select at least one member.");
  return allocateByWeights(
    totalMinor,
    entries.map((e) => {
      if (!Number.isInteger(e.shares) || e.shares < 0) {
        throw new FinancialError("INVALID_SPLIT", "Shares must be whole numbers.");
      }
      return { memberId: e.memberId, weight: e.shares };
    }),
  );
}

export interface ItemWiseInput {
  items: ExpenseItemInput[];
  taxMinor?: number;
  tipMinor?: number;
  discountMinor?: number;
  adjustmentMethod?: "equal" | "proportional";
  amountMinor?: number;
}

/**
 * Item-wise split: each item is divided equally among its assigned members.
 * Taxes, tips and service charges are added; discounts are subtracted.
 * Adjustments are distributed proportionally (default) or equally.
 */
export function splitItemWise(input: ItemWiseInput): Allocation[] {
  const { items, taxMinor = 0, tipMinor = 0, discountMinor = 0, adjustmentMethod = "proportional" } = input;
  if (!items || items.length === 0) throw new FinancialError("EMPTY_ITEMS", "Add at least one item.");
  for (const v of [taxMinor, tipMinor, discountMinor]) {
    assertMinor(v);
    if (v < 0) throw new FinancialError("INVALID_AMOUNT", "Tax, tip and discount cannot be negative.");
  }
  const order: string[] = [];
  const subtotal = new Map<string, number>();
  let itemsTotal = 0;

  for (const item of items) {
    if (!item.name?.trim()) throw new FinancialError("INVALID_ITEM", "Every item needs a name.");
    if (!Number.isSafeInteger(item.amountMinor) || item.amountMinor <= 0) {
      throw new FinancialError("INVALID_AMOUNT", "Every item needs an amount more than zero.");
    }
    if (!item.memberIds || item.memberIds.length === 0) {
      throw new FinancialError("INVALID_ITEM", `Assign "${item.name}" to at least one member.`);
    }
    const allocations = splitEqual(item.amountMinor, item.memberIds);
    itemsTotal += item.amountMinor;
    for (const a of allocations) {
      if (!subtotal.has(a.memberId)) {
        subtotal.set(a.memberId, 0);
        order.push(a.memberId);
      }
      subtotal.set(a.memberId, subtotal.get(a.memberId)! + a.amountMinor);
    }
  }

  const netAdjustment = taxMinor + tipMinor - discountMinor;
  const weights = order.map((memberId) => ({
    memberId,
    weight: adjustmentMethod === "equal" ? 1 : Math.max(subtotal.get(memberId)!, 0),
  }));
  const adjustmentAllocations =
    netAdjustment === 0 ? [] : allocateByWeights(Math.abs(netAdjustment), weights);
  const sign = netAdjustment >= 0 ? 1 : -1;
  const adjMap = new Map(adjustmentAllocations.map((a) => [a.memberId, a.amountMinor * sign]));

  const result: Allocation[] = order.map((memberId) => ({
    memberId,
    amountMinor: subtotal.get(memberId)! + (adjMap.get(memberId) ?? 0),
  }));
  for (const a of result) {
    if (a.amountMinor < 0) {
      throw new FinancialError("INVALID_SPLIT", "The discount is larger than a member's share.");
    }
  }
  const total = result.reduce((s, a) => s + a.amountMinor, 0);
  const expected = input.amountMinor ?? itemsTotal + netAdjustment;
  if (total !== expected) {
    throw new FinancialError("INVALID_SPLIT", "Items, tax, tip and discount must add up to the expense total.");
  }
  return result;
}

export function assertPayerTotal(amountMinor: number, payers: Allocation[]): void {
  assertMinor(amountMinor);
  if (amountMinor <= 0) throw new FinancialError("INVALID_AMOUNT", "Amount must be more than zero.");
  if (payers.length === 0) throw new FinancialError("INVALID_PAYERS", "Select who paid.");
  let sum = 0;
  const seen = new Set<string>();
  for (const p of payers) {
    assertMinor(p.amountMinor, "payer amount");
    if (seen.has(p.memberId)) throw new FinancialError("DUPLICATE_PAYER", "A payer is listed more than once.");
    seen.add(p.memberId);
    if (p.amountMinor < 0) throw new FinancialError("INVALID_PAYERS", "Payer amounts cannot be negative.");
    sum += p.amountMinor;
  }
  if (sum !== amountMinor) {
    throw new FinancialError("INVALID_PAYERS", "The payer amounts must equal the total expense.");
  }
}

export function assertAllocationsSum(amountMinor: number, allocations: Allocation[]): void {
  const sum = allocations.reduce((s, a) => s + a.amountMinor, 0);
  if (sum !== amountMinor) {
    throw new FinancialError("INVALID_SPLIT", "The split amounts must equal the total expense.");
  }
}
