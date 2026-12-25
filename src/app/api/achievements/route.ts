import { handleApiError, ok } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { readDbAsync } from "@/lib/store";
import { ACHIEVEMENTS } from "@/lib/achievements";
import { computeStats } from "@/lib/services/achievement.service";
import { levelForXp } from "@/lib/constants/categories";

export async function GET() {
  try {
    const user = await requireUser();
    const db = await readDbAsync(user.id);
    const unlocked = db.achievements.filter((a) => a.userId === user.id);
    const unlockedMap = new Map(unlocked.map((a) => [a.code, a]));
    const stats = computeStats(db, user.id);
    return ok({
      achievements: ACHIEVEMENTS.map((a) => ({
        ...a,
        name: a.secret && !unlockedMap.has(a.code) ? "???" : a.name,
        description: a.secret && !unlockedMap.has(a.code) ? "Keep exploring. Some badges reveal themselves." : a.description,
        unlocked: unlockedMap.has(a.code),
        unlockedAt: unlockedMap.get(a.code)?.unlockedAt ?? null,
      })),
      unlockedCount: unlocked.length,
      totalCount: ACHIEVEMENTS.length,
      xp: user.xp,
      level: levelForXp(user.xp),
      stats,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
