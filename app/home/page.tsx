import { createClient } from "../../lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();

  return (
    <main style={{ minHeight: "100vh", background: "#f4f5f2", color: "#171a18", padding: 48, fontSize: 24, fontWeight: 800 }}>
      Home auth check: {user ? "authenticated" : "no user"} {error?.name || ""}
    </main>
  );
}
