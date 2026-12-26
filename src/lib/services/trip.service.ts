import "server-only";
import { ApiError } from "@/lib/api";
import { newId, nowIso } from "@/lib/store";
import { MEMBER_COLORS, AVATAR_EMOJIS, DEFAULT_SETTINGS } from "@/lib/constants/categories";
import { computeBalances, settlementProgress } from "@/lib/calculations/balance-engine";
import { buildSettlementPlan } from "@/lib/calculations/debt-simplifier";
import { budgetStatus } from "@/lib/calculations/budget-engine";
import type { DbShape, TripMemberRecord, TripRecord, UserRecord } from "@/types";
import type { TripDetail, TripSummary } from "@/types/api";
import type { TripCreateInput } from "@/lib/validations/schemas";
import { addActivity } from "./activity.service";
import { awardXp, refreshAchievements } from "./achievement.service";
import { explainMemberBalance } from "./expense-extras.service";

export function getTripAccess(db: DbShape, tripId: string, userId: string): { trip: TripRecord; member: TripMemberRecord } {
  const trip = db.trips.find((t) => t.id === tripId);
  if (!trip) throw new ApiError("NOT_FOUND", "Trip not found.", 404);
  const member = db.members.find((m) => m.tripId === tripId && m.userId === userId && m.status === "active");
  if (!member) throw new ApiError("FORBIDDEN", "You do not have access to this trip.", 403);
  return { trip, member };
}

export function requireManager(member: TripMemberRecord, message = "Only trip owners and admins can do this."): void {
  if (member.role !== "owner" && member.role !== "admin") {
    throw new ApiError("FORBIDDEN", message, 403);
  }
}

export function requireOwner(member: TripMemberRecord, message = "Only the trip owner can do this."): void {
  if (member.role !== "owner") throw new ApiError("FORBIDDEN", message, 403);
}

export function tripMembers(db: DbShape, tripId: string): TripMemberRecord[] {
  return db.members.filter((m) => m.tripId === tripId);
}

export function tripExpenses(db: DbShape, tripId: string) {
  return db.expenses.filter((e) => e.tripId === tripId && !e.deletedAt);
}

export function createTripRecord(db: DbShape, user: UserRecord, input: TripCreateInput, opts: { award?: boolean } = {}): TripRecord {
  const now = nowIso();
  const trip: TripRecord = {
    id: newId(),
    ownerId: user.id,
    name: input.name,
    description: input.description ?? "",
    destination: input.destination ?? "",
    tripType: input.tripType ?? "Vacation",
    emoji: input.emoji || "🌴",
    cover: input.cover || "beach",
    baseCurrency: input.baseCurrency || "INR",
    startDate: input.startDate || null,
    endDate: input.endDate || null,
    budgetMinor: input.budgetMinor ?? 0,
    plannedBudgetMinor: input.plannedBudgetMinor ?? input.budgetMinor ?? 0,
    status: "upcoming",
    isArchived: false,
    isPinned: false,
    settings: { ...DEFAULT_SETTINGS, ...(input.settings ?? {}) },
    createdAt: now,
    updatedAt: now,
  };
  db.trips.push(trip);

  const ownerMember: TripMemberRecord = {
    id: newId(),
    tripId: trip.id,
    userId: user.id,
    displayName: user.fullName,
    avatarColor: user.avatarColor,
    emoji: user.favoriteEmoji || "😎",
    role: "owner",
    status: "active",
    isGuest: false,
    joinedAt: now,
  };
  db.members.push(ownerMember);

  (input.members ?? []).forEach((m, idx) => {
    const name = m.displayName.trim();
    if (!name || db.members.some((x) => x.tripId === trip.id && x.displayName.toLowerCase() === name.toLowerCase())) return;
    db.members.push({
      id: newId(),
      tripId: trip.id,
      userId: null,
      displayName: name,
      avatarColor: m.avatarColor ?? MEMBER_COLORS[(idx + 1) % MEMBER_COLORS.length],
      emoji: m.emoji || AVATAR_EMOJIS[(idx + 2) % AVATAR_EMOJIS.length],
      role: "member",
      status: "active",
      isGuest: true,
      nickname: m.nickname,
      joinedAt: now,
    });
  });

  addActivity(db, trip.id, "trip_created", ownerMember.id, `created the trip "${trip.name}"`, "🎒", opts.award === false ? now : now);
  if (opts.award !== false) {
    awardXp(db, user.id, `trip-create:${trip.id}`, 20);
    refreshAchievements(db, user.id);
  }
  return trip;
}

export function addMemberRecord(
  db: DbShape,
  trip: TripRecord,
  input: { displayName: string; emoji?: string; avatarColor?: string; nickname?: string },
  actor: TripMemberRecord,
): TripMemberRecord {
  const activeCount = db.members.filter((m) => m.tripId === trip.id && m.status === "active").length;
  if (activeCount >= 50) throw new ApiError("MEMBER_LIMIT", "A trip can have up to 50 active members.", 422);
  const name = input.displayName.trim();
  if (db.members.some((m) => m.tripId === trip.id && m.status === "active" && m.displayName.toLowerCase() === name.toLowerCase())) {
    throw new ApiError("DUPLICATE_MEMBER", `${name} is already in this trip.`, 409);
  }
  const idx = activeCount;
  const member: TripMemberRecord = {
    id: newId(),
    tripId: trip.id,
    userId: null,
    displayName: name,
    avatarColor: input.avatarColor ?? MEMBER_COLORS[idx % MEMBER_COLORS.length],
    emoji: input.emoji || AVATAR_EMOJIS[idx % AVATAR_EMOJIS.length],
    role: "member",
    status: "active",
    isGuest: true,
    nickname: input.nickname,
    joinedAt: nowIso(),
  };
  db.members.push(member);
  addActivity(db, trip.id, "member_joined", actor.id, `added ${name} to the trip`, "🫂");
  trip.updatedAt = nowIso();
  return member;
}

export function getTripDetail(db: DbShape, tripId: string, userId: string): TripDetail {
  const { trip, member } = getTripAccess(db, tripId, userId);
  const rawMembers = db.members.filter((m) => m.tripId === tripId);
  const userUpiMap = new Map(db.users.map((u) => [u.id, u.upiId ?? null]));
  const members = rawMembers.map((m) => ({
    ...m,
    upiId: m.userId ? (userUpiMap.get(m.userId) ?? null) : null,
  }));
  const activeMembers = members.filter((m) => m.status === "active");
  const allExpenses = tripExpenses(db, tripId);
  const settlements = db.settlements
    .filter((s) => s.tripId === tripId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const activities = db.activities
    .filter((a) => a.tripId === tripId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 80);
  const games = db.games.filter((g) => g.tripId === tripId).sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const summary = computeBalances(
    members.map((m) => m.id),
    allExpenses,
    settlements,
  );
  const plan = buildSettlementPlan(
    summary.balances.map((b) => ({ memberId: b.memberId, netMinor: b.netMinor })),
    { useOptimal: trip.settings.simplifiedSettlements },
  );

  // Private expenses are visible only to their owner.
  const visibleExpenses = allExpenses
    .filter((e) => !e.isPrivate || e.personalMemberId === member.id)
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
  const personalSpendMinor = allExpenses
    .filter((e) => e.isPrivate && !e.isHidden && e.personalMemberId === member.id)
    .reduce((s, e) => s + e.amountMinor, 0);

  const mine = summary.byId[member.id];
  const hasPending = settlements.some((s) => s.status === "pending");

  return {
    trip,
    members,
    currentMemberId: member.id,
    role: member.role,
    expenses: visibleExpenses,
    settlements,
    activities,
    balances: summary.balances,
    plan,
    budget: budgetStatus(summary.totalExpensesMinor, trip.budgetMinor),
    progress: settlementProgress(summary),
    totalExpensesMinor: summary.totalExpensesMinor,
    myPaidMinor: mine?.paidMinor ?? 0,
    myShareMinor: mine?.shareMinor ?? 0,
    myNetMinor: mine?.netMinor ?? 0,
    myPendingMinor: mine?.pendingSentMinor ?? 0,
    personalSpendMinor,
    expenseCount: allExpenses.filter((e) => !e.isPrivate && !e.isHidden).length,
    games,
    pendingCount: hasPending ? settlements.filter((s) => s.status === "pending").length : 0,
    myExplanation: explainMemberBalance(db, trip, member),
  };
}

export function applyTripUpdate(
  db: DbShape,
  trip: TripRecord,
  input: Record<string, unknown>,
  actorMemberId: string | null,
): void {
  const fields = [
    "name", "destination", "description", "tripType", "emoji", "cover", "baseCurrency",
    "startDate", "endDate", "budgetMinor", "plannedBudgetMinor", "isPinned", "isArchived", "status",
  ] as const;
  for (const key of fields) {
    if (input[key] !== undefined) (trip as unknown as Record<string, unknown>)[key] = input[key];
  }
  if (input.settings && typeof input.settings === "object") {
    trip.settings = { ...trip.settings, ...(input.settings as Record<string, unknown>) } as TripRecord["settings"];
  }
  trip.updatedAt = nowIso();
  if (input.status === "completed" || input.status === "settled") {
    addActivity(db, trip.id, "trip_completed", actorMemberId, `marked the trip as ${input.status}`, "🏁");
  }
}

export function listTripSummaries(db: DbShape, userId: string): TripSummary[] {
  const memberships = db.members.filter((m) => m.userId === userId && m.status === "active");
  const summaries: TripSummary[] = [];
  for (const m of memberships) {
    const trip = db.trips.find((t) => t.id === m.tripId);
    if (!trip) continue;
    const members = db.members.filter((x) => x.tripId === trip.id);
    const expenses = tripExpenses(db, trip.id);
    const settlements = db.settlements.filter((s) => s.tripId === trip.id);
    const summary = computeBalances(
      members.map((x) => x.id),
      expenses,
      settlements,
    );
    const mine = summary.byId[m.id];
    summaries.push({
      trip,
      memberCount: members.filter((x) => x.status === "active").length,
      members: members
        .filter((x) => x.status === "active")
        .map((x) => ({ id: x.id, displayName: x.displayName, avatarColor: x.avatarColor, emoji: x.emoji })),
      totalMinor: summary.totalExpensesMinor,
      mySpendMinor: mine?.shareMinor ?? 0,
      myBalanceMinor: mine?.netMinor ?? 0,
      myPendingOutMinor: mine?.pendingSentMinor ?? 0,
      myPendingInMinor: mine?.pendingReceivedMinor ?? 0,
      pendingCount: settlements.filter((s) => s.status === "pending").length,
      progress: settlementProgress(summary),
      expenseCount: expenses.filter((e) => !e.isPrivate).length,
    });
  }
  return summaries.sort((a, b) => {
    if (a.trip.isPinned !== b.trip.isPinned) return a.trip.isPinned ? -1 : 1;
    return b.trip.updatedAt.localeCompare(a.trip.updatedAt);
  });
}
