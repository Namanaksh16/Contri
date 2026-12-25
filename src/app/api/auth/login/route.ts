import { ApiError, handleApiError, ok, parseBody } from "@/lib/api";
import { createSessionRecord, sanitizeUser, setSessionCookie, verifyPassword } from "@/lib/auth";
import { loginSchema } from "@/lib/validations/schemas";
import { withDb } from "@/lib/store";
import { isSupabaseEnabled } from "@/lib/supabase/config";

export async function POST(req: Request) {
  try {
    const input = loginSchema.parse(await parseBody(req));

    if (isSupabaseEnabled()) {
      const { createSupabaseServerClient } = await import("@/lib/supabase/server");
      const { ensureSupabaseProfile } = await import("@/lib/supabase/db-adapter");
      const supabase = await createSupabaseServerClient();
      const { data, error } = await supabase.auth.signInWithPassword({
        email: input.email,
        password: input.password,
      });
      if (error || !data.user) {
        throw new ApiError("INVALID_CREDENTIALS", "Email or password is incorrect.", 401);
      }
      const user = await ensureSupabaseProfile(data.user);
      return ok({ user: sanitizeUser(user) }, "Welcome back!");
    }

    const result = withDb((db) => {
      const user = db.users.find((u) => u.email === input.email && !u.isDemo);
      if (!user || !verifyPassword(input.password, user.passwordHash)) {
        throw new ApiError("INVALID_CREDENTIALS", "Email or password is incorrect.", 401);
      }
      const token = createSessionRecord(db, user.id);
      return { user: sanitizeUser(user), token };
    });
    await setSessionCookie(result.token);
    return ok({ user: result.user }, "Welcome back!");
  } catch (err) {
    return handleApiError(err);
  }
}
