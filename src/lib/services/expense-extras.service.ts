import "server-only";
import { ApiError } from "@/lib/api";
import { newId, nowIso } from "@/lib/store";
import { computeBalances } from "@/lib/calculations/balance-engine";
import { buildSettlementPlan } from "@/lib/calculations/debt-simplifier";
import { splitEqual } from "@/lib/calculations/split-engine";
import { formatMoney } from "@/lib/calculations/money";
import type {
  Allocation,
  DbShape,
  ExpenseAuditAction,
  ExpenseAuditChange,
  ExpenseAuditRecord,
  ExpenseDisputeRecord,
  ExpenseRecord,
  TripMemberRecord,
  TripRecord,
} from "@/types";
import type { BalanceExplanation, BalanceExplanationSettlement, DuplicateCandidate, PayerProjection, PayerSuggestion } from "@/types/api";
import { addActivity, notifyUsers, tripUserIds } from "./activity.service";

/* ---------------- Duplicate detection ---------------- */

function normalizeTitle(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function allocationKey(allocs: Allocation[]): string {
  return [...allocs]
    .filter((a) => a.amountMinor > 0)
    .map((a) => `${a.memberId}:${a.amountMinor}`)
    .sort()
    .join("|");
}

/**
 * Find an existing expense in the same trip that looks like the one being entered.
 * Same trip, amount and payer set are required; same date or same title triggers the warning.
 * The caller shows a warning and never blocks or auto-deletes.
 */
export function findPossibleDuplicates(
  db: DbShape,
  tripId: string,
  candidate: { title: string; amountMinor: number; paidBy: Allocation[]; date: string },
  excludeExpenseId?: string,
): DuplicateCandidate | null {
  if (!candidate.amountMinor || candidate.amountMinor <= 0) return null;
  const day = candidate.date.slice(0, 10);
  const payerKey = allocationKey(candidate.paidBy);
  const titleKey = normalizeTitle(candidate.title);
  let best: DuplicateCandidate | null = null;

  for (const e of db.expenses) {
    if (e.tripId !== tripId || e.deletedAt || e.id === excludeExpenseId) continue;
    if (e.amountMinor !== candidate.amountMinor) continue;
    if (allocationKey(e.payers) !== payerKey) continue;
    const sameDay = e.date.slice(0, 10) === day;
    const sameTitle = titleKey.length > 0 && normalizeTitle(e.title) === titleKey;
    if (!sameDay && !sameTitle) continue;
    const reason = sameDay && sameTitle ? "Same amount, payer, date and title." : sameDay ? "Same amount, payer and date." : "Same amount, payer and title.";
    // Prefer the strongest match (both date and title).
    if (!best || (sameDay && sameTitle)) {
      best = { expenseId: e.id, title: e.title, date: e.date, amountMinor: e.amountMinor, reason };
      if (sameDay && sameTitle) break;
    }
  }
  return best;
}

/* ---------------- Expense audit history ---------------- */

export function recordExpenseAudit(
  db: DbShape,
  expense: Pick<ExpenseRecord, "id" | "tripId">,
  action: ExpenseAuditAction,
  actorMemberId: string,
  changes: ExpenseAuditChange[],
  opts: { reason?: string; at?: string } = {},
): ExpenseAuditRecord {
  if (!db.expenseAudits) db.expenseAudits = [];
  const record: ExpenseAuditRecord = {
    id: newId(),
    tripId: expense.tripId,
    expenseId: expense.id,
    action,
    actorMemberId,
    at: opts.at ?? nowIso(),
    ...(opts.reason ? { reason: opts.reason } : {}),
    changes,
  };
  db.expenseAudits.push(record);
  return record;
}

export function listExpenseAudits(db: DbShape, expenseId: string): ExpenseAuditRecord[] {
  return (db.expenseAudits ?? [])
    .filter((a) => a.expenseId === expenseId)
    .sort((a, b) => a.at.localeCompare(b.at));
}

/* ---------------- Explain my balance ---------------- */

/**
 * Itemised explanation of one member's confirmed balance. Every number comes from
 * the same records the balance engine uses: shared expenses (private and hidden
 * excluded) and settlements (confirmed changes the net; pending is listed apart).
 */
export function explainMemberBalance(db: DbShape, trip: TripRecord, member: TripMemberRecord): BalanceExplanation {
  const members = db.members.filter((m) => m.tripId === trip.id);
  const nameOf = (id: string) => members.find((m) => m.id === id)?.displayName ?? "Unknown";
  const currency = trip.baseCurrency;
  const expenses = db.expenses.filter((e) => e.tripId === trip.id && !e.deletedAt);
  const settlements = db.settlements.filter((s) => s.tripId === trip.id);
  const summary = computeBalances(members.map((m) => m.id), expenses, settlements);
  const mine = summary.byId[member.id];

  const rows = expenses
    .filter((e) => !e.isPrivate && !e.isHidden)
    .map((e) => {
      const paidMinor = e.payers.filter((p) => p.memberId === member.id).reduce((s, p) => s + p.amountMinor, 0);
      const shareMinor = e.splits.filter((s) => s.memberId === member.id).reduce((s, x) => s + x.amountMinor, 0);
      return {
        expenseId: e.id,
        title: e.title,
        date: e.date,
        categoryEmoji: e.categoryEmoji,
        paidMinor,
        shareMinor,
        netMinor: paidMinor - shareMinor,
      };
    })
    .filter((r) => r.paidMinor !== 0 || r.shareMinor !== 0)
    .sort((a, b) => b.date.localeCompare(a.date) || b.expenseId.localeCompare(a.expenseId));

  const toLine = (s: (typeof settlements)[number]): BalanceExplanationSettlement => ({
    settlementId: s.id,
    name: nameOf(s.fromMemberId === member.id ? s.toMemberId : s.fromMemberId),
    amountMinor: s.amountMinor,
    date: s.confirmedAt ?? s.createdAt,
    method: s.method,
  });
  const byDateDesc = (a: { date: string }, b: { date: string }) => b.date.localeCompare(a.date);

  return {
    currency,
    memberId: member.id,
    memberName: member.displayName,
    expenses: rows,
    settlementsSent: settlements.filter((s) => s.fromMemberId === member.id && s.status === "confirmed").map(toLine).sort(byDateDesc),
    settlementsReceived: settlements.filter((s) => s.toMemberId === member.id && s.status === "confirmed").map(toLine).sort(byDateDesc),
    pendingSent: settlements.filter((s) => s.fromMemberId === member.id && s.status === "pending").map(toLine).sort(byDateDesc),
    pendingReceived: settlements.filter((s) => s.toMemberId === member.id && s.status === "pending").map(toLine).sort(byDateDesc),
    paidMinor: mine?.paidMinor ?? 0,
    shareMinor: mine?.shareMinor ?? 0,
    expenseNetMinor: (mine?.paidMinor ?? 0) - (mine?.shareMinor ?? 0),
    sentMinor: mine?.sentMinor ?? 0,
    receivedMinor: mine?.receivedMinor ?? 0,
    netMinor: mine?.netMinor ?? 0,
    pendingSentMinor: mine?.pendingSentMinor ?? 0,
    pendingReceivedMinor: mine?.pendingReceivedMinor ?? 0,
  };
}

/* ---------------- Who should pay next ---------------- */

/**
 * Recommend a payer for a hypothetical expense using the current confirmed balances.
 * It never creates an expense, a settlement or any other record.
 */
export function suggestPayerForExpense(
  db: DbShape,
  trip: TripRecord,
  input: { amountMinor: number; participantIds: string[] },
): PayerSuggestion {
  if (!Number.isSafeInteger(input.amountMinor) || input.amountMinor <= 0) {
    throw new ApiError("INVALID_AMOUNT", "Enter an amount more than zero.", 422);
  }
  const active = db.members.filter((m) => m.tripId === trip.id && m.status === "active");
  const activeIds = new Set(active.map((m) => m.id));
  const participantIds = [...new Set(input.participantIds)];
  if (participantIds.length === 0) throw new ApiError("INVALID_SPLIT", "Pick at least one participant.", 422);
  for (const id of participantIds) {
    if (!activeIds.has(id)) throw new ApiError("INVALID_MEMBER", "A participant is not an active member of this trip.", 422);
  }

  const expenses = db.expenses.filter((e) => e.tripId === trip.id && !e.deletedAt);
  const settlements = db.settlements.filter((s) => s.tripId === trip.id);
  const memberIds = active.map((m) => m.id);
  const splits = splitEqual(input.amountMinor, participantIds);
  const nameOf = (id: string) => active.find((m) => m.id === id)?.displayName ?? "Unknown";

  const projections: PayerProjection[] = active.map((candidate) => {
    const hypothetical = { payers: [{ memberId: candidate.id, amountMinor: input.amountMinor }], splits };
    const result = computeBalances(memberIds, [...expenses, hypothetical], settlements);
    const plan = buildSettlementPlan(
      result.balances.map((b) => ({ memberId: b.memberId, netMinor: b.netMinor })),
      { useOptimal: trip.settings.simplifiedSettlements },
    );
    return {
      memberId: candidate.id,
      name: candidate.displayName,
      resultingBalances: result.balances.map((b) => ({ memberId: b.memberId, name: nameOf(b.memberId), netMinor: b.netMinor })),
      planCount: plan.afterCount,
      totalTransferMinor: plan.totalTransferMinor,
      maxAbsNetMinor: result.balances.reduce((max, b) => Math.max(max, Math.abs(b.netMinor)), 0),
    };
  });

  projections.sort(
    (a, b) =>
      a.planCount - b.planCount ||
      a.maxAbsNetMinor - b.maxAbsNetMinor ||
      a.totalTransferMinor - b.totalTransferMinor ||
      a.name.localeCompare(b.name),
  );

  const recommended = projections[0];
  const note = recommended
    ? `If ${recommended.name} pays ${formatMoney(input.amountMinor, trip.baseCurrency)}, the group can square up in ${recommended.planCount} payment${recommended.planCount === 1 ? "" : "s"}. This is a suggestion only — no expense or payment was created.`
    : "No active members to choose from.";

  return {
    amountMinor: input.amountMinor,
    participantIds,
    recommendedMemberId: recommended?.memberId ?? null,
    projections,
    note,
  };
}

/* ---------------- Expense disputes ---------------- */

function visibleExpense(trip: TripRecord, member: TripMemberRecord, expense: ExpenseRecord): void {
  if (expense.tripId !== trip.id) throw new ApiError("NOT_FOUND", "Expense not found.", 404);
  if (expense.isPrivate && expense.personalMemberId !== member.id) {
    throw new ApiError("FORBIDDEN", "This is a private expense.", 403);
  }
  if (member.status !== "active") throw new ApiError("FORBIDDEN", "You are not an active member of this trip.", 403);
}

export function listDisputes(db: DbShape, trip: TripRecord, member: TripMemberRecord, expense: ExpenseRecord): ExpenseDisputeRecord[] {
  visibleExpense(trip, member, expense);
  return (db.expenseDisputes ?? [])
    .filter((d) => d.expenseId === expense.id && d.tripId === trip.id)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function createDispute(
  db: DbShape,
  trip: TripRecord,
  member: TripMemberRecord,
  expense: ExpenseRecord,
  input: { kind: "question" | "correction"; message: string },
): ExpenseDisputeRecord {
  visibleExpense(trip, member, expense);
  if (expense.deletedAt) throw new ApiError("NOT_FOUND", "Expense not found.", 404);
  const message = input.message.trim();
  if (message.length < 2 || message.length > 1000) {
    throw new ApiError("INVALID_MESSAGE", "Write a short note between 2 and 1000 characters.", 422);
  }
  if (!db.expenseDisputes) db.expenseDisputes = [];
  const now = nowIso();
  const dispute: ExpenseDisputeRecord = {
    id: newId(),
    tripId: trip.id,
    expenseId: expense.id,
    raisedByMemberId: member.id,
    kind: input.kind,
    message,
    status: "open",
    replies: [],
    resolution: null,
    resolvedByMemberId: null,
    createdAt: now,
    updatedAt: now,
  };
  db.expenseDisputes.push(dispute);
  if (!expense.isPrivate) {
    addActivity(
      db,
      trip.id,
      "expense_disputed",
      member.id,
      `${input.kind === "correction" ? "asked for a correction on" : "questioned"} ${expense.categoryEmoji} ${expense.title}`,
      "❓",
    );
    notifyUsers(
      db,
      tripUserIds(db, trip.id, member.id),
      input.kind === "correction" ? "Correction requested" : "Expense questioned",
      `${member.displayName} ${input.kind === "correction" ? "requested a correction on" : "questioned"} ${expense.title}. Balances did not change.`,
      "❓",
      trip.id,
    );
  }
  return dispute;
}

export function replyToDispute(
  db: DbShape,
  trip: TripRecord,
  member: TripMemberRecord,
  expense: ExpenseRecord,
  disputeId: string,
  message: string,
): ExpenseDisputeRecord {
  visibleExpense(trip, member, expense);
  const dispute = (db.expenseDisputes ?? []).find((d) => d.id === disputeId && d.expenseId === expense.id);
  if (!dispute) throw new ApiError("NOT_FOUND", "Dispute not found.", 404);
  if (dispute.status !== "open") throw new ApiError("INVALID_STATE", "This dispute is already resolved.", 409);
  const text = message.trim();
  if (text.length < 1 || text.length > 1000) throw new ApiError("INVALID_MESSAGE", "Write a reply between 1 and 1000 characters.", 422);
  dispute.replies.push({ id: newId(), authorMemberId: member.id, message: text, createdAt: nowIso() });
  dispute.updatedAt = nowIso();
  return dispute;
}

export function resolveDispute(
  db: DbShape,
  trip: TripRecord,
  member: TripMemberRecord,
  expense: ExpenseRecord,
  disputeId: string,
  resolution: string,
): ExpenseDisputeRecord {
  visibleExpense(trip, member, expense);
  const dispute = (db.expenseDisputes ?? []).find((d) => d.id === disputeId && d.expenseId === expense.id);
  if (!dispute) throw new ApiError("NOT_FOUND", "Dispute not found.", 404);
  if (dispute.status !== "open") throw new ApiError("INVALID_STATE", "This dispute is already resolved.", 409);
  const isManager = member.role === "owner" || member.role === "admin";
  if (!isManager && member.id !== dispute.raisedByMemberId) {
    throw new ApiError("FORBIDDEN", "Only the person who raised this or a trip manager can resolve it.", 403);
  }
  dispute.status = "resolved";
  dispute.resolution = resolution.trim().slice(0, 500) || null;
  dispute.resolvedByMemberId = member.id;
  dispute.updatedAt = nowIso();
  if (!expense.isPrivate) {
    addActivity(db, trip.id, "dispute_resolved", member.id, `resolved a question on ${expense.categoryEmoji} ${expense.title}`, "🤝");
  }
  return dispute;
}
