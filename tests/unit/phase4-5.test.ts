import { describe, expect, it } from "vitest";
import { parseQuickContri, parseWhatsAppImport } from "@/lib/quick-contri/parser";
import { createExpenseRecord, updateExpenseRecord, deleteExpenseRecord, previewExpense } from "@/lib/services/expense.service";
import {
  createDispute,
  explainMemberBalance,
  findPossibleDuplicates,
  listExpenseAudits,
  replyToDispute,
  resolveDispute,
  suggestPayerForExpense,
} from "@/lib/services/expense-extras.service";
import { getTripDetail } from "@/lib/services/trip.service";
import { answerTripQuestion } from "@/lib/ask-contri";
import { emptyDb } from "@/lib/store";
import type { DbShape, SettlementRecord, TripMemberRecord, TripRecord, UserRecord } from "@/types";
import type { ExpenseInput } from "@/lib/validations/schemas";

const NOW = "2026-12-25T10:00:00.000Z";

const MEMBERS = [
  { id: "m1", name: "Aryan Sharma" },
  { id: "m2", name: "Rahul Verma" },
  { id: "m3", name: "Priya Singh" },
  { id: "m4", name: "Rohan Mehta" },
];
const ALL_IDS = MEMBERS.map((m) => m.id);

function fixture() {
  const db: DbShape = emptyDb();
  const user: UserRecord = {
    id: "u1",
    email: "aryan@example.com",
    passwordHash: null,
    fullName: "Aryan",
    username: "aryan",
    avatarColor: "#164B36",
    favoriteEmoji: "🌴",
    defaultCurrency: "INR",
    bio: "",
    theme: "light",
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
    startDate: "2026-12-20",
    endDate: "2026-12-26",
    budgetMinor: 500000,
    plannedBudgetMinor: 500000,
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
    avatarColor: "#164B36",
    emoji: "😎",
    role,
    status: "active",
    isGuest: role !== "owner",
    joinedAt: NOW,
  });
  const owner = member("m1", "Aryan", "owner");
  const rahul = member("m2", "Rahul", "member");
  const priya = member("m3", "Priya", "member");
  db.members.push(owner, rahul, priya);
  return { db, user, trip, owner, rahul, priya };
}

function input(overrides: Partial<ExpenseInput> = {}): ExpenseInput {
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
    idempotencyKey: crypto.randomUUID(),
    ...overrides,
  };
}

describe("Quick Contri 2.0", () => {
  it("handles multiple payers with 'each' as per-person amounts", () => {
    const res = parseQuickContri("Rahul aur Priya ne 1000 each diye", MEMBERS, "m1", ALL_IDS, { now: new Date(NOW) });
    expect(res.amountMinor).toBe(200000);
    expect(res.paidEach).toBe(true);
    expect(res.payerIds).toEqual(["m2", "m3"]);
    expect(res.payerAllocations).toEqual([
      { memberId: "m2", amountMinor: 100000 },
      { memberId: "m3", amountMinor: 100000 },
    ]);
  });

  it("splits a shared payment equally between payers without 'each'", () => {
    const res = parseQuickContri("Hotel 8000 paid by Aryan and Rahul equally.", MEMBERS, "m1", ALL_IDS, { now: new Date(NOW) });
    expect(res.amountMinor).toBe(800000);
    expect(res.payerAllocations).toEqual([
      { memberId: "m1", amountMinor: 400000 },
      { memberId: "m2", amountMinor: 400000 },
    ]);
  });

  it("parses relative dates such as yesterday and N days ago", () => {
    const now = new Date("2026-12-25T10:00:00.000Z");
    const y = parseQuickContri("Yesterday Naman paid 4500 for the hotel", [...MEMBERS, { id: "m5", name: "Naman Telawane" }], "m1", [...ALL_IDS, "m5"], { now });
    expect(y.amountMinor).toBe(450000);
    expect(y.categoryName).toBe("Accommodation");
    expect(y.payerIds).toEqual(["m5"]);
    expect(y.date.slice(0, 10)).toBe("2026-12-24");
    // No participants were named, so Contri defaults to everyone and lowers confidence.
    expect(y.confidence).toBe("medium");
    expect(y.unresolved).toContain("participants");

    const ago = parseQuickContri("3 days ago Rahul paid 300 for cab for everyone", MEMBERS, "m1", ALL_IDS, { now });
    expect(ago.date.slice(0, 10)).toBe("2026-12-22");

    const kal = parseQuickContri("Kal Priya paid 200 for snacks for everyone", MEMBERS, "m1", ALL_IDS, { now });
    expect(kal.warnings.some((w) => w.includes("Kal"))).toBe(true);
  });

  it("supports selected participants like '500 cab only for me and Rahul'", () => {
    const res = parseQuickContri("500 cab only for me and Rahul", MEMBERS, "m1", ALL_IDS, { now: new Date(NOW) });
    expect(res.amountMinor).toBe(50000);
    expect(res.categoryName).toBe("Transportation");
    expect(res.participantIds).toEqual(["m1", "m2"]);
    expect(res.splitScope).toBe("listed");
    // No payer in the sentence: reported, never guessed.
    expect(res.payerIds).toEqual([]);
    expect(res.unresolved).toContain("payer");
    expect(res.confidence).toBe("low");
  });

  it("warns about ambiguous first names instead of guessing", () => {
    const dupes = [
      { id: "a", name: "Rahul Verma" },
      { id: "b", name: "Rahul Sharma" },
      { id: "c", name: "Priya Singh" },
    ];
    const res = parseQuickContri("Rahul paid 500 for cab for everyone", dupes, "c", ["a", "b", "c"], { now: new Date(NOW) });
    expect(res.payerIds).toEqual([]);
    expect(res.ambiguousNames).toContain("rahul");
    expect(res.warnings.some((w) => w.toLowerCase().includes("more than one member"))).toBe(true);

    // A full name resolves the ambiguity.
    const exact = parseQuickContri("Rahul Verma paid 500 for cab for everyone", dupes, "c", ["a", "b", "c"], { now: new Date(NOW) });
    expect(exact.payerIds).toEqual(["a"]);
    expect(exact.ambiguousNames).toEqual([]);
  });

  it("reports missing information with a low confidence and unresolved fields", () => {
    const res = parseQuickContri("paid for pizza", MEMBERS, "m1", ALL_IDS, { now: new Date(NOW) });
    expect(res.amountMinor).toBeNull();
    expect(res.unresolved).toContain("amount");
    expect(res.unresolved).toContain("payer");
    expect(res.confidence).toBe("low");
  });

  it("imports pasted chat messages as separate drafts without saving", () => {
    const chat = [
      "[12/01/26, 9:15 pm] Rahul: Paid 1200 for dinner for everyone",
      "[12/01/26, 9:16 pm] Priya: I paid 400 for cab between me and Aryan",
      "random message without money",
      "Rahul: Paid 1200 for dinner for everyone",
    ].join("\n");
    const drafts = parseWhatsAppImport(chat, MEMBERS, "m1", ALL_IDS, { now: new Date(NOW) });
    expect(drafts).toHaveLength(2);
    expect(drafts[0].raw).toBe("Paid 1200 for dinner for everyone");
    expect(drafts[0].preview.amountMinor).toBe(120000);
    expect(drafts[1].preview.amountMinor).toBe(40000);
  });

  it("handles Hinglish sabme and except/excluding member exclusions", () => {
    const squad = [
      { id: "m1", name: "Naman" },
      { id: "m2", name: "Lakshya" },
      { id: "m3", name: "Naksh Telawane" },
      { id: "m4", name: "Niharika" },
    ];
    const parsed = parseQuickContri(
      "Lakshya ne 10000 bhare cab keliye voh sabme split karo except naksh telawane",
      squad,
      "m1",
      squad.map((m) => m.id),
      { now: new Date(NOW) },
    );
    expect(parsed.amountMinor).toBe(1000000);
    expect(parsed.payerIds).toEqual(["m2"]);
    expect(parsed.participantIds).toEqual(["m1", "m2", "m4"]);
    expect(parsed.splitScope).toBe("listed");
  });
});

describe("duplicate detection, audit history and balance explanation", () => {
  it("warns about a possible duplicate but does not block creation", () => {
    const f = fixture();
    createExpenseRecord(f.db, f.user, f.trip, f.owner, input({ idempotencyKey: "k1" }), { silent: true });
    const dup = findPossibleDuplicates(f.db, f.trip.id, {
      title: "dinner!",
      amountMinor: 100000,
      paidBy: [{ memberId: "m1", amountMinor: 100000 }],
      date: NOW,
    });
    expect(dup?.title).toBe("Dinner");
    expect(dup?.reason).toContain("Same amount");

    // Same amount but different payer set is not flagged.
    expect(
      findPossibleDuplicates(f.db, f.trip.id, {
        title: "Dinner",
        amountMinor: 100000,
        paidBy: [{ memberId: "m2", amountMinor: 100000 }],
        date: NOW,
      }),
    ).toBeNull();

    // Preview returns the warning candidate.
    const preview = previewExpense(f.db, f.trip, f.owner, input({ idempotencyKey: "k2" }));
    expect(preview.duplicateOf?.expenseId).toBe(f.db.expenses[0].id);

    // Creating again still works (warning, not rejection).
    createExpenseRecord(f.db, f.user, f.trip, f.owner, input({ idempotencyKey: "k3" }), { silent: true });
    expect(f.db.expenses).toHaveLength(2);
  });

  it("records created, updated and deleted audit entries with amounts, actor and reason", () => {
    const f = fixture();
    const created = createExpenseRecord(f.db, f.user, f.trip, f.owner, input({ idempotencyKey: "k1" }), { silent: true });
    updateExpenseRecord(f.db, f.user, f.trip, f.owner, created, input({
      amountMinor: 150000,
      paidBy: [{ memberId: "m1", amountMinor: 150000 }],
      title: "Dinner at beach",
      editReason: "Added starters",
      idempotencyKey: "k1",
    }));
    deleteExpenseRecord(f.db, f.trip, f.owner, created);

    const audits = listExpenseAudits(f.db, created.id);
    expect(audits.map((a) => a.action)).toEqual(["created", "updated", "deleted"]);
    const updated = audits[1];
    expect(updated.actorMemberId).toBe("m1");
    expect(updated.reason).toBe("Added starters");
    expect(updated.changes.find((c) => c.field === "amount")).toEqual({ field: "amount", from: "₹1,000", to: "₹1,500" });
    expect(updated.changes.find((c) => c.field === "title")?.to).toBe("Dinner at beach");
    // Balance-affecting version was incremented.
    expect(created.version).toBe(2);
  });

  it("explains a balance with expense shares, paid amounts, confirmed settlements and pending separately", () => {
    const f = fixture();
    createExpenseRecord(f.db, f.user, f.trip, f.owner, input({ idempotencyKey: "k1" }), { silent: true });

    const pending: SettlementRecord = {
      id: "s1",
      tripId: f.trip.id,
      fromMemberId: "m2",
      toMemberId: "m1",
      amountMinor: 50000,
      currency: "INR",
      method: "upi",
      reference: "",
      status: "pending",
      recordedByMemberId: "m2",
      confirmedAt: null,
      rejectedAt: null,
      createdAt: NOW,
    };
    f.db.settlements.push(pending);

    const before = explainMemberBalance(f.db, f.trip, f.owner);
    expect(before.paidMinor).toBe(100000);
    expect(before.shareMinor).toBe(50000);
    expect(before.expenseNetMinor).toBe(50000);
    expect(before.netMinor).toBe(50000); // pending never changes the confirmed balance
    expect(before.pendingReceived).toHaveLength(1);
    expect(before.pendingReceived[0].name).toBe("Rahul");
    expect(before.expenses).toHaveLength(1);
    expect(before.expenses[0].netMinor).toBe(50000);

    pending.status = "confirmed";
    pending.confirmedAt = NOW;
    const after = explainMemberBalance(f.db, f.trip, f.owner);
    expect(after.netMinor).toBe(0);
    expect(after.receivedMinor).toBe(50000);
    expect(after.settlementsReceived).toHaveLength(1);
    expect(after.pendingReceived).toHaveLength(0);

    // Trip detail carries the same explanation for the current member.
    const detail = getTripDetail(f.db, f.trip.id, f.user.id);
    expect(detail.myExplanation.netMinor).toBe(after.netMinor);
  });
});

describe("who should pay next and disputes", () => {
  it("recommends a payer from hypothetical balances and creates no records", () => {
    const f = fixture();
    createExpenseRecord(f.db, f.user, f.trip, f.owner, input({ idempotencyKey: "k1" }), { silent: true });
    const counts = { expenses: f.db.expenses.length, settlements: f.db.settlements.length, activities: f.db.activities.length };

    const suggestion = suggestPayerForExpense(f.db, f.trip, { amountMinor: 30000, participantIds: ["m1", "m2"] });
    expect(suggestion.amountMinor).toBe(30000);
    expect(suggestion.recommendedMemberId).toBe("m2");
    expect(suggestion.projections[0].planCount).toBe(1);
    expect(suggestion.note).toContain("no expense or payment was created");
    // Projection is deterministic: m2 pays 300, each share is 150.
    const m2 = suggestion.projections.find((p) => p.memberId === "m2")!;
    expect(m2.resultingBalances.find((b) => b.memberId === "m2")?.netMinor).toBe(-35000);
    expect(m2.resultingBalances.find((b) => b.memberId === "m1")?.netMinor).toBe(35000);
    expect(f.db.expenses.length).toBe(counts.expenses);
    expect(f.db.settlements.length).toBe(counts.settlements);
    expect(f.db.activities.length).toBe(counts.activities);
  });

  it("supports question, reply and resolve without changing any balance", () => {
    const f = fixture();
    const exp = createExpenseRecord(f.db, f.user, f.trip, f.owner, input({ idempotencyKey: "k1" }), { silent: true });
    const before = explainMemberBalance(f.db, f.trip, f.rahul).netMinor;

    const dispute = createDispute(f.db, f.trip, f.rahul, exp, { kind: "correction", message: "I did not eat the starter." });
    expect(dispute.status).toBe("open");
    replyToDispute(f.db, f.trip, f.owner, exp, dispute.id, "Checked the bill: starter was separate.");
    expect(dispute.replies).toHaveLength(1);

    // Another plain member cannot resolve someone else's dispute.
    expect(() => resolveDispute(f.db, f.trip, f.priya, exp, dispute.id, "")).toThrow();
    const resolved = resolveDispute(f.db, f.trip, f.owner, exp, dispute.id, "No change needed.");
    expect(resolved.status).toBe("resolved");
    expect(resolved.resolvedByMemberId).toBe("m1");
    expect(resolved.resolution).toBe("No change needed.");

    // Disputes never touch financial records.
    expect(f.db.expenses[0].amountMinor).toBe(100000);
    expect(explainMemberBalance(f.db, f.trip, f.rahul).netMinor).toBe(before);
  });
});

describe("Ask Contri", () => {
  function detailWithExpense() {
    const f = fixture();
    const exp = createExpenseRecord(f.db, f.user, f.trip, f.owner, input({ idempotencyKey: "k1" }), { silent: true });
    createExpenseRecord(
      f.db,
      f.user,
      f.trip,
      f.owner,
      input({
        idempotencyKey: "k2",
        title: "Cab",
        categoryName: "Transportation",
        categoryEmoji: "🚕",
        amountMinor: 50000,
        paidBy: [{ memberId: "m2", amountMinor: 50000 }],
        splitBetween: ["m1", "m2", "m3"],
        date: "2026-12-24T10:00:00.000Z",
      }),
      { silent: true },
    );
    return { f, exp, detail: getTripDetail(f.db, f.trip.id, f.user.id) };
  }

  it("answers category spending from real records", () => {
    const { detail } = detailWithExpense();
    const food = answerTripQuestion("How much did I spend on food?", detail);
    expect(food.kind).toBe("category");
    expect(food.answer).toContain("Food & Drinks");
    expect(food.answer).toContain("₹1,000");
    const cab = answerTripQuestion("How much did we spend on cab?", detail);
    expect(cab.answer).toContain("Transportation");
    expect(cab.answer).toContain("₹500");
  });

  it("answers who paid the most, biggest expense and budget questions", () => {
    const { detail } = detailWithExpense();
    expect(answerTripQuestion("Who paid the most?", detail).answer).toContain("Aryan paid the most: ₹1,000");
    expect(answerTripQuestion("What was our biggest expense?", detail).answer).toContain("Dinner");
    expect(answerTripQuestion("What was our biggest expense?", detail).answer).toContain("₹1,000");
    const budget = answerTripQuestion("How much budget remains?", detail);
    expect(budget.answer).toContain("₹3,500 remaining");
    expect(budget.answer).toContain("Recommended daily spending");
    const total = answerTripQuestion("What is the total spending of the trip?", detail);
    expect(total.answer).toContain("₹1,500");
  });

  it("answers affordability and 'why do I owe' deterministically", () => {
    const { f, detail } = detailWithExpense();
    // Rahul pays a ₹2,000 hotel bill for himself and Aryan, so Aryan now owes Rahul.
    createExpenseRecord(
      f.db,
      f.user,
      f.trip,
      f.owner,
      input({
        idempotencyKey: "k3",
        title: "Hotel",
        categoryName: "Accommodation",
        categoryEmoji: "🏨",
        amountMinor: 200000,
        paidBy: [{ memberId: "m2", amountMinor: 200000 }],
        splitBetween: ["m1", "m2"],
        date: "2026-12-23T10:00:00.000Z",
      }),
      { silent: true },
    );
    const updated = getTripDetail(f.db, f.trip.id, f.user.id);
    expect(detail.myNetMinor).toBe(33333);
    const yes = answerTripQuestion("Can we afford another ₹1000 dinner?", detail);
    expect(yes.answer).toMatch(/^Yes/);
    const no = answerTripQuestion("Can we afford another ₹9000 dinner?", detail);
    expect(no.answer).toMatch(/^Not within/);
    expect(no.answer).toContain("over");

    // Aryan's confirmed balance is now −₹666.67 and the plan sends money to Rahul.
    const why = answerTripQuestion("Why do I owe Rahul?", updated);
    expect(why.kind).toBe("why-owe");
    expect(why.answer).toContain("Your confirmed balance is −₹666.67");
    expect(why.answer).toContain("payment plan asks you to send ₹666.67 to Rahul");
  });
});
