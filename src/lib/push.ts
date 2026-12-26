import "server-only";
import * as webpush from "web-push";
import type { PushSubscription as WebPushSubscription } from "web-push";
import { newId, nowIso, readDb, withDb } from "@/lib/store";
import { isSupabaseEnabled } from "@/lib/supabase/config";
import type { PushPreferencesRecord } from "@/types";

export interface PushPayload {
  title: string;
  body: string;
  url: string;
  icon?: string;
}

/** 22 playful, Zomato/Swiggy-style nudges. Never shame users or reveal amounts. */
export const FUN_NUDGE_MESSAGES: { title: string; body: string }[] = [
  { title: "Chai break check ☕", body: "Did someone say 'I'll pay now, split later'? Log it before memory fades!" },
  { title: "Plot twist incoming 🎬", body: "Your squad is one good trip away from peak group-chat chaos." },
  { title: "PSA from Contri 📢", body: "Memories are priceless. The cab ride there? Probably worth splitting." },
  { title: "Snack math alert 🍟", body: "Fries were shared. Was the bill shared too? Tap to check your trips!" },
  { title: "Weekend radar 🗺️", body: "Got a hangout brewing? Spin up a Single Day Trip in 10 seconds." },
  { title: "Memory vs. Receipts 🧾", body: "Brain: 'I paid for everything.' Contri: 'Let's check the receipts.'" },
  { title: "No awkward math zone ✨", body: "Good trips, bad decisions, clear accounts. Check in on your squad!" },
  { title: "Squad check-in 👋", body: "Someone's probably typing 'where are we eating?' in your trip chat right now." },
  { title: "Quick Contri magic ⚡", body: "Try typing 'Rahul paid 500 for coffee' — we'll do the math for you." },
  { title: "Road trip rule #1 🚗", body: "Whoever controls the aux cord doesn't have to do the math. Contri does." },
  { title: "Biryani diplomacy 🍛", body: "Splitting a group feast? Item-wise split keeps everyone's plate fair." },
  { title: "Zero-drama guarantee 🤝", body: "Clear accounts = happier group chats. Take a quick peek at your trip!" },
  { title: "Poll time? 📊", body: "Can't decide where to go next? Drop a poll in your Trip Chat!" },
  { title: "Travel bug alert 🌴", body: "Your 2027 Travel Calendar is waiting for more stamps. Where to next?" },
  { title: "Coffee & calculators ☕", body: "Forgot what the auto fare was? There's a built-in calculator in Expenses." },
  { title: "Main character energy 😎", body: "Be the friend who actually logs the group dinner before midnight." },
  { title: "Trip vibes check 🎧", body: "Drop a 'Running late' or share your pin in Trip Chat so nobody waits." },
  { title: "Midnight Maggi math 🍜", body: "Late-night cravings hit different when the split is already sorted." },
  { title: "Squad scoreboard 🏆", body: "Check out the Fun Zone mini-games on your next trip — loser buys chai!" },
  { title: "One tap, zero stress 💫", body: "Keep your trip expenses tidy today so future-you can just chill." },
  { title: "Friendly ping 🔔", body: "Everything's better when the squad is on the same page. Say hi in Trip Chat!" },
  { title: "Receipt hero 🦸", body: "Got a bill sitting in your pocket? Snap & log it in seconds." },
];

function configureVapid(): boolean {
  const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim();
  const priv = process.env.VAPID_PRIVATE_KEY?.trim();
  const subject = process.env.VAPID_SUBJECT?.trim() || "mailto:hello@contri.app";
  if (!pub || !priv) return false;
  webpush.setVapidDetails(subject, pub, priv);
  return true;
}

export function isPushConfigured(): boolean {
  return Boolean(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim() && process.env.VAPID_PRIVATE_KEY?.trim());
}

export async function getUserPushPreferences(userId: string): Promise<PushPreferencesRecord> {
  if (isSupabaseEnabled()) {
    const { createSupabaseAdminClient } = await import("@/lib/supabase/admin");
    const admin = createSupabaseAdminClient();
    const { data } = await admin
      .from("user_preferences")
      .select("notification_preferences")
      .eq("user_id", userId)
      .maybeSingle();
    const prefs = (data?.notification_preferences as Partial<PushPreferencesRecord> | null) ?? {};
    return {
      tripUpdates: prefs.tripUpdates ?? true,
      funNudges: prefs.funNudges ?? true,
      lastNudgeIndex: prefs.lastNudgeIndex,
      nudgeTimestamps: Array.isArray(prefs.nudgeTimestamps) ? prefs.nudgeTimestamps : [],
    };
  }
  const db = readDb();
  const prefs = db.pushPreferences?.[userId];
  return {
    tripUpdates: prefs?.tripUpdates ?? true,
    funNudges: prefs?.funNudges ?? true,
    lastNudgeIndex: prefs?.lastNudgeIndex,
    nudgeTimestamps: prefs?.nudgeTimestamps ?? [],
  };
}

export async function sendPushToUsers(
  userIds: (string | null | undefined)[],
  payload: PushPayload,
  category: "tripUpdates" | "funNudges" = "tripUpdates",
): Promise<{ sent: number; removed: number }> {
  if (!configureVapid()) return { sent: 0, removed: 0 };
  const uniqueUsers = [...new Set(userIds.filter((id): id is string => Boolean(id)))];
  if (uniqueUsers.length === 0) return { sent: 0, removed: 0 };

  let sent = 0;
  let removed = 0;
  const body = JSON.stringify({
    title: payload.title,
    body: payload.body,
    url: payload.url || "/dashboard",
    icon: payload.icon || "/icon.svg",
  });

  if (isSupabaseEnabled()) {
    const { createSupabaseAdminClient } = await import("@/lib/supabase/admin");
    const admin = createSupabaseAdminClient();

    const [{ data: subRows }, { data: prefRows }] = await Promise.all([
      admin.from("push_subscriptions").select("id, user_id, subscription_data").in("user_id", uniqueUsers).eq("is_active", true),
      admin.from("user_preferences").select("user_id, notification_preferences").in("user_id", uniqueUsers),
    ]);

    const prefMap = new Map(
      (prefRows ?? []).map((r) => [
        String(r.user_id),
        (r.notification_preferences as Partial<PushPreferencesRecord> | null) ?? {},
      ]),
    );

    const deadIds: string[] = [];
    await Promise.all(
      (subRows ?? []).map(async (row) => {
        const uid = String(row.user_id);
        const prefs = prefMap.get(uid);
        const enabled = category === "tripUpdates" ? (prefs?.tripUpdates ?? true) : (prefs?.funNudges ?? true);
        if (!enabled) return;

        const sub = row.subscription_data as WebPushSubscription;
        try {
          await webpush.sendNotification(sub, body);
          sent += 1;
        } catch (err: unknown) {
          const status = (err as { statusCode?: number })?.statusCode;
          if (status === 404 || status === 410) {
            deadIds.push(String(row.id));
          }
        }
      }),
    );

    if (deadIds.length > 0) {
      await admin.from("push_subscriptions").delete().in("id", deadIds);
      removed = deadIds.length;
    }
    return { sent, removed };
  }

  // Local mode
  const db = readDb();
  const subs = (db.pushSubscriptions ?? []).filter((s) => uniqueUsers.includes(s.userId));
  const deadIds: string[] = [];
  await Promise.all(
    subs.map(async (s) => {
      const prefs = db.pushPreferences?.[s.userId];
      const enabled = category === "tripUpdates" ? (prefs?.tripUpdates ?? true) : (prefs?.funNudges ?? true);
      if (!enabled) return;
      try {
        await webpush.sendNotification(s.subscriptionData as WebPushSubscription, body);
        sent += 1;
      } catch (err: unknown) {
        const status = (err as { statusCode?: number })?.statusCode;
        if (status === 404 || status === 410) deadIds.push(s.id);
      }
    }),
  );

  if (deadIds.length > 0) {
    withDb((d) => {
      d.pushSubscriptions = (d.pushSubscriptions ?? []).filter((s) => !deadIds.includes(s.id));
    });
    removed = deadIds.length;
  }
  return { sent, removed };
}

export async function saveInAppNotifications(
  userIds: (string | null | undefined)[],
  input: { title: string; message: string; emoji: string; tripId: string | null },
): Promise<void> {
  const unique = [...new Set(userIds.filter((id): id is string => Boolean(id)))];
  if (unique.length === 0) return;

  if (isSupabaseEnabled()) {
    const { createSupabaseAdminClient } = await import("@/lib/supabase/admin");
    const admin = createSupabaseAdminClient();
    await admin.from("notifications").insert(
      unique.map((uid) => ({
        id: newId(),
        recipient_user_id: uid,
        trip_id: input.tripId,
        notification_type: "general",
        title: input.title,
        message: input.message,
        metadata: { emoji: input.emoji },
        is_read: false,
        created_at: nowIso(),
      })),
    );
    return;
  }

  withDb((db) => {
    for (const uid of unique) {
      db.notifications.push({
        id: newId(),
        userId: uid,
        tripId: input.tripId,
        title: input.title,
        message: input.message,
        emoji: input.emoji,
        isRead: false,
        createdAt: nowIso(),
      });
    }
  });
}
