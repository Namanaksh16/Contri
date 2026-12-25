// Debt simplification. The greedy algorithm is fast and practical, but it does not
// always produce the mathematical minimum number of transactions.
// For small groups (<= 10 non-zero members) we also run an exact minimum-transaction search.
import { FinancialError } from "./money";

export interface NetBalance {
  memberId: string;
  netMinor: number;
}

export interface Transfer {
  fromMemberId: string;
  toMemberId: string;
  amountMinor: number;
}

export interface SettlementPlan {
  transfers: Transfer[];
  algorithm: "greedy" | "exact";
  beforeCount: number;
  afterCount: number;
  savedCount: number;
  totalTransferMinor: number;
  isExactMinimum: boolean;
}

function assertZeroSum(balances: NetBalance[]): number[] {
  for (const b of balances) {
    if (!Number.isSafeInteger(b.netMinor)) throw new FinancialError("INVALID_AMOUNT", "Balance must be an integer.");
  }
  const sum = balances.reduce((s, b) => s + b.netMinor, 0);
  if (sum !== 0) throw new FinancialError("NON_ZERO_SUM", "Balances do not add up to zero.");
  return balances.map((b) => b.netMinor);
}

/** Greedy: match the largest debtor with the largest creditor, repeat. */
export function simplifyDebts(balances: NetBalance[]): Transfer[] {
  assertZeroSum(balances);
  const debtors = balances
    .filter((b) => b.netMinor < 0)
    .map((b) => ({ id: b.memberId, amount: -b.netMinor }))
    .sort((a, b) => b.amount - a.amount || a.id.localeCompare(b.id));
  const creditors = balances
    .filter((b) => b.netMinor > 0)
    .map((b) => ({ id: b.memberId, amount: b.netMinor }))
    .sort((a, b) => b.amount - a.amount || a.id.localeCompare(b.id));

  const transfers: Transfer[] = [];
  let i = 0;
  let j = 0;
  while (i < debtors.length && j < creditors.length) {
    const amount = Math.min(debtors[i].amount, creditors[j].amount);
    if (amount > 0) {
      transfers.push({ fromMemberId: debtors[i].id, toMemberId: creditors[j].id, amountMinor: amount });
    }
    debtors[i].amount -= amount;
    creditors[j].amount -= amount;
    if (debtors[i].amount === 0) i++;
    if (creditors[j].amount === 0) j++;
  }
  return transfers;
}

/** Exact minimum number of transfers for small groups using zero-sum subset partitioning. */
export function optimalTransfers(balances: NetBalance[], maxMembers = 10): Transfer[] | null {
  assertZeroSum(balances);
  const nonzero = balances.filter((b) => b.netMinor !== 0);
  const n = nonzero.length;
  if (n === 0) return [];
  if (n > maxMembers) return null;

  const nets = nonzero.map((b) => b.netMinor);
  const ids = nonzero.map((b) => b.memberId);
  const full = (1 << n) - 1;
  const sumCache = new Array<number>(1 << n).fill(0);
  for (let mask = 1; mask <= full; mask++) {
    const lsb = mask & -mask;
    const idx = Math.log2(lsb) | 0;
    sumCache[mask] = sumCache[mask ^ lsb] + nets[idx];
  }

  const memo = new Map<number, number>();
  const bestGroups = (mask: number): number => {
    if (mask === 0) return 0;
    const cached = memo.get(mask);
    if (cached !== undefined) return cached;
    const first = mask & -mask;
    let best = 0;
    for (let sub = mask; sub > 0; sub = (sub - 1) & mask) {
      if ((sub & first) === 0) continue;
      if (sumCache[sub] !== 0) continue;
      const candidate = 1 + bestGroups(mask ^ sub);
      if (candidate > best) best = candidate;
    }
    memo.set(mask, best);
    return best;
  };
  bestGroups(full);

  // Reconstruct zero-sum groups.
  const groups: number[][] = [];
  let mask = full;
  while (mask) {
    const first = mask & -mask;
    let chosen = 0;
    const bestTarget = memo.get(mask) ?? bestGroups(mask);
    for (let sub = mask; sub > 0; sub = (sub - 1) & mask) {
      if ((sub & first) === 0) continue;
      if (sumCache[sub] !== 0) continue;
      if (1 + (memo.get(mask ^ sub) ?? 0) === bestTarget) {
        chosen = sub;
        break;
      }
    }
    if (!chosen) break;
    const group: number[] = [];
    for (let i = 0; i < n; i++) if (chosen & (1 << i)) group.push(i);
    groups.push(group);
    mask ^= chosen;
  }

  const transfers: Transfer[] = [];
  for (const group of groups) {
    const subBalances = group.map((i) => ({ memberId: ids[i], netMinor: nets[i] }));
    transfers.push(...simplifyDebts(subBalances));
  }
  return transfers;
}

export function buildSettlementPlan(balances: NetBalance[], opts: { useOptimal?: boolean } = {}): SettlementPlan {
  const { useOptimal = true } = opts;
  const nonzero = balances.filter((b) => b.netMinor !== 0);
  const debtorCount = nonzero.filter((b) => b.netMinor < 0).length;
  const creditorCount = nonzero.filter((b) => b.netMinor > 0).length;
  const beforeCount = debtorCount * creditorCount;

  const greedy = simplifyDebts(balances);
  let transfers = greedy;
  let algorithm: "greedy" | "exact" = "greedy";
  let isExactMinimum = false;

  if (useOptimal && nonzero.length > 1 && nonzero.length <= 10) {
    const optimal = optimalTransfers(balances);
    if (optimal && optimal.length < greedy.length) {
      transfers = optimal;
    }
    algorithm = "exact";
    isExactMinimum = true;
  }

  const totalTransferMinor = transfers.reduce((s, t) => s + t.amountMinor, 0);
  return {
    transfers,
    algorithm,
    beforeCount,
    afterCount: transfers.length,
    savedCount: Math.max(beforeCount - transfers.length, 0),
    totalTransferMinor,
    isExactMinimum,
  };
}

/** Verify a set of transfers settles every balance exactly. */
export function verifyTransfers(balances: NetBalance[], transfers: Transfer[]): boolean {
  const remaining = new Map(balances.map((b) => [b.memberId, b.netMinor]));
  for (const t of transfers) {
    if (t.amountMinor <= 0) return false;
    remaining.set(t.fromMemberId, (remaining.get(t.fromMemberId) ?? 0) + t.amountMinor);
    remaining.set(t.toMemberId, (remaining.get(t.toMemberId) ?? 0) - t.amountMinor);
  }
  for (const v of remaining.values()) if (v !== 0) return false;
  return true;
}
