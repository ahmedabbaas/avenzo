import { createClient } from "../../lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();

  return (
    <main style={{ minHeight: "100vh", background: "#f4f5f2", color: "#171a18", padding: 48, fontSize: 24, fontWeight: 800 }}>
      Claims check: {data?.claims?.sub ? "verified" : "missing"} {error?.message || ""}
    </main>
  );
}
