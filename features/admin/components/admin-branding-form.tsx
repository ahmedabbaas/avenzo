"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "../../../lib/supabase/client";

type BrandConfig = {
  app_name: string;
  tagline: string;
  accent_color: string;
  logo_url: string;
  icons: Record<string, unknown>;
  updated_at: string | null;
};

const BRAND_BUCKET_PREFIX = "https://ltlxynrssgpqgzbdpliv.supabase.co/storage/v1/object/public/brand-assets/";

export default function AdminBrandingForm({ initialBrand }: { initialBrand: BrandConfig }) {
  const supabase = useMemo(() => createClient(), []);
  const router = useRouter();
  const [form, setForm] = useState({
    app_name: initialBrand.app_name,
    tagline: initialBrand.tagline,
    accent_color: initialBrand.accent_color,
    logo_url: initialBrand.logo_url,
    icons_text: JSON.stringify(initialBrand.icons || {}, null, 2),
  });
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [message, setMessage] = useState("");
  const [success, setSuccess] = useState(false);

  function patch<K extends keyof typeof form>(key: K, value: (typeof form)[K]) {
    setForm((current) => ({ ...current, [key]: value }));
    setMessage("");
    setSuccess(false);
  }

  async function uploadLogo(file?: File) {
    if (!file) return;
    setMessage("");
    setSuccess(false);
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
      setMessage("PNG, JPG, ya WebP logo select karein.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setMessage("Logo maximum 5 MB ho sakta hai.");
      return;
    }
    setUploading(true);
    try {
      const extension = file.type === "image/jpeg" ? "jpg" : file.type.split("/")[1];
      const path = `logo/${Date.now()}-${crypto.randomUUID()}.${extension}`;
      const { error } = await supabase.storage.from("brand-assets").upload(path, file, {
        contentType: file.type,
        cacheControl: "3600",
        upsert: false,
      });
      if (error) {
        setMessage(error.message);
        return;
      }
      const { data } = supabase.storage.from("brand-assets").getPublicUrl(path);
      patch("logo_url", data.publicUrl);
      setMessage("Logo upload ho gaya. Save changes press karke configuration publish karein.");
    } catch {
      setMessage("Logo upload failed. Network ya storage error.");
    } finally {
      setUploading(false);
    }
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
    if (!(form.logo_url.startsWith("/") && !form.logo_url.startsWith("//") || form.logo_url.startsWith(BRAND_BUCKET_PREFIX))) {
      setMessage("Logo local public path ya brand-assets storage upload hona chahiye.");
      return;
    }
    let icons: Record<string, unknown>;
    try {
      const parsed = JSON.parse(form.icons_text || "{}");
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        throw new Error("Icons configuration JSON object hona chahiye.");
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
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        setMessage("Session expired. Admin sign-in dobara karein.");
        return;
      }
      const { data, error } = await supabase
        .from("brand_config")
        .update({
          app_name: form.app_name.trim(),
          tagline: form.tagline.trim(),
          accent_color: form.accent_color.toUpperCase(),
          logo_url: form.logo_url.trim(),
          icons,
          updated_by: user.id,
          updated_at: new Date().toISOString(),
        })
        .eq("id", true)
        .select("app_name,updated_at")
        .maybeSingle();

      if (error || !data) {
        setMessage(error?.message || "Save denied. Admin database policy ne update reject kiya.");
        return;
      }
      document.documentElement.style.setProperty("--accent", form.accent_color.toUpperCase());
      document.documentElement.style.setProperty("--accent-strong", form.accent_color.toUpperCase());
      document.documentElement.style.setProperty("--accent-soft", form.accent_color.toUpperCase() + "1A");
      setSuccess(true);
      setMessage("Brand configuration database mein save ho gayi. App branding refresh hone par apply hogi.");
      router.refresh();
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
          <p className="avz-admin-description">Live singleton configuration. Save uses your authenticated session and admin-only database policy.</p>
        </div>
        <span className="avz-admin-live-chip">DATABASE</span>
      </div>
      <div className="avz-brand-preview" style={{ ["--preview-accent" as string]: form.accent_color }}>
        <div className="avz-brand-preview-logo">
          {form.logo_url ?
          // eslint-disable-next-line @next/next/no-img-element -- Preview the typed URL directly without proxying it through the server.
          <img src={form.logo_url} alt="Logo preview" /> : <span>{form.app_name.slice(0, 1)}</span>}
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
            <input type="color" value={/^#[0-9a-fA-F]{6}$/.test(form.accent_color) ? form.accent_color : "#c9f34e"} onChange={(e) => patch("accent_color", e.target.value)} />
            <input value={form.accent_color} maxLength={7} onChange={(e) => patch("accent_color", e.target.value)} />
          </div>
        </label>
        <label className="avz-admin-field">
          <span>Logo path / storage URL</span>
          <input value={form.logo_url} onChange={(e) => patch("logo_url", e.target.value)} placeholder="/logo.png or uploaded brand asset" />
          <small>Local public path or uploaded asset in brand-assets storage.</small>
        </label>
        <div className="avz-admin-field avz-admin-field-wide">
          <span>Upload logo (PNG / JPG / WebP, max 5 MB)</span>
          <input type="file" accept="image/png,image/jpeg,image/webp" disabled={uploading} onChange={(e) => void uploadLogo(e.target.files?.[0])} />
          <small>{uploading ? "Uploading logo…" : "Admin-only storage policy. Upload first, then Save changes."}</small>
        </div>
        <label className="avz-admin-field avz-admin-field-wide">
          <span>Icon configuration (JSON object)</span>
          <textarea rows={7} spellCheck={false} value={form.icons_text} onChange={(e) => patch("icons_text", e.target.value)} />
          <small>JSON is validated and size-limited before saving.</small>
        </label>
      </div>
      <div className="avz-admin-save-row">
        <p className={success ? "avz-admin-message success" : "avz-admin-message"} role="status">{message || "Changes stay unsaved until you press Save."}</p>
        <button className="avz-admin-save" onClick={save} disabled={busy || uploading}>{busy ? "Saving…" : "Save changes"}</button>
      </div>
      <div className="avz-admin-footnote">Last stored update: {initialBrand.updated_at ? new Date(initialBrand.updated_at).toLocaleString() : "unknown"}</div>
    </div>
  );
}
