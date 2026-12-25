import { ApiError, handleApiError, ok, parseBody } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { newId, nowIso, readDbAsync, withDbAsync } from "@/lib/store";
import { gameResultSchema } from "@/lib/validations/schemas";
import { getTripAccess } from "@/lib/services/trip.service";
import { addActivity, notifyUsers, tripUserIds } from "@/lib/services/activity.service";
import { awardXp, refreshAchievements } from "@/lib/services/achievement.service";
import type { GameResultRecord } from "@/types";

type Ctx = { params: Promise<{ tripId: string }> };

export async function GET(_req: Request, ctx: Ctx) {
  try {
    const user = await requireUser();
    const { tripId } = await ctx.params;
    const db = await readDbAsync(user.id);
    getTripAccess(db, tripId, user.id);
    const games = db.games.filter((g) => g.tripId === tripId).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const members = db.members.filter((m) => m.tripId === tripId);
    const leaderboard = members
      .map((m) => ({ memberId: m.id, name: m.displayName, emoji: m.emoji, color: m.avatarColor, wins: games.filter((g) => g.winnerMemberId === m.id).length }))
      .filter((r) => r.wins > 0)
      .sort((a, b) => b.wins - a.wins);
    return ok({ games, leaderboard });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: Request, ctx: Ctx) {
  try {
    const user = await requireUser();
    const { tripId } = await ctx.params;
    const input = gameResultSchema.parse(await parseBody(req));
    const game = await withDbAsync(user.id, (db) => {
      const { trip, member } = getTripAccess(db, tripId, user.id);
      if (!trip.settings.gamesEnabled) throw new ApiError("FORBIDDEN", "Games are turned off for this trip.", 403);
      const winner = db.members.find((m) => m.id === input.winnerMemberId && m.tripId === tripId && m.status === "active");
      if (!winner) throw new ApiError("INVALID_MEMBER", "Winner must be an active trip member.", 422);
      const record: GameResultRecord = {
        id: newId(),
        tripId,
        gameType: input.gameType,
        title: input.title,
        winnerMemberId: winner.id,
        detail: input.detail,
        createdAt: nowIso(),
      };
      db.games.push(record);
      addActivity(db, tripId, "game_won", winner.id, `won ${input.title} ${input.detail ? `(${input.detail})` : ""}`.trim(), "🎮");
      notifyUsers(db, tripUserIds(db, tripId, member.id), "Game result", `${winner.displayName} won ${input.title} in the Fun Zone. Game points never affect real balances.`, "🎮", tripId);
      if (winner.userId) {
        awardXp(db, winner.userId, `game-win:${record.id}`, 5);
        refreshAchievements(db, winner.userId);
      }
      return record;
    });
    return ok(game, "Game result saved. Game points stay separate from real money.", undefined, 201);
  } catch (err) {
    return handleApiError(err);
  }
}

