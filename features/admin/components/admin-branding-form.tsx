"use client";

import { useMemo, useState } from "react";
import { createClient } from "../../../lib/supabase/client";

type BrandConfig = {
  app_name: string;
  tagline: string;
  accent_color: string;
  logo_url: string;
  icons: Record<string, unknown>;
  updated_at: string | null;
};

export default function AdminBrandingForm({ initialBrand }: { initialBrand: BrandConfig }) {
  const supabase = useMemo(() => createClient(), []);
  const [form, setForm] = useState({
    app_name: initialBrand.app_name,
    tagline: initialBrand.tagline,
    accent_color: initialBrand.accent_color,
    logo_url: initialBrand.logo_url,
    icons_text: JSON.stringify(initialBrand.icons || {}, null, 2),
  });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [success, setSuccess] = useState(false);

  function patch<K extends keyof typeof form>(key: K, value: (typeof form)[K]) {
    setForm((current) => ({ ...current, [key]: value }));
    setMessage("");
  }

  async function save() {
    setMessage("");
    setSuccess(false);
    if (form.app_name.trim().length < 2 || form.app_name.trim().length > 40) {
      setMessage("App name 2–40 characters ka hona chahiye.");
      return;
    }
    if (form.tagline.length > 120) {
      setMessage("Tagline 120 characters se zyada nahi ho sakti.");
      return;
    }
    if (!/^#[0-9a-fA-F]{6}$/.test(form.accent_color)) {
      setMessage("Accent color valid hex format (#RRGGBB) mein dein.");
      return;
    }
    if (!(form.logo_url.startsWith("/") || form.logo_url.startsWith("https://"))) {
      setMessage("Logo URL relative path ya HTTPS URL hona chahiye.");
      return;
    }
    let icons: Record<string, unknown>;
    try {
      const parsed = JSON.parse(form.icons_text || "{}");
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        throw new Error("Icons config object hona chahiye.");
      }
      if (new TextEncoder().encode(JSON.stringify(parsed)).length > 12000) {
        throw new Error("Icons config 12 KB limit se chhota rakhein.");
      }
      icons = parsed as Record<string, unknown>;
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Icons JSON invalid hai.");
      return;
    }

    setBusy(true);
    try {
      const { data, error } = await supabase
        .from("brand_config")
        .update({
          app_name: form.app_name.trim(),
          tagline: form.tagline.trim(),
          accent_color: form.accent_color.toUpperCase(),
          logo_url: form.logo_url.trim(),
          icons,
          updated_by: (await supabase.auth.getUser()).data.user?.id || null,
          updated_at: new Date().toISOString(),
        })
        .eq("id", true)
        .select("app_name,updated_at")
        .maybeSingle();

      if (error || !data) {
        setMessage(error?.message || "Save denied. Admin database policy ne update reject kiya.");
        return;
      }
      setSuccess(true);
      setMessage("Brand configuration database mein save ho gayi.");
    } catch {
      setMessage("Save failed. Network ya database error.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="avz-brand-editor">
      <div className="avz-brand-editor-heading">
        <div>
          <p className="avz-admin-kicker">BRAND CONFIGURATION</p>
          <h2>Identity editor</h2>
          <p className="avz-admin-description">Live singleton configuration. Save uses the authenticated session and admin-only database policy.</p>
        </div>
        <span className="avz-admin-live-chip">DATABASE</span>
      </div>
      <div className="avz-brand-preview" style={{ ["--preview-accent" as string]: form.accent_color }}>
        <div className="avz-brand-preview-logo">
          {form.logo_url ? <img src={form.logo_url} alt="Logo preview" /> : <span>{form.app_name.slice(0, 1)}</span>}
        </div>
        <div className="avz-brand-preview-copy">
          <b>{form.app_name || "App name"}</b>
          <span>{form.tagline || "Your tagline preview"}</span>
        </div>
        <span className="avz-brand-preview-dot" />
      </div>
      <div className="avz-admin-fields">
        <label className="avz-admin-field">
          <span>Application name</span>
          <input value={form.app_name} maxLength={40} onChange={(e) => patch("app_name", e.target.value)} />
        </label>
        <label className="avz-admin-field">
          <span>Tagline</span>
          <input value={form.tagline} maxLength={120} onChange={(e) => patch("tagline", e.target.value)} />
        </label>
        <label className="avz-admin-field">
          <span>Accent color</span>
          <div className="avz-admin-color-row">
            <input type="color" value={form.accent_color} onChange={(e) => patch("accent_color", e.target.value)} />
            <input value={form.accent_color} maxLength={7} onChange={(e) => patch("accent_color", e.target.value)} />
          </div>
        </label>
        <label className="avz-admin-field">
          <span>Logo source</span>
          <input value={form.logo_url} onChange={(e) => patch("logo_url", e.target.value)} placeholder="/logo.png or https://..." />
          <small>Secure HTTPS or local public path.</small>
        </label>
        <label className="avz-admin-field avz-admin-field-wide">
          <span>Icon configuration (JSON object)</span>
          <textarea rows={7} spellCheck={false} value={form.icons_text} onChange={(e) => patch("icons_text", e.target.value)} />
          <small>JSON is validated and size-limited before saving.</small>
        </label>
      </div>
      <div className="avz-admin-save-row">
        <p className={success ? "avz-admin-message success" : "avz-admin-message"} role="status">{message || "Changes stay unsaved until you press Save."}</p>
        <button className="avz-admin-save" onClick={save} disabled={busy}>{busy ? "Saving…" : "Save changes"}</button>
      </div>
      <div className="avz-admin-footnote">Last stored update: {initialBrand.updated_at ? new Date(initialBrand.updated_at).toLocaleString() : "unknown"}</div>
    </div>
  );
}
