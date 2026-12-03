import type { Metadata, Viewport } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";
import "./avenzo-ad-theme.css";
import "./avenzo-design-system.css";
import "./avenzo-premium.css";
import "./avenzo-v2.css";
import "./avenzo-2.1.css";
import "./avenzo-design-system-v3.css";
import "./avenzo-premium-foundation.css";
import "./home-reference-rebuild.css";
import PreferencesBootstrap from "../features/settings/components/preferences-bootstrap";
import NetworkStatus from "../components/network-status";
import ServiceWorkerRegister from "../components/service-worker-register";
import AuthenticatedRuntime from "../components/authenticated-runtime";
import BrandConfigBootstrap from "../components/brand-config-bootstrap";
import { ToastProvider } from "../components/ui/avenzo-primitives";
import { createClient } from "../lib/supabase/server";

const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-avenzo-ui",
});

export async function generateMetadata(): Promise<Metadata> {
  const fallbackName = "AVENZO";
  const fallbackTagline = "Connect. Share. Belong.";
  try {
    const supabase = await createClient();
    const { data } = await supabase
      .from("brand_config")
      .select("app_name,tagline")
      .eq("id", true)
      .maybeSingle();
    const appName = data?.app_name?.trim() || fallbackName;
    const tagline = data?.tagline?.trim() || fallbackTagline;
    return {
      applicationName: appName,
      title: {
        default: `${appName} — ${tagline}`,
        template: `%s · ${appName}`,
      },
      description: `${appName} is a private-first social platform for real people, posts and conversations. ${tagline}`,
      manifest: "/manifest.webmanifest",
      icons: {
        icon: [{ url: "/avenzo-logo-premium.png", type: "image/png" }],
        shortcut: [{ url: "/avenzo-logo-premium.png", type: "image/png" }],
        apple: [{ url: "/avenzo-logo-premium.png", type: "image/png" }],
      },
      formatDetection: {
        telephone: false,
        email: false,
        address: false,
      },
      robots: { index: false, follow: false },
    };
  } catch {
    return {
      applicationName: fallbackName,
      title: { default: `${fallbackName} — ${fallbackTagline}`, template: `%s · ${fallbackName}` },
      description: "AVENZO is a private-first social platform for real people, posts and conversations.",
      manifest: "/manifest.webmanifest",
      icons: { icon: [{ url: "/avenzo-logo-premium.png", type: "image/png" }] },
      robots: { index: false, follow: false },
    };
  }
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  colorScheme: "light dark",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f5f6f7" },
    { media: "(prefers-color-scheme: dark)", color: "#050607" },
  ],
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className={jakarta.variable + " avenzo-next avz-ambient"}>
        <PreferencesBootstrap />
        <BrandConfigBootstrap />
        <AuthenticatedRuntime />
        <NetworkStatus />
        <ServiceWorkerRegister />
        <a className="skip-link" href="#main-content">
          Skip to main content
        </a>
        <ToastProvider><div id="main-content">{children}</div></ToastProvider>
      </body>
    </html>
  );
}
