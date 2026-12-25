import "server-only";
import { newId, nowIso } from "@/lib/store";
import { computeBalances } from "@/lib/calculations/balance-engine";
import { ACHIEVEMENTS, evaluateAchievements, type AchievementStats } from "@/lib/achievements";
import type { DbShape, TripMemberRecord } from "@/types";

export function awardXp(db: DbShape, userId: string, key: string, amount: number): boolean {
  if (db.xpEvents.some((e) => e.userId === userId && e.key === key)) return false;
  const user = db.users.find((u) => u.id === userId);
  if (!user) return false;
  db.xpEvents.push({ id: newId(), userId, key, amount, createdAt: nowIso() });
  user.xp += amount;
  return true;
}

function memberIdsForUser(db: DbShape, userId: string): Set<string> {
  return new Set(db.members.filter((m) => m.userId === userId).map((m) => m.id));
}

export function computeStats(db: DbShape, userId: string): AchievementStats {
  const memberIds = memberIdsForUser(db, userId);
  const memberships = db.members.filter((m) => m.userId === userId && m.status === "active");
  const tripIds = [...new Set(memberships.map((m) => m.tripId))];
  const trips = db.trips.filter((t) => tripIds.includes(t.id));
  const expenses = db.expenses.filter((e) => !e.deletedAt);
  const myExpenses = expenses.filter((e) => memberIds.has(e.createdByMemberId));
  const myGames = db.games.filter((g) => memberIds.has(g.winnerMemberId));

  let underBudgetFinishedTrip = false;
  let fullySettledTrip = false;
  let zeroBalanceInFinishedTrip = false;
  for (const trip of trips) {
    const tripMembers = db.members.filter((m) => m.tripId === trip.id);
    const tripExpenses = expenses.filter((e) => e.tripId === trip.id);
    const tripSettlements = db.settlements.filter((s) => s.tripId === trip.id);
    const summary = computeBalances(
      tripMembers.map((m) => m.id),
      tripExpenses,
      tripSettlements,
    );
    const finished = trip.status === "completed" || trip.status === "settled";
    const allSettled = summary.balances.every((b) => b.netMinor === 0);
    if (finished && trip.budgetMinor > 0 && summary.totalExpensesMinor <= trip.budgetMinor) underBudgetFinishedTrip = true;
    if (summary.totalExpensesMinor > 0 && allSettled) fullySettledTrip = true;
    const mine = tripMembers.find((m) => m.userId === userId);
    if (finished && mine && summary.byId[mine.id]?.netMinor === 0) zeroBalanceInFinishedTrip = true;
  }

  // Fastest confirmation of a request by this user.
  let fastest: number | null = null;
  for (const s of db.settlements) {
    if (s.status !== "confirmed" || !s.confirmedAt) continue;
    const receiver = db.members.find((m) => m.id === s.toMemberId);
    if (!receiver || receiver.userId !== userId) continue;
    const secs = Math.max(0, Math.round((new Date(s.confirmedAt).getTime() - new Date(s.createdAt).getTime()) / 1000));
    if (fastest === null || secs < fastest) fastest = secs;
  }

  // Longest streak of consecutive days with an expense recorded by this user.
  const days = [...new Set(myExpenses.map((e) => e.date.slice(0, 10)))].sort();
  let longest = 0;
  let streak = 0;
  let prev: number | null = null;
  for (const d of days) {
    const t = new Date(`${d}T00:00:00Z`).getTime();
    if (prev !== null && t - prev === 86_400_000) streak += 1;
    else streak = 1;
    longest = Math.max(longest, streak);
    prev = t;
  }

  const ownedTrips = db.trips.filter((t) => t.ownerId === userId);
  const maxMembersInOwnedTrip = ownedTrips.reduce((max, t) => {
    const active = db.members.filter((m) => m.tripId === t.id && m.status === "active").length;
    return Math.max(max, active);
  }, 0);

  const paidForShared = expenses.some(
    (e) => !e.isPrivate && e.payers.some((p) => p.memberId && memberIds.has(p.memberId)),
  );

  const groups = new Map<string, number>();
  for (const trip of trips) {
    if (trip.status !== "settled") continue;
    const key = db.members
      .filter((m) => m.tripId === trip.id)
      .map((m) => m.displayName.trim().toLowerCase())
      .sort()
      .join("|");
    groups.set(key, (groups.get(key) ?? 0) + 1);
  }
  const friendshipGroupTrips = Math.max(0, ...groups.values());

  return {
    trips: tripIds.length,
    ownedTrips: ownedTrips.length,
    expensesByUser: myExpenses.length,
    receiptsUploaded: myExpenses.filter((e) => Boolean(e.receiptName)).length,
    settlementsConfirmedByUser: db.settlements.filter((s) => {
      if (s.status !== "confirmed" || !s.confirmedAt) return false;
      const receiver = db.members.find((m) => m.id === s.toMemberId);
      return receiver?.userId === userId;
    }).length,
    paidForShared,
    maxMembersInOwnedTrip,
    itemwiseSplits: myExpenses.filter((e) => e.splitMethod === "itemwise").length,
    gamesWon: myGames.length,
    underBudgetFinishedTrip,
    fullySettledTrip,
    zeroBalanceInFinishedTrip,
    fastestConfirmationSeconds: fastest,
    longestExpenseStreak: longest,
    reportsDownloaded: 0,
    friendshipGroupTrips,
  };
}

export function refreshAchievements(db: DbShape, userId: string): string[] {
  const stats = computeStats(db, userId);
  const earned = evaluateAchievements(stats);
  const existing = new Set(db.achievements.filter((a) => a.userId === userId).map((a) => a.code));
  const newlyUnlocked: string[] = [];
  for (const code of earned) {
    if (existing.has(code)) continue;
    const def = ACHIEVEMENTS.find((a) => a.code === code);
    if (!def) continue;
    db.achievements.push({ userId, code, tripId: null, unlockedAt: nowIso() });
    awardXp(db, userId, `achievement:${code}`, def.xp);
    db.notifications.push({
      id: newId(),
      userId,
      tripId: null,
      title: `Achievement unlocked: ${def.name}`,
      message: `${def.description} +${def.xp} XP`,
      emoji: def.icon,
      isRead: false,
      createdAt: nowIso(),
    });
    newlyUnlocked.push(code);
  }
  return newlyUnlocked;
}

export function actorMember(db: DbShape, tripId: string, userId: string): TripMemberRecord | undefined {
  return db.members.find((m) => m.tripId === tripId && m.userId === userId);
}
