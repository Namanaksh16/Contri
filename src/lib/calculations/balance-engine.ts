// Authoritative balance engine:
// Net = paid - share + confirmed settlements sent - confirmed settlements received
import { FinancialError } from "./money";
import type { Allocation, SettlementStatus } from "@/types";

export interface BalanceExpense {
  payers: Allocation[];
  splits: Allocation[];
  isPrivate?: boolean;
  isHidden?: boolean;
}

export interface BalanceSettlement {
  fromMemberId: string;
  toMemberId: string;
  amountMinor: number;
  status: SettlementStatus;
}

export interface MemberBalance {
  memberId: string;
  paidMinor: number;
  shareMinor: number;
  sentMinor: number;
  receivedMinor: number;
  netMinor: number;
  pendingSentMinor: number;
  pendingReceivedMinor: number;
  settled: boolean;
}

export interface BalanceSummary {
  balances: MemberBalance[];
  byId: Record<string, MemberBalance>;
  totalExpensesMinor: number;
  totalSettledMinor: number;
  totalPendingMinor: number;
  totalPaidMinor: number;
  totalShareMinor: number;
}

export function emptyBalance(memberId: string): MemberBalance {
  return {
    memberId,
    paidMinor: 0,
    shareMinor: 0,
    sentMinor: 0,
    receivedMinor: 0,
    netMinor: 0,
    pendingSentMinor: 0,
    pendingReceivedMinor: 0,
    settled: true,
  };
}

export function computeBalances(
  memberIds: string[],
  expenses: BalanceExpense[],
  settlements: BalanceSettlement[],
): BalanceSummary {
  const map = new Map<string, MemberBalance>();
  for (const id of memberIds) map.set(id, emptyBalance(id));
  const get = (id: string): MemberBalance => {
    let b = map.get(id);
    if (!b) {
      b = emptyBalance(id);
      map.set(id, b);
    }
    return b;
  };

  let totalExpensesMinor = 0;

  for (const exp of expenses) {
    if (exp.isPrivate || exp.isHidden) continue; // Private and hidden expenses never affect shared balances.
    const paid = exp.payers.reduce((s, p) => s + p.amountMinor, 0);
    const owed = exp.splits.reduce((s, p) => s + p.amountMinor, 0);
    if (paid !== owed) {
      throw new FinancialError("UNBALANCED_EXPENSE", "Expense payers and splits do not match.");
    }
    totalExpensesMinor += paid;
    for (const p of exp.payers) get(p.memberId).paidMinor += p.amountMinor;
    for (const s of exp.splits) get(s.memberId).shareMinor += s.amountMinor;
  }

  let totalSettledMinor = 0;
  let totalPendingMinor = 0;

  for (const st of settlements) {
    if (st.amountMinor <= 0) continue;
    if (st.fromMemberId === st.toMemberId) {
      throw new FinancialError("INVALID_SETTLEMENT", "A member cannot pay themselves.");
    }
    const from = get(st.fromMemberId);
    const to = get(st.toMemberId);
    if (st.status === "confirmed") {
      from.sentMinor += st.amountMinor;
      to.receivedMinor += st.amountMinor;
      totalSettledMinor += st.amountMinor;
    } else if (st.status === "pending") {
      from.pendingSentMinor += st.amountMinor;
      to.pendingReceivedMinor += st.amountMinor;
      totalPendingMinor += st.amountMinor;
    }
  }

  const balances = [...map.values()];
  for (const b of balances) {
    b.netMinor = b.paidMinor - b.shareMinor + b.sentMinor - b.receivedMinor;
    b.settled = b.netMinor === 0;
  }

  // Guard the core invariant. If this fails, the database is inconsistent.
  const netSum = balances.reduce((s, b) => s + b.netMinor, 0);
  if (netSum !== 0) {
    throw new FinancialError("NON_ZERO_SUM", "Balances do not add up to zero.");
  }

  return {
    balances,
    byId: Object.fromEntries(balances.map((b) => [b.memberId, b])),
    totalExpensesMinor,
    totalSettledMinor,
    totalPendingMinor,
    totalPaidMinor: totalExpensesMinor,
    totalShareMinor: totalExpensesMinor,
  };
}

export function describeBalance(b: MemberBalance, format: (m: number) => string): string {
  if (b.netMinor > 0) {
    return `Paid ${format(b.paidMinor)} but the share was ${format(b.shareMinor)}. Should receive ${format(b.netMinor)}.`;
  }
  if (b.netMinor < 0) {
    return `Paid ${format(b.paidMinor)} but the share was ${format(b.shareMinor)}. Still needs to contribute ${format(-b.netMinor)}.`;
  }
  return `Paid ${format(b.paidMinor)} and the share was ${format(b.shareMinor)}. All settled.`;
}

export function settlementProgress(summary: BalanceSummary): number {
  if (summary.balances.length === 0) return 100;
  const settled = summary.balances.filter((b) => b.netMinor === 0).length;
  return Math.round((settled / summary.balances.length) * 100);
}
