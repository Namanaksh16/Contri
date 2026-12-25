import { handleApiError, ok, parseBody } from "@/lib/api";
import { isSupabaseEnabled } from "@/lib/supabase/config";
import { z } from "zod";

const schema = z.object({ email: z.string().trim().toLowerCase().email() });

export async function POST(req: Request) {
  try {
    const { email } = schema.parse(await parseBody(req));
    if (isSupabaseEnabled()) {
      const { createSupabaseServerClient } = await import("@/lib/supabase/server");
      const supabase = await createSupabaseServerClient();
      const siteUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim() || "http://127.0.0.1:3000";
      await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${siteUrl}/login` });
      return ok(
        { sent: true },
        "If an account exists for that email, you will get a password reset link.",
      );
    }
    // Local mode has no email delivery. Always answer the same way so accounts cannot be enumerated.
    return ok(
      { sent: true },
      "If an account exists for that email, you will get a password reset link. Email delivery is available when Supabase Auth is connected.",
    );
  } catch (err) {
    return handleApiError(err);
  }
}
