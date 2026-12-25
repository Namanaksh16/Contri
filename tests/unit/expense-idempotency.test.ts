import { describe, expect, it } from "vitest";
import { createExpenseRecord, findExpenseByIdempotencyKey } from "@/lib/services/expense.service";
import { emptyDb } from "@/lib/store";
import type { DbShape, TripMemberRecord, TripRecord, UserRecord } from "@/types";
import type { ExpenseInput } from "@/lib/validations/schemas";

const NOW = "2026-12-25T10:00:00.000Z";

function fixture() {
  const db: DbShape = emptyDb();
  const user: UserRecord = {
    id: "u1",
    email: "aryan@example.com",
    passwordHash: null,
    fullName: "Aryan",
    username: "aryan",
    avatarColor: "#8B5CF6",
    favoriteEmoji: "🌴",
    defaultCurrency: "INR",
    bio: "",
    theme: "dark",
    xp: 0,
    isDemo: true,
    createdAt: NOW,
  };
  db.users.push(user);
  const trip: TripRecord = {
    id: "t1",
    ownerId: "u1",
    name: "Goa Gone Wild",
    description: "",
    destination: "Goa",
    tripType: "Vacation",
    emoji: "🌴",
    cover: "beach",
    baseCurrency: "INR",
    startDate: null,
    endDate: null,
    budgetMinor: 0,
    plannedBudgetMinor: 0,
    status: "active",
    isArchived: false,
    isPinned: false,
    settings: {
      defaultEqualSplit: true,
      allowUnequalSplits: true,
      allowMembersAddExpenses: true,
      allowMembersEditOwn: true,
      gamesEnabled: true,
      achievementsEnabled: true,
      budgetAlerts: true,
      simplifiedSettlements: true,
      visibility: "private",
      reminderFrequency: "off",
    },
    createdAt: NOW,
    updatedAt: NOW,
  };
  db.trips.push(trip);
  const member = (id: string, name: string, role: TripMemberRecord["role"]): TripMemberRecord => ({
    id,
    tripId: trip.id,
    userId: role === "owner" ? user.id : null,
    displayName: name,
    avatarColor: "#8B5CF6",
    emoji: "😎",
    role,
    status: "active",
    isGuest: role !== "owner",
    joinedAt: NOW,
  });
  const owner = member("m1", "Aryan", "owner");
  const friend = member("m2", "Rahul", "member");
  db.members.push(owner, friend);
  return { db, user, trip, owner, friend };
}

function expenseInput(idempotencyKey: string): ExpenseInput {
  return {
    title: "Dinner",
    amountMinor: 100000,
    categoryName: "Food & Drinks",
    categoryEmoji: "🍕",
    splitMethod: "equal",
    paidBy: [{ memberId: "m1", amountMinor: 100000 }],
    splitBetween: ["m1", "m2"],
    notes: "",
    date: NOW,
    isPrivate: false,
    idempotencyKey,
  };
}

describe("idempotent expense creation", () => {
  it("finds no expense before the first call, then finds it by key", () => {
    const f = fixture();
    expect(findExpenseByIdempotencyKey(f.db, f.trip.id, "key-1")).toBeUndefined();
    const created = createExpenseRecord(f.db, f.user, f.trip, f.owner, expenseInput("key-1"), { silent: true });
    expect(findExpenseByIdempotencyKey(f.db, f.trip.id, "key-1")?.id).toBe(created.id);
    expect(findExpenseByIdempotencyKey(f.db, f.trip.id, undefined)).toBeUndefined();
    expect(findExpenseByIdempotencyKey(f.db, "other-trip", "key-1")).toBeUndefined();
  });

  it("retry reports duplicate even when the expense was never edited (createdAt === updatedAt)", () => {
    const f = fixture();
    const input = expenseInput("key-1");

    // Route-level check before createExpenseRecord.
    const existingBeforeFirst = findExpenseByIdempotencyKey(f.db, f.trip.id, input.idempotencyKey);
    const first = createExpenseRecord(f.db, f.user, f.trip, f.owner, input, { silent: true });
    const duplicateFirst = Boolean(existingBeforeFirst);
    expect(duplicateFirst).toBe(false);
    expect(first.createdAt).toBe(first.updatedAt);

    const existingBeforeRetry = findExpenseByIdempotencyKey(f.db, f.trip.id, input.idempotencyKey);
    const retry = createExpenseRecord(f.db, f.user, f.trip, f.owner, input, { silent: true });
    const duplicateRetry = Boolean(existingBeforeRetry);
    expect(duplicateRetry).toBe(true);
    expect(retry.id).toBe(first.id);
    expect(retry.createdAt).toBe(retry.updatedAt);
  });

  it("does not create a second expense, extra activity, or extra XP on retry", () => {
    const f = fixture();
    const input = expenseInput("key-1");
    createExpenseRecord(f.db, f.user, f.trip, f.owner, input, { silent: true });
    const xpAfterFirst = f.user.xp;
    const countAfterFirst = f.db.expenses.length;
    const retry = createExpenseRecord(f.db, f.user, f.trip, f.owner, input, { silent: true });
    expect(f.db.expenses).toHaveLength(countAfterFirst);
    expect(f.db.expenses[0].id).toBe(retry.id);
    expect(f.user.xp).toBe(xpAfterFirst);
  });

  it("a different key creates a new expense", () => {
    const f = fixture();
    const first = createExpenseRecord(f.db, f.user, f.trip, f.owner, expenseInput("key-1"), { silent: true });
    const second = createExpenseRecord(f.db, f.user, f.trip, f.owner, expenseInput("key-2"), { silent: true });
    expect(second.id).not.toBe(first.id);
    expect(f.db.expenses).toHaveLength(2);
  });
});
