import crypto from "node:crypto";
import { ApiError, handleApiError, ok } from "@/lib/api";
import { createSessionRecord, sanitizeUser, setSessionCookie } from "@/lib/auth";
import { createDemoUser, seedDemoData } from "@/lib/demo-seed";
import { withDb, withDbAsync } from "@/lib/store";
import { isSupabaseEnabled } from "@/lib/supabase/config";

export async function POST() {
  try {
    if (isSupabaseEnabled()) {
      const { createSupabaseAdminClient } = await import("@/lib/supabase/admin");
      const { createSupabaseServerClient } = await import("@/lib/supabase/server");
      const { ensureSupabaseProfile } = await import("@/lib/supabase/db-adapter");

      const admin = createSupabaseAdminClient();
      const suffix = crypto.randomUUID().slice(0, 8);
      const email = `demo_${suffix}@contri.demo`;
      const password = crypto.randomBytes(24).toString("hex");
      const username = `aryan_${suffix}`;

      const { data: created, error: createErr } = await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { full_name: "Aryan", username, is_demo: true },
      });
      if (createErr || !created.user) {
        throw new ApiError("DEMO_FAILED", createErr?.message ?? "Could not start demo mode.", 500);
      }

      const user = await ensureSupabaseProfile(created.user, {
        fullName: "Aryan",
        username,
        favoriteEmoji: "😎",
        isDemo: true,
      });

      const supabase = await createSupabaseServerClient();
      const { error: signInErr } = await supabase.auth.signInWithPassword({ email, password });
      if (signInErr) {
        throw new ApiError("DEMO_FAILED", signInErr.message, 500);
      }

      await withDbAsync(user.id, (db) => {
        const dbUser = db.users.find((u) => u.id === user.id) ?? user;
        seedDemoData(db, dbUser);
      });

      return ok({ user: sanitizeUser(user), demo: true }, "Demo mode on. Four sample trips are ready.");
    }

    const result = withDb((db) => {
      const { user } = createDemoUser(db);
      const token = createSessionRecord(db, user.id);
      return { user: sanitizeUser(user), token };
    });
    await setSessionCookie(result.token);
    return ok({ user: result.user, demo: true }, "Demo mode on. Four sample trips are ready.");
  } catch (err) {
    return handleApiError(err);
  }
}
