import { NextResponse } from "next/server";
import { isSupabaseEnabled } from "@/lib/supabase/config";

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const next = searchParams.get("next") ?? "/dashboard";
  const safeNext = next.startsWith("/") ? next : "/dashboard";

  if (!isSupabaseEnabled() || !code) {
    return NextResponse.redirect(`${origin}/login?error=oauth`);
  }

  const { createSupabaseServerClient } = await import("@/lib/supabase/server");
  const { ensureSupabaseProfile } = await import("@/lib/supabase/db-adapter");
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.exchangeCodeForSession(code);

  if (error || !data.user) {
    return NextResponse.redirect(`${origin}/login?error=oauth`);
  }

  await ensureSupabaseProfile(data.user);
  return NextResponse.redirect(`${origin}${safeNext}`);
}
