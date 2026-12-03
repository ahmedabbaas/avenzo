import { NextResponse } from "next/server";
import { createClient } from "../../../../lib/supabase/server";

export const dynamic = "force-dynamic";

export async function GET() {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({
      authenticated: false,
      authError: authError?.name || null,
    }, { status: 401 });
  }

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("id")
    .eq("id", user.id)
    .maybeSingle();

  return NextResponse.json({
    authenticated: true,
    emailConfirmed: Boolean(user.email_confirmed_at),
    profileFound: Boolean(profile),
    profileError: profileError?.code || null,
  }, { headers: { "Cache-Control": "no-store" } });
}
