"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import { createClient } from "../lib/supabase/client";

export default function BrandLogo({
  size = 32,
  className = "",
  priority = false,
}: {
  size?: number;
  className?: string;
  priority?: boolean;
}) {
  const [logoUrl, setLogoUrl] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const supabase = createClient();
    void supabase
      .from("brand_config")
      .select("logo_url")
      .eq("id", true)
      .maybeSingle()
      .then(({ data }) => {
        if (!cancelled && data?.logo_url) setLogoUrl(data.logo_url);
      })
      .then(undefined, () => {});
    return () => {
      cancelled = true;
    };
  }, []);

  if (logoUrl && logoUrl !== "/avenzo-logo-premium.png") {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- Configured brand URLs can be outside Next Image hosts.
      <img
        src={logoUrl}
        alt=""
        aria-hidden="true"
        width={size}
        height={size}
        loading={priority ? "eager" : "lazy"}
        className={"avenzo-brand-logo " + className}
      />
    );
  }

  return (
    <Image
      src="/avenzo-logo-premium.png"
      alt=""
      aria-hidden="true"
      width={size}
      height={size}
      priority={priority}
      className={"avenzo-brand-logo " + className}
    />
  );
}
