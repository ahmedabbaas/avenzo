"use client";

import { useEffect } from "react";
import { createClient } from "../lib/supabase/client";

function hexToRgba(hex: string, alpha: number) {
  const match = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!match) return "";
  const value = match[1];
  const r = parseInt(value.slice(0, 2), 16);
  const g = parseInt(value.slice(2, 4), 16);
  const b = parseInt(value.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export default function BrandConfigBootstrap() {
  useEffect(() => {
    let cancelled = false;
    const supabase = createClient();

    void supabase
      .from("brand_config")
      .select("app_name,tagline,accent_color")
      .eq("id", true)
      .maybeSingle()
      .then(({ data }) => {
        if (cancelled || !data) return;
        const color = /^#[0-9a-f]{6}$/i.test(data.accent_color || "")
          ? data.accent_color
          : "#C9F34E";
        const root = document.documentElement;
        root.style.setProperty("--accent", color);
        root.style.setProperty("--accent-strong", color);
        root.style.setProperty("--accent-soft", hexToRgba(color, 0.1));
        root.style.setProperty("--accent-glow", hexToRgba(color, 0.16));
        root.dataset.brandName = data.app_name || "AVENZO";
        root.dataset.brandTagline = data.tagline || "Connect. Share. Belong.";
      })
      .then(undefined, () => {});

    return () => {
      cancelled = true;
    };
  }, []);

  return null;
}
