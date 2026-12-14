import "server-only";

import { redirect } from "next/navigation";
import { createClient } from "../../../lib/supabase/server";

export async function requireSettingsUser() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/login");
  if (!user.email_confirmed_at) redirect("/login?error=verify");

  const { data: profile, error } = await supabase.rpc("avenzo_own_settings_profile");
  if (error) throw new Error("Account settings could not be loaded.", { cause: error });

  if (!profile) redirect("/login?error=profile");

  return { supabase, user, profile };
}
