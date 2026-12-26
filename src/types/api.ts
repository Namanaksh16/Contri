import type {
  ActivityRecord,
  Allocation,
  ExpenseRecord,
  GameResultRecord,
  Role,
  SettlementRecord,
  TripMemberRecord,
  TripRecord,
} from "@/types";
import type { MemberBalance } from "@/lib/calculations/balance-engine";
import type { SettlementPlan } from "@/lib/calculations/debt-simplifier";
import type { BudgetStatus } from "@/lib/calculations/budget-engine";

export interface TripDetail {
  trip: TripRecord;
  members: TripMemberRecord[];
  currentMemberId: string;
  role: Role;
  expenses: ExpenseRecord[];
  settlements: SettlementRecord[];
  activities: ActivityRecord[];
  balances: MemberBalance[];
  plan: SettlementPlan;
  budget: BudgetStatus;
  progress: number;
  totalExpensesMinor: number;
  myPaidMinor: number;
  myShareMinor: number;
  myNetMinor: number;
  myPendingMinor: number;
  personalSpendMinor: number;
  expenseCount: number;
  games: GameResultRecord[];
  pendingCount: number;
}

export interface TripSummary {
  trip: TripRecord;
  memberCount: number;
  members: { id: string; displayName: string; avatarColor: string; emoji: string }[];
  totalMinor: number;
  mySpendMinor: number;
  myBalanceMinor: number;
  /** Pending payments I recorded and the receiver has not confirmed yet. */
  myPendingOutMinor: number;
  /** Pending payments others recorded for me, waiting for my confirmation. */
  myPendingInMinor: number;
  pendingCount: number;
  progress: number;
  expenseCount: number;
}

export interface ExpensePreviewRow {
  memberId: string;
  name: string;
  paidMinor: number;
  shareMinor: number;
  netMinor: number;
}

export interface ExpensePreview {
  amountMinor: number;
  payers: Allocation[];
  splits: Allocation[];
  rows: ExpensePreviewRow[];
  totalPaid: number;
  totalSplit: number;
}

export interface ApiErrorShape {
  code: string;
  message: string;
  fields?: Record<string, string>;
}
