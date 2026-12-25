import crypto from "node:crypto";
import { ApiError, handleApiError, ok, parseBody } from "@/lib/api";
import { createSessionRecord, createUserRecord, sanitizeUser, setSessionCookie } from "@/lib/auth";
import { signupSchema } from "@/lib/validations/schemas";
import { nowIso, withDb } from "@/lib/store";
import { isSupabaseEnabled } from "@/lib/supabase/config";

export async function POST(req: Request) {
  try {
    const input = signupSchema.parse(await parseBody(req));

    if (isSupabaseEnabled()) {
      const { createSupabaseAdminClient } = await import("@/lib/supabase/admin");
      const { createSupabaseServerClient } = await import("@/lib/supabase/server");
      const { ensureSupabaseProfile } = await import("@/lib/supabase/db-adapter");

      const admin = createSupabaseAdminClient();
      const { data: existingUsername } = await admin
        .from("profiles")
        .select("id")
        .eq("username", input.username)
        .maybeSingle();
      if (existingUsername) {
        throw new ApiError("USERNAME_TAKEN", "That username is taken. Try another one.", 409);
      }

      const { data: created, error: createErr } = await admin.auth.admin.createUser({
        email: input.email,
        password: input.password,
        email_confirm: true,
        user_metadata: { full_name: input.fullName, username: input.username },
      });

      if (createErr || !created.user) {
        const msg = createErr?.message?.toLowerCase() ?? "";
        if (msg.includes("already") || msg.includes("registered") || msg.includes("exists")) {
          throw new ApiError("EMAIL_TAKEN", "An account with this email already exists.", 409);
        }
        throw new ApiError("SIGNUP_FAILED", createErr?.message ?? "Could not create account.", 400);
      }

      const user = await ensureSupabaseProfile(created.user, {
        fullName: input.fullName,
        username: input.username,
      });

      await admin.from("notifications").insert({
        id: crypto.randomUUID(),
        recipient_user_id: user.id,
        trip_id: null,
        notification_type: "welcome",
        title: "Welcome to Contri 🎉",
        message: "Create your first trip and let us handle the awkward math.",
        metadata: { emoji: "🎉" },
        is_read: false,
      });

      const supabase = await createSupabaseServerClient();
      const { error: signInErr } = await supabase.auth.signInWithPassword({
        email: input.email,
        password: input.password,
      });
      if (signInErr) {
        throw new ApiError("LOGIN_FAILED", "Account created, please sign in.", 500);
      }

      return ok({ user: sanitizeUser(user) }, "Account created. Adventure unlocked!", undefined, 201);
    }

    const result = withDb((db) => {
      if (db.users.some((u) => u.email === input.email && !u.isDemo)) {
        throw new ApiError("EMAIL_TAKEN", "An account with this email already exists.", 409);
      }
      if (db.users.some((u) => u.username === input.username && !u.isDemo)) {
        throw new ApiError("USERNAME_TAKEN", "That username is taken. Try another one.", 409);
      }
      const user = createUserRecord(db, {
        email: input.email,
        fullName: input.fullName,
        username: input.username,
        password: input.password,
      });
      db.notifications.push({
        id: crypto.randomUUID(),
        userId: user.id,
        tripId: null,
        title: "Welcome to Contri 🎉",
        message: "Create your first trip and let us handle the awkward math.",
        emoji: "🎉",
        isRead: false,
        createdAt: nowIso(),
      });
      const token = createSessionRecord(db, user.id);
      return { user: sanitizeUser(user), token };
    });
    await setSessionCookie(result.token);
    return ok({ user: result.user }, "Account created. Adventure unlocked!", undefined, 201);
  } catch (err) {
    return handleApiError(err);
  }
}
