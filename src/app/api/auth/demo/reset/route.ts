import { ApiError, handleApiError, ok } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { seedDemoData } from "@/lib/demo-seed";
import { withDbAsync } from "@/lib/store";

export async function POST() {
  try {
    const user = await requireUser();
    if (!user.isDemo) throw new ApiError("FORBIDDEN", "Demo data can only be reset in demo mode.", 403);
    await withDbAsync(user.id, (db) => {
      const tripIds = new Set(db.trips.filter((t) => t.ownerId === user.id).map((t) => t.id));
      db.trips = db.trips.filter((t) => !tripIds.has(t.id));
      db.members = db.members.filter((m) => !tripIds.has(m.tripId));
      db.expenses = db.expenses.filter((e) => !tripIds.has(e.tripId));
      db.settlements = db.settlements.filter((s) => !tripIds.has(s.tripId));
      db.activities = db.activities.filter((a) => !tripIds.has(a.tripId));
      db.games = db.games.filter((g) => !tripIds.has(g.tripId));
      db.reminders = db.reminders.filter((r) => !tripIds.has(r.tripId));
      db.notifications = db.notifications.filter((n) => n.userId !== user.id);
      db.achievements = db.achievements.filter((a) => a.userId !== user.id);
      db.xpEvents = db.xpEvents.filter((x) => x.userId !== user.id);
      const dbUser = db.users.find((u) => u.id === user.id);
      if (dbUser) dbUser.xp = 0;
      seedDemoData(db, dbUser ?? user);
    });
    return ok({ reset: true }, "Demo data reset. Fresh chaos unlocked.");
  } catch (err) {
    return handleApiError(err);
  }
}
