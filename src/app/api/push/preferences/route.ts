import { handleApiError, ok, parseBody } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { getUserPushPreferences } from "@/lib/push";
import { nowIso, withDb } from "@/lib/store";
import { isSupabaseEnabled } from "@/lib/supabase/config";
import { z } from "zod";

const patchSchema = z.object({
  tripUpdates: z.boolean().optional(),
  funNudges: z.boolean().optional(),
});

export async function GET() {
  try {
    const user = await requireUser();
    const prefs = await getUserPushPreferences(user.id);
    return ok({ tripUpdates: prefs.tripUpdates, funNudges: prefs.funNudges });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(req: Request) {
  try {
    const user = await requireUser();
    const input = patchSchema.parse(await parseBody(req));

    if (isSupabaseEnabled()) {
      const { createSupabaseAdminClient } = await import("@/lib/supabase/admin");
      const admin = createSupabaseAdminClient();
      const { data: existing } = await admin
        .from("user_preferences")
        .select("notification_preferences")
        .eq("user_id", user.id)
        .maybeSingle();

      const cur = (existing?.notification_preferences as Record<string, unknown> | null) ?? {};
      const next = {
        ...cur,
        tripUpdates: input.tripUpdates ?? (typeof cur.tripUpdates === "boolean" ? cur.tripUpdates : true),
        funNudges: input.funNudges ?? (typeof cur.funNudges === "boolean" ? cur.funNudges : true),
      };

      const { error } = await admin.from("user_preferences").upsert(
        {
          user_id: user.id,
          notification_preferences: next,
          updated_at: nowIso(),
        },
        { onConflict: "user_id" },
      );
      if (error) throw new Error(error.message);

      return ok({ tripUpdates: next.tripUpdates, funNudges: next.funNudges }, "Notification preferences saved.");
    }

    const updated = withDb((db) => {
      db.pushPreferences = db.pushPreferences ?? {};
      const cur = db.pushPreferences[user.id] ?? { tripUpdates: true, funNudges: true };
      const next = {
        ...cur,
        tripUpdates: input.tripUpdates ?? cur.tripUpdates,
        funNudges: input.funNudges ?? cur.funNudges,
      };
      db.pushPreferences[user.id] = next;
      return { tripUpdates: next.tripUpdates, funNudges: next.funNudges };
    });

    return ok(updated, "Notification preferences saved.");
  } catch (err) {
    return handleApiError(err);
  }
}
