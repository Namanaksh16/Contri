import "server-only";
import { newId, nowIso } from "@/lib/store";
import { MEMBER_COLORS, AVATAR_EMOJIS, DEFAULT_SETTINGS } from "@/lib/constants/categories";
import { computeBalances } from "@/lib/calculations/balance-engine";
import { buildSettlementPlan } from "@/lib/calculations/debt-simplifier";
import { splitItemWise } from "@/lib/calculations/split-engine";
import { createUserRecord } from "@/lib/auth";
import type { DbShape, ExpenseRecord, SplitMethod, TripMemberRecord, TripRecord, UserRecord } from "@/types";
import { addActivity } from "@/lib/services/activity.service";
import { refreshAchievements } from "@/lib/services/achievement.service";

function dayIso(offsetDays: number, hour = 12, minute = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  d.setHours(hour, minute, 0, 0);
  return d.toISOString();
}

function dateOnly(offsetDays: number): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return d.toISOString().slice(0, 10);
}

function makeMember(
  db: DbShape,
  tripId: string,
  displayName: string,
  idx: number,
  userId: string | null,
  role: TripMemberRecord["role"],
  joinedAt: string,
): TripMemberRecord {
  const m: TripMemberRecord = {
    id: newId(),
    tripId,
    userId,
    displayName,
    avatarColor: MEMBER_COLORS[idx % MEMBER_COLORS.length],
    emoji: AVATAR_EMOJIS[idx % AVATAR_EMOJIS.length],
    role,
    status: "active",
    isGuest: userId === null,
    joinedAt,
  };
  db.members.push(m);
  return m;
}

function makeTrip(db: DbShape, userId: string, data: Partial<TripRecord> & { name: string }): TripRecord {
  const now = nowIso();
  const trip: TripRecord = {
    id: newId(),
    ownerId: userId,
    name: data.name,
    description: data.description ?? "",
    destination: data.destination ?? "",
    tripType: data.tripType ?? "Vacation",
    emoji: data.emoji ?? "🌴",
    cover: data.cover ?? "beach",
    baseCurrency: "INR",
    startDate: data.startDate ?? null,
    endDate: data.endDate ?? null,
    budgetMinor: data.budgetMinor ?? 0,
    plannedBudgetMinor: data.plannedBudgetMinor ?? data.budgetMinor ?? 0,
    status: data.status ?? "active",
    isArchived: false,
    isPinned: data.isPinned ?? false,
    settings: { ...DEFAULT_SETTINGS, ...(data.settings ?? {}) },
    createdAt: data.createdAt ?? now,
    updatedAt: data.updatedAt ?? now,
  };
  db.trips.push(trip);
  return trip;
}

interface SeedExpense {
  title: string;
  amountMinor: number;
  categoryName: string;
  categoryEmoji: string;
  payerName: string;
  payers?: { name: string; amountMinor: number }[];
  splitMethod?: SplitMethod;
  splitNames?: string[];
  exact?: { name: string; amountMinor: number }[];
  percentages?: { name: string; percent: number }[];
  shares?: { name: string; shares: number }[];
  items?: { name: string; amountMinor: number; memberNames: string[] }[];
  taxMinor?: number;
  discountMinor?: number;
  notes?: string;
  offsetDays: number;
  hour: number;
  receiptName?: string;
  isPrivate?: boolean;
}

function seedExpenses(
  db: DbShape,
  trip: TripRecord,
  byName: Record<string, TripMemberRecord>,
  list: SeedExpense[],
  opts: { silent?: boolean } = {},
): ExpenseRecord[] {
  const created: ExpenseRecord[] = [];
  for (const s of list) {
    const amountMinor = s.amountMinor;
    const payers = s.payers
      ? s.payers.map((p) => ({ memberId: byName[p.name].id, amountMinor: p.amountMinor }))
      : [{ memberId: byName[s.payerName].id, amountMinor }];
    let splits: { memberId: string; amountMinor: number }[];
    const method: SplitMethod = s.splitMethod ?? "equal";
    if (method === "exact") {
      splits = (s.exact ?? []).map((x) => ({ memberId: byName[x.name].id, amountMinor: x.amountMinor }));
    } else if (method === "percentage") {
      splits = (s.percentages ?? []).map((x) => ({
        memberId: byName[x.name].id,
        amountMinor: Math.floor((amountMinor * Math.round(x.percent * 100)) / 10000),
      }));
      const diff = amountMinor - splits.reduce((a, b) => a + b.amountMinor, 0);
      if (diff !== 0 && splits.length) splits[0].amountMinor += diff;
    } else if (method === "shares") {
      const totalShares = (s.shares ?? []).reduce((a, b) => a + b.shares, 0);
      splits = (s.shares ?? []).map((x) => ({
        memberId: byName[x.name].id,
        amountMinor: Math.floor((amountMinor * x.shares) / totalShares),
      }));
      const diff = amountMinor - splits.reduce((a, b) => a + b.amountMinor, 0);
      if (diff !== 0 && splits.length) splits[0].amountMinor += diff;
    } else if (method === "itemwise") {
      splits = splitItemWise({
        items: (s.items ?? []).map((it) => ({
          name: it.name,
          amountMinor: it.amountMinor,
          memberIds: it.memberNames.map((n) => byName[n].id),
        })),
        taxMinor: s.taxMinor ?? 0,
        discountMinor: s.discountMinor ?? 0,
        amountMinor,
      });
    } else {
      const names = s.splitNames ?? Object.keys(byName);
      const n = names.length;
      const base = Math.floor(amountMinor / n);
      let rem = amountMinor - base * n;
      splits = names.map((name) => {
        const extra = rem > 0 ? 1 : 0;
        if (rem > 0) rem--;
        return { memberId: byName[name].id, amountMinor: base + extra };
      });
    }
    // Fix any rounding drift on common splits so the sum is exact.
    const sum = splits.reduce((a, b) => a + b.amountMinor, 0);
    if (sum !== amountMinor && splits.length > 0) splits[0].amountMinor += amountMinor - sum;

    const creatorId = byName[s.payerName]?.id ?? payers[0]?.memberId;
    const creatorMember = db.members.find((m) => m.id === creatorId)!;
    const expense: ExpenseRecord = {
      id: newId(),
      tripId: trip.id,
      title: s.title,
      amountMinor,
      currency: trip.baseCurrency,
      categoryName: s.categoryName,
      categoryEmoji: s.categoryEmoji,
      splitMethod: method,
      payers,
      splits,
      items: s.items?.map((it) => ({ name: it.name, amountMinor: it.amountMinor, memberIds: it.memberNames.map((n) => byName[n].id) })),
      taxMinor: s.taxMinor,
      discountMinor: s.discountMinor,
      notes: s.notes ?? "",
      date: dayIso(s.offsetDays, s.hour),
      createdByMemberId: creatorMember.id,
      isPrivate: Boolean(s.isPrivate),
      personalMemberId: s.isPrivate ? creatorMember.id : null,
      receiptName: s.receiptName ?? null,
      version: 1,
      createdAt: dayIso(s.offsetDays, s.hour),
      updatedAt: dayIso(s.offsetDays, s.hour),
      deletedAt: null,
    };
    db.expenses.push(expense);
    created.push(expense);
    if (!opts.silent && !s.isPrivate) {
      addActivity(
        db,
        trip.id,
        "expense_added",
        creatorMember.id,
        `added ${expense.categoryEmoji} ${expense.title} — ₹${(amountMinor / 100).toLocaleString("en-IN")}`,
        expense.categoryEmoji,
        expense.createdAt,
      );
    }
  }
  return created;
}

export function seedDemoData(db: DbShape, demoUser: UserRecord): void {
  // ---------------- Trip 1: Goa Gone Wild (Active) ----------------
  const goa = makeTrip(db, demoUser.id, {
    name: "Goa Gone Wild 🌴",
    destination: "Goa",
    description: "Beach, sun and questionable financial decisions.",
    tripType: "Vacation",
    emoji: "🌴",
    cover: "beach",
    startDate: dateOnly(-2),
    endDate: dateOnly(2),
    budgetMinor: 5_000_000,
    plannedBudgetMinor: 5_000_000,
    status: "active",
    isPinned: true,
    createdAt: dayIso(-5),
    updatedAt: dayIso(0),
  });
  const goaMembers: TripMemberRecord[] = [];
  goaMembers.push(makeMember(db, goa.id, demoUser.fullName, 0, demoUser.id, "owner", dayIso(-5)));
  ["Rahul", "Ananya", "Rohan", "Priya"].forEach((name, i) =>
    goaMembers.push(makeMember(db, goa.id, name, i + 1, null, "member", dayIso(-4 + i))),
  );
  const g = Object.fromEntries(goaMembers.map((m) => [m.displayName, m]));
  addActivity(db, goa.id, "trip_created", g[demoUser.fullName].id, `created the trip "${goa.name}"`, "🎒", dayIso(-5));
  addActivity(db, goa.id, "member_joined", g[demoUser.fullName].id, "added Rahul, Ananya, Rohan and Priya to the trip", "🫂", dayIso(-4));
  seedExpenses(db, goa, g, [
    { title: "Beachside Resort", amountMinor: 1_500_000, categoryName: "Accommodation", categoryEmoji: "🏨", payerName: "Aryan", offsetDays: -2, hour: 10, receiptName: "resort-bill.pdf" },
    { title: "Train Tickets", amountMinor: 500_000, categoryName: "Train", categoryEmoji: "🚆", payerName: "Rahul", offsetDays: -2, hour: 7 },
    { title: "Dinner at Beach Cafe", amountMinor: 300_000, categoryName: "Food & Drinks", categoryEmoji: "🍕", payerName: "Priya", offsetDays: -1, hour: 20, receiptName: "beach-cafe.jpg" },
    { title: "Scooter Rentals", amountMinor: 200_000, categoryName: "Transportation", categoryEmoji: "🚕", payerName: "Rohan", offsetDays: -1, hour: 11 },
    { title: "Water Sports", amountMinor: 500_000, categoryName: "Entertainment", categoryEmoji: "🎮", payerName: "Aryan", offsetDays: 0, hour: 15 },
    { title: "Breakfast", amountMinor: 150_000, categoryName: "Cafe", categoryEmoji: "☕", payerName: "Ananya", offsetDays: -1, hour: 9 },
    { title: "Petrol", amountMinor: 100_000, categoryName: "Fuel", categoryEmoji: "⛽", payerName: "Rahul", offsetDays: 0, hour: 12 },
    { title: "Souvenirs", amountMinor: 250_000, categoryName: "Shopping", categoryEmoji: "🛍️", payerName: "Priya", offsetDays: 0, hour: 17 },
  ]);

  // ---------------- Trip 2: Manali Madness (Completed + Settled) ----------------
  const manali = makeTrip(db, demoUser.id, {
    name: "Manali Madness 🏔️",
    destination: "Manali",
    description: "Cold winds, warm friends and a wrap-up that actually settled.",
    tripType: "Vacation",
    emoji: "🏔️",
    cover: "mountains",
    startDate: dateOnly(-40),
    endDate: dateOnly(-34),
    budgetMinor: 9_000_000,
    plannedBudgetMinor: 9_000_000,
    status: "active",
    createdAt: dayIso(-45),
    updatedAt: dayIso(-10),
  });
  const manaliNames = [demoUser.fullName, "Rahul", "Ananya", "Rohan", "Priya", "Kabir"];
  const manaliMembers = manaliNames.map((name, i) =>
    makeMember(db, manali.id, name, i, i === 0 ? demoUser.id : null, i === 0 ? "owner" : "member", dayIso(-45)),
  );
  const mm = Object.fromEntries(manaliMembers.map((m) => [m.displayName, m]));
  addActivity(db, manali.id, "trip_created", mm[manaliNames[0]].id, `created the trip "${manali.name}"`, "🎒", dayIso(-45));
  seedExpenses(db, manali, mm, [
    { title: "Mountain Resort Stay", amountMinor: 1_800_000, categoryName: "Accommodation", categoryEmoji: "🏨", payerName: manaliNames[0], offsetDays: -40, hour: 12, receiptName: "resort.pdf" },
    { title: "Volvo Bus Tickets", amountMinor: 900_000, categoryName: "Transportation", categoryEmoji: "🚕", payerName: "Rahul", offsetDays: -40, hour: 8 },
    { title: "Snow Trek", amountMinor: 1_200_000, categoryName: "Entertainment", categoryEmoji: "🎮", payerName: "Rahul", offsetDays: -38, hour: 9 },
    { title: "Cafe Hop Lunch", amountMinor: 480_000, categoryName: "Food & Drinks", categoryEmoji: "🍕", payerName: "Ananya", offsetDays: -38, hour: 14 },
    { title: "Cab to Solang", amountMinor: 600_000, categoryName: "Transportation", categoryEmoji: "🚕", payerName: "Rohan", offsetDays: -37, hour: 10 },
    { title: "Dinner at Old Manali", amountMinor: 720_000, categoryName: "Food & Drinks", categoryEmoji: "🍕", payerName: "Priya", offsetDays: -36, hour: 20, receiptName: "dinner.jpg" },
    { title: "Shopping at Mall Road", amountMinor: 600_000, categoryName: "Shopping", categoryEmoji: "🛍️", payerName: "Rohan", offsetDays: -36, hour: 17 },
    { title: "Rafting", amountMinor: 900_000, categoryName: "Entertainment", categoryEmoji: "🎮", payerName: "Kabir", offsetDays: -35, hour: 11 },
    { title: "Petrol", amountMinor: 300_000, categoryName: "Fuel", categoryEmoji: "⛽", payerName: "Kabir", offsetDays: -35, hour: 16 },
    { title: "Departure Breakfast", amountMinor: 300_000, categoryName: "Cafe", categoryEmoji: "☕", payerName: "Priya", offsetDays: -34, hour: 9 },
  ]);
  // Settle Manali fully with confirmed settlements.
  const manaliSummary = computeBalances(
    manaliMembers.map((m) => m.id),
    db.expenses.filter((e) => e.tripId === manali.id),
    [],
  );
  const plan = buildSettlementPlan(manaliSummary.balances.map((b) => ({ memberId: b.memberId, netMinor: b.netMinor })));
  plan.transfers.forEach((t, i) => {
    db.settlements.push({
      id: newId(),
      tripId: manali.id,
      fromMemberId: t.fromMemberId,
      toMemberId: t.toMemberId,
      amountMinor: t.amountMinor,
      currency: "INR",
      method: i % 2 === 0 ? "upi" : "cash",
      reference: `MANALI-${1000 + i}`,
      status: "confirmed",
      recordedByMemberId: t.fromMemberId,
      confirmedAt: dayIso(-10, 11, i * 5),
      rejectedAt: null,
      createdAt: dayIso(-10, 10, i * 5),
    });
    const from = manaliMembers.find((m) => m.id === t.fromMemberId)!;
    const to = manaliMembers.find((m) => m.id === t.toMemberId)!;
    addActivity(db, manali.id, "payment_confirmed", to.id, `confirmed a payment of ₹${(t.amountMinor / 100).toLocaleString("en-IN")} from ${from.displayName} to ${to.displayName}`, "✅", dayIso(-10, 11, i * 5));
  });
  manali.status = "settled";
  addActivity(db, manali.id, "trip_settled", mm[manaliNames[0]].id, "Everyone is settled up! 🎉", "🎉", dayIso(-10, 12));
  db.games.push(
    { id: newId(), tripId: manali.id, gameType: "spin", title: "Spin the Squad", winnerMemberId: mm["Rahul"].id, detail: "Who chooses today's restaurant?", createdAt: dayIso(-37, 19) },
    { id: newId(), tripId: manali.id, gameType: "trivia", title: "Trip Trivia", winnerMemberId: mm["Ananya"].id, detail: "4 correct answers", createdAt: dayIso(-36, 21) },
    { id: newId(), tripId: manali.id, gameType: "guess", title: "Guess the Bill", winnerMemberId: mm[manaliNames[0]].id, detail: "Only ₹50 away!", createdAt: dayIso(-35, 22) },
  );

  // ---------------- Trip 3: The Broke Backpackers (Upcoming) ----------------
  const jaipur = makeTrip(db, demoUser.id, {
    name: "The Broke Backpackers 🎒",
    destination: "Jaipur",
    description: "Three days. Four friends. One very tight budget.",
    tripType: "College Trip",
    emoji: "🎒",
    cover: "city",
    startDate: dateOnly(7),
    endDate: dateOnly(9),
    budgetMinor: 2_000_000,
    plannedBudgetMinor: 2_000_000,
    status: "upcoming",
    createdAt: dayIso(-1),
    updatedAt: dayIso(-1),
  });
  ["Aryan", "Rahul", "Ananya", "Rohan"].forEach((name, i) => {
    makeMember(db, jaipur.id, name, i, i === 0 ? demoUser.id : null, i === 0 ? "owner" : "member", dayIso(-1));
  });
  addActivity(db, jaipur.id, "trip_created", db.members.find((m) => m.tripId === jaipur.id)!.id, `created the trip "${jaipur.name}"`, "🎒", dayIso(-1));

  // ---------------- Trip 4: Friday Night Dinner (Unequal, item-wise, multiple payers) ----------------
  const dinner = makeTrip(db, demoUser.id, {
    name: "Friday Night Dinner 🍕",
    description: "Item-wise splits, two payers and one unfinished settlement.",
    tripType: "Dinner",
    emoji: "🍕",
    cover: "dinner",
    startDate: dateOnly(0),
    endDate: dateOnly(0),
    budgetMinor: 500_000,
    plannedBudgetMinor: 500_000,
    status: "active",
    createdAt: dayIso(0, 19),
    updatedAt: dayIso(0, 22),
  });
  const dinnerNames = [demoUser.fullName, "Rahul", "Ananya", "Rohan", "Priya", "Kabir"];
  const dinnerMembers = dinnerNames.map((name, i) =>
    makeMember(db, dinner.id, name, i, i === 0 ? demoUser.id : null, i === 0 ? "owner" : "member", dayIso(0, 19)),
  );
  const dn = Object.fromEntries(dinnerMembers.map((m) => [m.displayName, m]));
  addActivity(db, dinner.id, "trip_created", dn[dinnerNames[0]].id, `created the trip "${dinner.name}"`, "🎒", dayIso(0, 19));
  seedExpenses(db, dinner, dn, [
    {
      title: "Domino's Feast",
      amountMinor: 185_000,
      categoryName: "Food & Drinks",
      categoryEmoji: "🍕",
      payerName: dinnerNames[0],
      payers: [
        { name: dinnerNames[0], amountMinor: 100_000 },
        { name: "Rahul", amountMinor: 85_000 },
      ],
      splitMethod: "itemwise",
      items: [
        { name: "Farmhouse Pizza", amountMinor: 59_900, memberNames: [dinnerNames[0], "Rahul"] },
        { name: "Peppy Paneer Pizza", amountMinor: 64_900, memberNames: [dinnerNames[0], "Ananya"] },
        { name: "Garlic Bread", amountMinor: 19_900, memberNames: ["Rahul", "Ananya"] },
        { name: "Cold Drinks", amountMinor: 25_000, memberNames: [dinnerNames[0], "Rahul", "Ananya"] },
        { name: "Taxes", amountMinor: 15_300, memberNames: [dinnerNames[0], "Rahul", "Ananya"] },
      ],
      notes: "Only Aryan, Rahul and Ananya were at Domino's.",
      offsetDays: 0,
      hour: 20,
      receiptName: "dominos-bill.jpg",
    },
    {
      title: "Late Night Ice Cream",
      amountMinor: 60_000,
      categoryName: "Food & Drinks",
      categoryEmoji: "🍕",
      payerName: "Priya",
      splitMethod: "percentage",
      percentages: [
        { name: "Priya", percent: 40 },
        { name: "Kabir", percent: 30 },
        { name: "Rohan", percent: 30 },
      ],
      offsetDays: 0,
      hour: 22,
    },
  ]);
  // Partial settlement: Rohan pays Aryan 200 awaiting confirmation, Priya pays Aryan 50 confirmed.
  const dinnerExpenses = db.expenses.filter((e) => e.tripId === dinner.id);
  const dinnerSummary = computeBalances(dinnerMembers.map((m) => m.id), dinnerExpenses, []);
  const dinnerPlan = buildSettlementPlan(dinnerSummary.balances.map((b) => ({ memberId: b.memberId, netMinor: b.netMinor }))).transfers;
  const firstT = dinnerPlan[0];
  if (firstT) {
    db.settlements.push({
      id: newId(),
      tripId: dinner.id,
      fromMemberId: firstT.fromMemberId,
      toMemberId: firstT.toMemberId,
      amountMinor: Math.min(20_000, firstT.amountMinor),
      currency: "INR",
      method: "upi",
      reference: "UPI-DINNER-01",
      status: "pending",
      recordedByMemberId: firstT.fromMemberId,
      confirmedAt: null,
      rejectedAt: null,
      createdAt: dayIso(0, 23),
    });
  }
  const secondT = dinnerPlan[1];
  if (secondT) {
    db.settlements.push({
      id: newId(),
      tripId: dinner.id,
      fromMemberId: secondT.fromMemberId,
      toMemberId: secondT.toMemberId,
      amountMinor: Math.min(5_000, secondT.amountMinor),
      currency: "INR",
      method: "cash",
      reference: "",
      status: "confirmed",
      recordedByMemberId: secondT.fromMemberId,
      confirmedAt: dayIso(-0, 23, 10),
      rejectedAt: null,
      createdAt: dayIso(0, 23, 5),
    });
    const from = dinnerMembers.find((m) => m.id === secondT.fromMemberId)!;
    const to = dinnerMembers.find((m) => m.id === secondT.toMemberId)!;
    addActivity(db, dinner.id, "payment_confirmed", to.id, `confirmed a payment of ₹${(Math.min(5_000, secondT.amountMinor) / 100).toLocaleString("en-IN")} from ${from.displayName} to ${to.displayName}`, "✅", dayIso(0, 23, 10));
  }

  // Seed a few notifications and games for the demo user.
  db.notifications.push(
    { id: newId(), userId: demoUser.id, tripId: goa.id, title: "New expense", message: "Priya added ₹2,500 for Souvenirs 🛍️", emoji: "🛍️", isRead: false, createdAt: dayIso(0, 17) },
    { id: newId(), userId: demoUser.id, tripId: dinner.id, title: "Payment confirmation needed", message: "A member recorded a payment to you. Confirm it when you receive it.", emoji: "✅", isRead: false, createdAt: dayIso(0, 23) },
  );

  refreshAchievements(db, demoUser.id);
}

export function createDemoUser(db: DbShape): { user: UserRecord; token?: string } {
  const suffix = Math.random().toString(36).slice(2, 8);
  const user = createUserRecord(db, {
    email: `demo-${suffix}@demo.contri.app`,
    fullName: "Aryan",
    username: `aryan_demo_${suffix}`,
    password: null,
    isDemo: true,
    favoriteEmoji: "😎",
  });
  user.bio = "Demo explorer. Bad decisions, clear accounts.";
  user.xp = 0;
  seedDemoData(db, user);
  return { user };
}
