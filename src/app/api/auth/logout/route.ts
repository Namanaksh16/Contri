import { cookies } from "next/headers";
import { handleApiError, ok } from "@/lib/api";
import { clearSessionCookie, logoutByToken, SESSION_COOKIE } from "@/lib/auth";
import { isSupabaseEnabled } from "@/lib/supabase/config";

export async function POST() {
  try {
    if (isSupabaseEnabled()) {
      const { createSupabaseServerClient } = await import("@/lib/supabase/server");
      const supabase = await createSupabaseServerClient();
      await supabase.auth.signOut();
      return ok({ loggedOut: true }, "Logged out. Your wallet stays with you.");
    }
    const store = await cookies();
    logoutByToken(store.get(SESSION_COOKIE)?.value);
    await clearSessionCookie();
    return ok({ loggedOut: true }, "Logged out. Your wallet stays with you.");
  } catch (err) {
    return handleApiError(err);
  }
}
