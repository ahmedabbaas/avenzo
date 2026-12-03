import { redirect } from "next/navigation";
import { createClient } from "../../lib/supabase/server";

export default async function HomePage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) redirect("/");

  async function signOut() {
    "use server";
    const client = await createClient();
    await client.auth.signOut();
    redirect("/");
  }

  const metadata = user.user_metadata || {};
  const displayName = String(metadata.display_name || metadata.full_name || "Avenzo member");
  const username = metadata.username ? "@" + String(metadata.username) : user.email || "";

  return (
    <main className="account-home">
      <div className="account-home-glow" />
      <header className="account-home-header">
        <a className="account-home-brand" href="/"><span className="account-home-symbol">a</span> avenzo<span>.</span></a>
        <form action={signOut}><button className="account-signout" type="submit">SIGN OUT ↗</button></form>
      </header>
      <section className="account-welcome">
        <span className="account-eyebrow"><i /> ACCOUNT ACCESS CONFIRMED</span>
        <div className="account-avatar">{displayName.slice(0, 1).toUpperCase()}</div>
        <p className="account-label">WELCOME TO YOUR SPACE</p>
        <h1>{displayName}</h1>
        <p className="account-username">{username}</p>
        <div className="account-divider" />
        <p className="account-note">Your Avenzo account is ready. The rest of the experience is being rebuilt from the ground up.</p>
        <div className="account-status"><span>ACCOUNT</span><b>ACTIVE</b></div>
      </section>
      <footer className="account-home-footer">© 2026 AVENZO <span>YOUR SPACE, YOUR PACE.</span></footer>
    </main>
  );
}
