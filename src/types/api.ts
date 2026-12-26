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

export interface BalanceExplanationExpense {
  expenseId: string;
  title: string;
  date: string;
  categoryEmoji: string;
  paidMinor: number;
  shareMinor: number;
  netMinor: number;
}

export interface BalanceExplanationSettlement {
  settlementId: string;
  name: string;
  amountMinor: number;
  date: string;
  method: string;
}

export interface BalanceExplanation {
  currency: string;
  memberId: string;
  memberName: string;
  expenses: BalanceExplanationExpense[];
  settlementsSent: BalanceExplanationSettlement[];
  settlementsReceived: BalanceExplanationSettlement[];
  pendingSent: BalanceExplanationSettlement[];
  pendingReceived: BalanceExplanationSettlement[];
  paidMinor: number;
  shareMinor: number;
  expenseNetMinor: number;
  sentMinor: number;
  receivedMinor: number;
  netMinor: number;
  pendingSentMinor: number;
  pendingReceivedMinor: number;
}

export interface PayerProjection {
  memberId: string;
  name: string;
  resultingBalances: { memberId: string; name: string; netMinor: number }[];
  planCount: number;
  totalTransferMinor: number;
  maxAbsNetMinor: number;
}

export interface PayerSuggestion {
  amountMinor: number;
  participantIds: string[];
  recommendedMemberId: string | null;
  projections: PayerProjection[];
  note: string;
}

export interface DuplicateCandidate {
  expenseId: string;
  title: string;
  date: string;
  amountMinor: number;
  reason: string;
}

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
  myExplanation: BalanceExplanation;
  favorite?: boolean;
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
  duplicateOf?: DuplicateCandidate | null;
}

export interface ApiErrorShape {
  code: string;
  message: string;
  fields?: Record<string, string>;
}
