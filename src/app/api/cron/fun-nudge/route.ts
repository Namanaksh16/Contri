import crypto from "node:crypto";
import { ApiError, handleApiError, ok } from "@/lib/api";
import { FUN_NUDGE_MESSAGES, saveInAppNotifications, sendPushToUsers } from "@/lib/push";
import { purgeAllExpiredCaptures } from "@/lib/captures-store";
import { nowIso, readDb, withDb } from "@/lib/store";
import { isSupabaseEnabled } from "@/lib/supabase/config";
import type { PushPreferencesRecord } from "@/types";

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

function isAuthorizedCron(req: Request): boolean {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return false;
  const auth = req.headers.get("authorization") ?? "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  if (!token || token.length !== secret.length) return false;
  return crypto.timingSafeEqual(Buffer.from(token), Buffer.from(secret));
}

function getIstHour(): number {
  const now = new Date();
  const istMs = now.getTime() + 5.5 * 60 * 60 * 1000;
  return new Date(istMs).getUTCHours();
}

function pickMessageIndex(lastIndex: number | undefined): number {
  const len = FUN_NUDGE_MESSAGES.length;
  let idx = Math.floor(Math.random() * len);
  if (len > 1 && idx === lastIndex) {
    idx = (idx + 1) % len;
  }
  return idx;
}

export async function GET(req: Request) {
  try {
    if (!isAuthorizedCron(req)) {
      throw new ApiError("UNAUTHORIZED", "Invalid cron secret.", 401);
    }

    // Purge expired Quick Captures (including unopened ones) daily.
    await purgeAllExpiredCaptures().catch(() => 0);

    const istHour = getIstHour();
    if (istHour < 10 || istHour >= 21) {
      return ok({ skipped: true, reason: "Outside 10am-9pm IST window", istHour });
    }

    const nowMs = Date.now();
    const weekAgoMs = nowMs - WEEK_MS;
    let totalSent = 0;
    let totalRemoved = 0;

    if (isSupabaseEnabled()) {
      const { createSupabaseAdminClient } = await import("@/lib/supabase/admin");
      const admin = createSupabaseAdminClient();

      const { data: subUsers } = await admin
        .from("push_subscriptions")
        .select("user_id")
        .eq("is_active", true);

      const userIds = [...new Set((subUsers ?? []).map((s) => String(s.user_id)))];
      if (userIds.length === 0) return ok({ sent: 0, removed: 0 });

      const { data: prefRows } = await admin
        .from("user_preferences")
        .select("user_id, notification_preferences")
        .in("user_id", userIds);

      const prefMap = new Map(
        (prefRows ?? []).map((r) => [
          String(r.user_id),
          (r.notification_preferences as Partial<PushPreferencesRecord> | null) ?? {},
        ]),
      );

      for (const uid of userIds) {
        const cur = prefMap.get(uid) ?? {};
        if (cur.funNudges === false) continue;

        const recent = (Array.isArray(cur.nudgeTimestamps) ? cur.nudgeTimestamps : []).filter(
          (ts) => Date.parse(ts) > weekAgoMs,
        );
        if (recent.length >= 3) continue;

        const msgIdx = pickMessageIndex(cur.lastNudgeIndex);
        const msg = FUN_NUDGE_MESSAGES[msgIdx];
        const res = await sendPushToUsers([uid], { title: msg.title, body: msg.body, url: "/dashboard" }, "funNudges");
        totalSent += res.sent;
        totalRemoved += res.removed;

        if (res.sent > 0) {
          await saveInAppNotifications([uid], { title: msg.title, message: msg.body, emoji: "🔔", tripId: null }).catch(() => {});
          recent.push(nowIso());
          await admin.from("user_preferences").upsert(
            {
              user_id: uid,
              notification_preferences: {
                ...cur,
                tripUpdates: cur.tripUpdates ?? true,
                funNudges: cur.funNudges ?? true,
                lastNudgeIndex: msgIdx,
                nudgeTimestamps: recent,
              },
              updated_at: nowIso(),
            },
            { onConflict: "user_id" },
          );
        }
      }

      return ok({ sent: totalSent, removed: totalRemoved });
    }

    // Local mode
    const db = readDb();
    const userIds = [...new Set((db.pushSubscriptions ?? []).map((s) => s.userId))];
    for (const uid of userIds) {
      const cur = db.pushPreferences?.[uid] ?? { tripUpdates: true, funNudges: true };
      if (!cur.funNudges) continue;
      const recent = (cur.nudgeTimestamps ?? []).filter((ts) => Date.parse(ts) > weekAgoMs);
      if (recent.length >= 3) continue;

      const msgIdx = pickMessageIndex(cur.lastNudgeIndex);
      const msg = FUN_NUDGE_MESSAGES[msgIdx];
      const res = await sendPushToUsers([uid], { title: msg.title, body: msg.body, url: "/dashboard" }, "funNudges");
      totalSent += res.sent;
      totalRemoved += res.removed;

      if (res.sent > 0) {
        recent.push(nowIso());
        withDb((d) => {
          d.pushPreferences = d.pushPreferences ?? {};
          d.pushPreferences[uid] = {
            ...cur,
            lastNudgeIndex: msgIdx,
            nudgeTimestamps: recent,
          };
        });
      }
    }

    return ok({ sent: totalSent, removed: totalRemoved });
  } catch (err) {
    return handleApiError(err);
  }
}
