import { notFound, redirect } from "next/navigation";
import { createClient } from "../../lib/supabase/server";
import AdminBrandingForm from "../../features/admin/components/admin-branding-form";
import "./admin.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Private Admin" };

export default async function AdminPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user?.email_confirmed_at) redirect("/login");

  // Server-side authorization. Never trust a client-side role or route visibility.
  const { data: profile } = await supabase
    .from("profiles")
    .select("is_admin")
    .eq("id", user.id)
    .maybeSingle();

  if (!profile?.is_admin) notFound();

  const { data: brand, error } = await supabase
    .from("brand_config")
    .select("app_name,tagline,accent_color,logo_url,icons,updated_at")
    .eq("id", true)
    .maybeSingle();

  return (
    <main className="avz-admin-shell">
      <div className="avz-admin-glow" aria-hidden="true" />
      <header className="avz-admin-header">
        <a className="avz-admin-back" href="/home">← Back to AVENZO</a>
        <div className="avz-admin-badge"><span /> PRIVATE ADMIN</div>
      </header>
      <section className="avz-admin-intro">
        <p className="avz-admin-kicker">CONTROL CENTER / 01</p>
        <h1>Platform <span>control.</span></h1>
        <p>Authorized administrator access. Changes are stored in the live database and protected again by Supabase row-level security.</p>
      </section>
      <section className="avz-admin-grid">
        <aside className="avz-admin-rail">
          <div className="avz-admin-rail-card">
            <span className="avz-admin-rail-number">01</span>
            <b>Brand & identity</b>
            <small>App name, tagline, accent, logo, icon configuration</small>
          </div>
          <div className="avz-admin-rail-card locked">
            <span className="avz-admin-rail-number">02</span>
            <b>Moderation & user controls</b>
            <small>Requires dedicated server-side moderation actions and audit records</small>
          </div>
          <div className="avz-admin-rail-card locked">
            <span className="avz-admin-rail-number">03</span>
            <b>Analytics & system</b>
            <small>Admin-only metrics endpoints are not yet connected</small>
          </div>
          <div className="avz-admin-security-note">
            <b>Security</b>
            <span>Server role check + database admin policy. This page is not linked from normal navigation.</span>
          </div>
        </aside>
        <div className="avz-admin-main">
          {error || !brand ? (
            <div className="avz-admin-error">
              <b>Brand configuration unavailable</b>
              <p>Database read failed or the singleton configuration row is missing. No local demo data is shown.</p>
            </div>
          ) : (
            <AdminBrandingForm initialBrand={brand} />
          )}
        </div>
      </section>
      <footer className="avz-admin-footer">AVENZO ADMIN · PRIVATE ROUTE · LIVE DATABASE</footer>
    </main>
  );
}
