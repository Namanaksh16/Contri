import { handleApiError, ok, parseBody } from "@/lib/api";
import { requireUser, sanitizeUser } from "@/lib/auth";
import { readDbAsync, withDbAsync } from "@/lib/store";
import { preferencesSchema } from "@/lib/validations/schemas";
import { computeStats } from "@/lib/services/achievement.service";
import { levelForXp } from "@/lib/constants/categories";
import { ApiError } from "@/lib/api";
import { computeBalances } from "@/lib/calculations/balance-engine";
import { listTripSummaries } from "@/lib/services/trip.service";

export async function GET() {
  try {
    const user = await requireUser();
    const db = await readDbAsync(user.id);
    const stats = computeStats(db, user.id);
    const unlocked = db.achievements.filter((a) => a.userId === user.id);
    const trips = listTripSummaries(db, user.id);

    // Personal financial totals per currency (never combined across currencies).
    const byCurrency: Record<string, { spendingMinor: number; settledMinor: number; paidMinor: number }> = {};
    for (const t of trips) {
      const cur = t.trip.baseCurrency;
      const bucket = byCurrency[cur] ?? { spendingMinor: 0, settledMinor: 0, paidMinor: 0 };
      const myMember = db.members.find((m) => m.tripId === t.trip.id && m.userId === user.id);
      if (myMember) {
        const summary = computeBalances(
          db.members.filter((m) => m.tripId === t.trip.id).map((m) => m.id),
          db.expenses.filter((e) => e.tripId === t.trip.id && !e.deletedAt),
          db.settlements.filter((s) => s.tripId === t.trip.id),
        );
        const b = summary.byId[myMember.id];
        bucket.spendingMinor += (b?.shareMinor ?? 0) + db.expenses.filter((e) => e.tripId === t.trip.id && e.isPrivate && e.personalMemberId === myMember.id).reduce((s, e) => s + e.amountMinor, 0);
        bucket.settledMinor += (b?.sentMinor ?? 0) + (b?.receivedMinor ?? 0);
        bucket.paidMinor += b?.paidMinor ?? 0;
      }
      byCurrency[cur] = bucket;
    }

    const expenseCategories = db.expenses.filter((e) => !e.deletedAt && db.members.some((m) => m.userId === user.id && m.id === e.createdByMemberId));
    const favMap = new Map<string, number>();
    for (const e of expenseCategories) favMap.set(e.categoryName, (favMap.get(e.categoryName) ?? 0) + 1);
    const favoriteCategory = [...favMap.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
    const destinations = db.trips.filter((t) => t.ownerId === user.id && t.destination).map((t) => t.destination);
    const destinationCount = new Map<string, number>();
    for (const d of destinations) destinationCount.set(d, (destinationCount.get(d) ?? 0) + 1);
    const favoriteDestination = [...destinationCount.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;

    return ok({
      user: { ...sanitizeUser(user), level: levelForXp(user.xp) },
      stats: {
        ...stats,
        achievementsUnlocked: unlocked.length,
        totalExpensesRecorded: expenseCategories.length,
        favoriteCategory,
        favoriteDestination,
        byCurrency,
        tripCount: trips.length,
        activeTripCount: trips.filter((t) => !t.trip.isArchived && t.trip.status === "active").length,
      },
      achievements: unlocked,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(req: Request) {
  try {
    const user = await requireUser();
    const input = preferencesSchema.parse(await parseBody(req));
    const updated = await withDbAsync(user.id, (db) => {
      const u = db.users.find((x) => x.id === user.id)!;
      if (input.username && input.username !== u.username) {
        if (db.users.some((x) => x.username === input.username && x.id !== u.id)) {
          throw new ApiError("USERNAME_TAKEN", "That username is taken.", 409);
        }
        u.username = input.username;
      }
      if (input.fullName !== undefined) u.fullName = input.fullName;
      if (input.bio !== undefined) u.bio = input.bio;
      if (input.favoriteEmoji !== undefined) u.favoriteEmoji = input.favoriteEmoji;
      if (input.defaultCurrency !== undefined) u.defaultCurrency = input.defaultCurrency;
      if (input.theme !== undefined) u.theme = input.theme;
      if (input.avatarColor !== undefined) u.avatarColor = input.avatarColor;
      if (input.upiId !== undefined) u.upiId = input.upiId ? input.upiId.trim() : null;
      // Keep linked member names in sync.
      for (const m of db.members.filter((x) => x.userId === u.id)) {
        if (input.fullName !== undefined) m.displayName = input.fullName;
        if (input.avatarColor !== undefined) m.avatarColor = input.avatarColor;
        if (input.favoriteEmoji !== undefined) m.emoji = input.favoriteEmoji;
      }
      return sanitizeUser(u);
    });
    return ok(updated, "Profile updated.");
  } catch (err) {
    return handleApiError(err);
  }
}
