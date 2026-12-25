import { handleApiError, ok, parseBody } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { newId, nowIso, readDb, withDb } from "@/lib/store";
import { isSupabaseEnabled } from "@/lib/supabase/config";
import { z } from "zod";

const subscribeSchema = z.object({
  subscription: z.object({
    endpoint: z.string().url(),
    keys: z.object({
      p256dh: z.string().min(1),
      auth: z.string().min(1),
    }),
  }),
  deviceLabel: z.string().max(120).optional().default("Browser"),
});

const deleteSchema = z.object({
  endpoint: z.string().url(),
});

export async function GET() {
  try {
    const user = await requireUser();
    if (isSupabaseEnabled()) {
      const { createSupabaseAdminClient } = await import("@/lib/supabase/admin");
      const admin = createSupabaseAdminClient();
      const { count } = await admin
        .from("push_subscriptions")
        .select("id", { count: "exact", head: true })
        .eq("user_id", user.id)
        .eq("is_active", true);
      return ok({ subscribed: (count ?? 0) > 0, count: count ?? 0 });
    }
    const db = readDb();
    const count = (db.pushSubscriptions ?? []).filter((s) => s.userId === user.id).length;
    return ok({ subscribed: count > 0, count });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: Request) {
  try {
    const user = await requireUser();
    const input = subscribeSchema.parse(await parseBody(req));

    if (isSupabaseEnabled()) {
      const { createSupabaseAdminClient } = await import("@/lib/supabase/admin");
      const admin = createSupabaseAdminClient();

      // Check if this user already registered this endpoint
      const { data: existingRows } = await admin
        .from("push_subscriptions")
        .select("id, subscription_data")
        .eq("user_id", user.id);

      const match = (existingRows ?? []).find(
        (r) => (r.subscription_data as { endpoint?: string } | null)?.endpoint === input.subscription.endpoint,
      );

      if (match) {
        await admin
          .from("push_subscriptions")
          .update({
            subscription_data: input.subscription,
            device_label: input.deviceLabel,
            is_active: true,
            updated_at: nowIso(),
          })
          .eq("id", match.id)
          .eq("user_id", user.id);
      } else {
        await admin.from("push_subscriptions").insert({
          id: newId(),
          user_id: user.id,
          subscription_data: input.subscription,
          device_label: input.deviceLabel,
          is_active: true,
        });
      }

      return ok({ subscribed: true }, "Notifications enabled on this device!");
    }

    withDb((db) => {
      db.pushSubscriptions = db.pushSubscriptions ?? [];
      const existing = db.pushSubscriptions.find(
        (s) => s.userId === user.id && s.endpoint === input.subscription.endpoint,
      );
      if (existing) {
        existing.subscriptionData = input.subscription;
        existing.deviceLabel = input.deviceLabel;
      } else {
        db.pushSubscriptions.push({
          id: newId(),
          userId: user.id,
          endpoint: input.subscription.endpoint,
          subscriptionData: input.subscription,
          deviceLabel: input.deviceLabel,
          createdAt: nowIso(),
        });
      }
    });
    return ok({ subscribed: true }, "Notifications enabled on this device!");
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(req: Request) {
  try {
    const user = await requireUser();
    const { endpoint } = deleteSchema.parse(await parseBody(req));

    if (isSupabaseEnabled()) {
      const { createSupabaseAdminClient } = await import("@/lib/supabase/admin");
      const admin = createSupabaseAdminClient();
      const { data: rows } = await admin
        .from("push_subscriptions")
        .select("id, subscription_data")
        .eq("user_id", user.id);
      const idsToDelete = (rows ?? [])
        .filter((r) => (r.subscription_data as { endpoint?: string } | null)?.endpoint === endpoint)
        .map((r) => String(r.id));
      if (idsToDelete.length > 0) {
        await admin.from("push_subscriptions").delete().in("id", idsToDelete).eq("user_id", user.id);
      }
      return ok({ subscribed: false });
    }

    withDb((db) => {
      db.pushSubscriptions = (db.pushSubscriptions ?? []).filter(
        (s) => !(s.userId === user.id && s.endpoint === endpoint),
      );
    });
    return ok({ subscribed: false });
  } catch (err) {
    return handleApiError(err);
  }
}
