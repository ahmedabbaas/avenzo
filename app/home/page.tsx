import { redirect } from "next/navigation";
import { createClient } from "../../lib/supabase/server";
import HomeClient from "../home-client";
import HomeReferenceClient from "../home-reference-client";

export const dynamic = "force-dynamic";

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{
    chat?: string;
    screen?: string;
    create?: string;
  }>;
}) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/login");
  if (!user.email_confirmed_at) redirect("/login?error=verify");

  const { data: profile } = await supabase
    .from("profiles")
    .select("id, username, display_name, bio, avatar_url, website, verified, is_admin, created_at, theme_colors")
    .eq("id", user.id)
    .maybeSingle();

  if (!profile) redirect("/login?error=profile");

  const params = await searchParams;

  if (params.screen === "settings") {
    redirect("/settings");
  }

  const requestedChat =
    typeof params.chat === "string" ? params.chat.trim() : "";

  if (params.screen === "messages" || requestedChat) {
    const chat = requestedChat
      ? "?user=" + encodeURIComponent(requestedChat)
      : "";
    redirect("/messages" + chat);
  }

  const allowedScreens = new Set([
    "home",
    "explore",
    "activity",
    "saved",
    "profile",
  ]);
  const initialScreen =
    typeof params.screen === "string" && allowedScreens.has(params.screen)
      ? (params.screen as
          | "home"
          | "explore"
          | "activity"
          | "saved"
          | "profile")
      : undefined;

  const initialCreateMode =
    params.create === "post" ||
    params.create === "reel" ||
    params.create === "story"
      ? params.create
      : undefined;

  if ((!initialScreen || initialScreen === "home") && !initialCreateMode && params.create !== "drafts") {
    return <main style={{ minHeight: "100vh", background: "#f4f5f2", color: "#171a18", padding: 48, fontSize: 24, fontWeight: 800 }}>Avenzo home route is rendering.</main>;
  }

  return (
    <HomeClient
      profile={profile}
      initialScreen={initialScreen}
      initialCreateMode={initialCreateMode}
      initialShowDrafts={params.create === "drafts"}
    />
  );
}
