import "server-only";
import { ApiError } from "@/lib/api";
import { newId, nowIso } from "@/lib/store";
import { assertPayerTotal, splitEqual, splitExact, splitItemWise, splitPercentage, splitShares } from "@/lib/calculations/split-engine";
import { formatMoney } from "@/lib/calculations/money";
import type { Allocation, DbShape, ExpenseAuditChange, ExpenseRecord, TripMemberRecord, TripRecord, UserRecord } from "@/types";
import type { ExpenseInput } from "@/lib/validations/schemas";
import type { ExpensePreview } from "@/types/api";
import { addActivity, notifyUsers, tripUserIds } from "./activity.service";
import { awardXp, refreshAchievements } from "./achievement.service";
import { findPossibleDuplicates, recordExpenseAudit } from "./expense-extras.service";

function describeAllocations(allocs: Allocation[], members: TripMemberRecord[], currency: string): string {
  const nameOf = (id: string) => members.find((m) => m.id === id)?.displayName ?? "Unknown";
  return [...allocs]
    .filter((a) => a.amountMinor !== 0)
    .map((a) => `${nameOf(a.memberId)} ${formatMoney(a.amountMinor, currency)}`)
    .sort()
    .join(", ");
}

function requireActiveMembers(ids: string[], members: TripMemberRecord[], label: string): void {
  const active = new Set(members.filter((m) => m.status === "active").map((m) => m.id));
  for (const id of ids) {
    if (!active.has(id)) throw new ApiError("INVALID_MEMBER", `A ${label} is not an active member of this trip.`, 422);
  }
}

export function computeExpenseAllocations(
  input: ExpenseInput,
  members: TripMemberRecord[],
  currentMember: TripMemberRecord,
): { payers: Allocation[]; splits: Allocation[]; isPrivate: boolean; splitMethod: ExpenseInput["splitMethod"] } {
  const isPrivate = input.isPrivate || input.splitMethod === "personal";
  if (isPrivate) {
    const personalId = currentMember.id;
    return {
      payers: [{ memberId: personalId, amountMinor: input.amountMinor }],
      splits: [{ memberId: personalId, amountMinor: input.amountMinor }],
      isPrivate: true,
      splitMethod: "personal",
    };
  }

  assertPayerTotal(input.amountMinor, input.paidBy);
  requireActiveMembers(input.paidBy.map((p) => p.memberId), members, "payer");

  let splits: Allocation[];
  switch (input.splitMethod) {
    case "equal": {
      const ids = input.splitBetween ?? [];
      if (ids.length === 0) throw new ApiError("INVALID_SPLIT", "Select at least one member to split with.", 422);
      requireActiveMembers(ids, members, "participant");
      splits = splitEqual(input.amountMinor, ids);
      break;
    }
    case "exact": {
      const entries = input.exactSplits ?? [];
      if (entries.length === 0) throw new ApiError("INVALID_SPLIT", "Enter the amount for each member.", 422);
      requireActiveMembers(entries.map((e) => e.memberId), members, "participant");
      splits = splitExact(input.amountMinor, entries);
      break;
    }
    case "percentage": {
      const entries = input.percentages ?? [];
      if (entries.length === 0) throw new ApiError("INVALID_SPLIT", "Enter a percentage for each member.", 422);
      requireActiveMembers(entries.map((e) => e.memberId), members, "participant");
      splits = splitPercentage(input.amountMinor, entries);
      break;
    }
    case "shares": {
      const entries = input.shares ?? [];
      if (entries.length === 0) throw new ApiError("INVALID_SPLIT", "Enter shares for each member.", 422);
      requireActiveMembers(entries.map((e) => e.memberId), members, "participant");
      splits = splitShares(input.amountMinor, entries);
      break;
    }
    case "itemwise": {
      const items = input.items ?? [];
      if (items.length === 0) throw new ApiError("INVALID_SPLIT", "Add at least one item.", 422);
      requireActiveMembers(items.flatMap((i) => i.memberIds), members, "participant");
      splits = splitItemWise({
        items,
        taxMinor: input.taxMinor ?? 0,
        tipMinor: input.tipMinor ?? 0,
        discountMinor: input.discountMinor ?? 0,
        amountMinor: input.amountMinor,
      });
      break;
    }
    default:
      throw new ApiError("INVALID_SPLIT", "Unknown split method.", 422);
  }

  const allowed = new Set(members.map((m) => m.id));
  for (const s of splits) if (!allowed.has(s.memberId)) throw new ApiError("INVALID_MEMBER", "Split member is not part of this trip.", 422);
  const splitTotal = splits.reduce((s, a) => s + a.amountMinor, 0);
  if (splitTotal !== input.amountMinor) throw new ApiError("INVALID_SPLIT", "The split amounts must equal the total expense.", 422);

  return { payers: input.paidBy, splits, isPrivate: false, splitMethod: input.splitMethod };
}

export function previewExpense(db: DbShape, trip: TripRecord, currentMember: TripMemberRecord, input: ExpenseInput): ExpensePreview {
  const members = db.members.filter((m) => m.tripId === trip.id);
  const { payers, splits } = computeExpenseAllocations(input, members, currentMember);
  const rows = members
    .filter((m) => m.status === "active")
    .map((m) => {
      const paidMinor = payers.filter((p) => p.memberId === m.id).reduce((s, p) => s + p.amountMinor, 0);
      const shareMinor = splits.filter((s) => s.memberId === m.id).reduce((s, p) => s + p.amountMinor, 0);
      return { memberId: m.id, name: m.displayName, paidMinor, shareMinor, netMinor: paidMinor - shareMinor };
    })
    .filter((r) => r.paidMinor !== 0 || r.shareMinor !== 0);
  return {
    amountMinor: input.amountMinor,
    payers,
    splits,
    rows,
    totalPaid: payers.reduce((s, p) => s + p.amountMinor, 0),
    totalSplit: splits.reduce((s, p) => s + p.amountMinor, 0),
    duplicateOf: findPossibleDuplicates(db, trip.id, input),
  };
}

export function canAddExpense(trip: TripRecord, member: TripMemberRecord): boolean {
  if (member.role === "viewer") return false;
  if (member.role === "owner" || member.role === "admin") return true;
  return trip.settings.allowMembersAddExpenses;
}

/** Find an expense in this trip that was already created with the same idempotency key. */
export function findExpenseByIdempotencyKey(db: DbShape, tripId: string, key: string | undefined): ExpenseRecord | undefined {
  if (!key) return undefined;
  return db.expenses.find((e) => e.tripId === tripId && e.idempotencyKey === key);
}

export function createExpenseRecord(
  db: DbShape,
  user: UserRecord,
  trip: TripRecord,
  currentMember: TripMemberRecord,
  input: ExpenseInput,
  opts: { silent?: boolean } = {},
): ExpenseRecord {
  if (!canAddExpense(trip, currentMember)) {
    throw new ApiError("FORBIDDEN", "Your role does not allow adding expenses to this trip.", 403);
  }
  const existing = findExpenseByIdempotencyKey(db, trip.id, input.idempotencyKey);
  if (existing) return existing;
  const members = db.members.filter((m) => m.tripId === trip.id);
  const { payers, splits, isPrivate, splitMethod } = computeExpenseAllocations(input, members, currentMember);
  const now = nowIso();
  const expense: ExpenseRecord = {
    id: newId(),
    tripId: trip.id,
    title: input.title.trim(),
    amountMinor: input.amountMinor,
    currency: trip.baseCurrency,
    categoryName: input.categoryName || "Miscellaneous",
    categoryEmoji: input.categoryEmoji || "📦",
    splitMethod,
    payers,
    splits,
    items: input.items,
    taxMinor: input.taxMinor,
    tipMinor: input.tipMinor,
    discountMinor: input.discountMinor,
    notes: input.notes ?? "",
    date: input.date,
    createdByMemberId: currentMember.id,
    isPrivate,
    personalMemberId: isPrivate ? currentMember.id : null,
    receiptName: input.receiptName ?? null,
    version: 1,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
    idempotencyKey: input.idempotencyKey,
  };
  db.expenses.push(expense);
  recordExpenseAudit(db, expense, "created", currentMember.id, [
    { field: "expense", from: "", to: `${expense.title} ${formatMoney(expense.amountMinor, trip.baseCurrency)}` },
  ], { at: now });

  if (trip.status === "upcoming") {
    trip.status = "active";
  }
  trip.updatedAt = now;

  if (!isPrivate && !opts.silent) {
    addActivity(
      db,
      trip.id,
      "expense_added",
      currentMember.id,
      `added ${expense.categoryEmoji} ${expense.title} — ${formatMoney(expense.amountMinor, trip.baseCurrency)}`,
      expense.categoryEmoji,
    );
    notifyUsers(
      db,
      tripUserIds(db, trip.id, currentMember.id),
      "New expense",
      `${currentMember.displayName} added ${formatMoney(expense.amountMinor, trip.baseCurrency)} for ${expense.title} ${expense.categoryEmoji}`,
      expense.categoryEmoji,
      trip.id,
    );
  }

  awardXp(db, user.id, `expense-create:${expense.id}`, 5);
  if (expense.receiptName) awardXp(db, user.id, `receipt:${expense.id}`, 5);
  refreshAchievements(db, user.id);
  return expense;
}

export function canEditExpense(trip: TripRecord, member: TripMemberRecord, expense: ExpenseRecord): boolean {
  if (member.role === "viewer") return false;
  if (member.role === "owner" || member.role === "admin") return true;
  if (member.role === "member" && trip.settings.allowMembersEditOwn && expense.createdByMemberId === member.id) return true;
  if (expense.isPrivate && expense.personalMemberId === member.id) return true;
  return false;
}

export function updateExpenseRecord(
  db: DbShape,
  user: UserRecord,
  trip: TripRecord,
  currentMember: TripMemberRecord,
  expense: ExpenseRecord,
  input: ExpenseInput,
): ExpenseRecord {
  if (!canEditExpense(trip, currentMember, expense)) {
    throw new ApiError("FORBIDDEN", "You cannot edit this expense.", 403);
  }
  if (expense.isPrivate && expense.personalMemberId !== currentMember.id) {
    throw new ApiError("FORBIDDEN", "This is a private expense.", 403);
  }
  if (!expense.isPrivate && !canAddExpense(trip, currentMember) && currentMember.role === "member") {
    throw new ApiError("FORBIDDEN", "Your role does not allow editing shared expenses.", 403);
  }
  const members = db.members.filter((m) => m.tripId === trip.id);
  // Editing a shared expense keeps the original creator; update only the financial fields.
  const wasPrivate = expense.isPrivate;
  const { payers, splits, isPrivate, splitMethod } = computeExpenseAllocations(input, members, currentMember);
  if (wasPrivate && !isPrivate) {
    // Allow converting a private expense to shared only when it belongs to the editor.
    if (expense.personalMemberId !== currentMember.id) throw new ApiError("FORBIDDEN", "Private expense cannot be shared.", 403);
  }
  const before = { amountMinor: expense.amountMinor, title: expense.title };
  // Full snapshot for the audit trail before any field changes.
  const prev = {
    title: expense.title,
    amountMinor: expense.amountMinor,
    categoryName: expense.categoryName,
    splitMethod: expense.splitMethod,
    payers: expense.payers,
    splits: expense.splits,
    notes: expense.notes,
    date: expense.date,
    isPrivate: expense.isPrivate,
    items: expense.items,
    taxMinor: expense.taxMinor ?? 0,
    tipMinor: expense.tipMinor ?? 0,
    discountMinor: expense.discountMinor ?? 0,
    receiptName: expense.receiptName ?? null,
  };
  expense.title = input.title.trim();
  expense.amountMinor = input.amountMinor;
  expense.categoryName = input.categoryName || "Miscellaneous";
  expense.categoryEmoji = input.categoryEmoji || "📦";
  expense.splitMethod = splitMethod;
  expense.payers = payers;
  expense.splits = splits;
  expense.items = input.items;
  expense.taxMinor = input.taxMinor;
  expense.tipMinor = input.tipMinor;
  expense.discountMinor = input.discountMinor;
  expense.notes = input.notes ?? "";
  expense.date = input.date;
  expense.isPrivate = isPrivate;
  expense.personalMemberId = isPrivate ? (wasPrivate ? expense.personalMemberId : currentMember.id) : null;
  expense.receiptName = input.receiptName ?? expense.receiptName ?? null;
  expense.version += 1;
  expense.updatedAt = nowIso();
  trip.updatedAt = expense.updatedAt;

  const changes: ExpenseAuditChange[] = [];
  const cur = trip.baseCurrency;
  const add = (field: string, from: string, to: string) => {
    if (from !== to) changes.push({ field, from, to });
  };
  add("title", prev.title, expense.title);
  add("amount", formatMoney(prev.amountMinor, cur), formatMoney(expense.amountMinor, cur));
  add("category", prev.categoryName, expense.categoryName);
  add("split method", prev.splitMethod, expense.splitMethod);
  add("paid by", describeAllocations(prev.payers, members, cur), describeAllocations(expense.payers, members, cur));
  add("split between", describeAllocations(prev.splits, members, cur), describeAllocations(expense.splits, members, cur));
  add("notes", prev.notes, expense.notes);
  add("date", prev.date, expense.date);
  add("visibility", prev.isPrivate ? "private" : "shared", expense.isPrivate ? "private" : "shared");
  add("tax", formatMoney(prev.taxMinor, cur), formatMoney(expense.taxMinor ?? 0, cur));
  add("tip", formatMoney(prev.tipMinor, cur), formatMoney(expense.tipMinor ?? 0, cur));
  add("discount", formatMoney(prev.discountMinor, cur), formatMoney(expense.discountMinor ?? 0, cur));
  add(
    "items",
    (prev.items ?? []).map((i) => `${i.name} ${formatMoney(i.amountMinor, cur)}`).join(", "),
    (expense.items ?? []).map((i) => `${i.name} ${formatMoney(i.amountMinor, cur)}`).join(", "),
  );
  add("receipt", prev.receiptName ?? "", expense.receiptName ?? "");
  recordExpenseAudit(db, expense, "updated", currentMember.id, changes, { reason: input.editReason, at: expense.updatedAt });

  if (!isPrivate) {
    const delta =
      before.amountMinor !== expense.amountMinor
        ? ` (${formatMoney(before.amountMinor, trip.baseCurrency)} → ${formatMoney(expense.amountMinor, trip.baseCurrency)})`
        : "";
    addActivity(db, trip.id, "expense_updated", currentMember.id, `edited ${expense.categoryEmoji} ${expense.title}${delta}`, "✏️");
    notifyUsers(
      db,
      tripUserIds(db, trip.id, currentMember.id),
      "Expense edited",
      `${currentMember.displayName} edited ${expense.title}`,
      "✏️",
      trip.id,
    );
  }
  return expense;
}

export function deleteExpenseRecord(
  db: DbShape,
  trip: TripRecord,
  currentMember: TripMemberRecord,
  expense: ExpenseRecord,
): void {
  if (!canEditExpense(trip, currentMember, expense)) {
    throw new ApiError("FORBIDDEN", "You cannot delete this expense.", 403);
  }
  expense.deletedAt = nowIso();
  expense.updatedAt = expense.deletedAt;
  trip.updatedAt = expense.deletedAt;
  recordExpenseAudit(db, expense, "deleted", currentMember.id, [
    { field: "expense", from: `${expense.title} ${formatMoney(expense.amountMinor, trip.baseCurrency)}`, to: "Deleted" },
  ], { at: expense.deletedAt });
  if (!expense.isPrivate) {
    addActivity(db, trip.id, "expense_deleted", currentMember.id, `deleted ${expense.categoryEmoji} ${expense.title}`, "🗑️");
  }
}
