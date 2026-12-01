"use client";

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Icon, { type IconName } from "../../social/components/icon";
import AvatarImage from "../../social/components/avatar-image";
import VerifiedBadge from "../../social/components/verified-badge";
import { avatarFor } from "../../social/lib/profile";
import type { Profile } from "../../social/types";
import { createClient } from "../../../lib/supabase/client";
import { useUiTranslation } from "../lib/i18n";
import { applyAppPreferences } from "../lib/apply-preferences";
import type { AppSettings, ThemePreference } from "../types";\nimport { DEFAULT_THEME_COLORS, themeFromAccent, type ThemeColors } from "../../social/lib/profile-theme";

function SettingsCard({
  href,
  icon,
  title,
  text,
}: {
  href: string;
  icon: IconName;
  title: string;
  text: string;
}) {
  return (
    <Link className="settings-hub-card" href={href}>
      <span className="settings-hub-icon">
        <Icon name={icon} size={21} />
      </span>
      <span className="settings-hub-copy">
        <b>{title}</b>
        <small>{text}</small>
      </span>
      <span className="settings-arrow">›</span>
    </Link>
  );
}

type MobileSettingRow = {
  id: string;
  href: string;
  icon: IconName;
  title: string;
  text: string;
};

export default function SettingsHub({
  profile,
  initialSettings,
}: {
  profile?: Profile;
  initialSettings?: AppSettings;
}) {
  const t = useUiTranslation();
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const [search, setSearch] = useState("");
  const [mobileSettings, setMobileSettings] = useState(initialSettings);
  const [themeStatus, setThemeStatus] = useState("");
  const [themeSaving, setThemeSaving] = useState(false);\n  const [profileColors, setProfileColors] = useState<ThemeColors | null>(profile?.theme_colors || null);\n  const [accentDraft, setAccentDraft] = useState(profile?.theme_colors?.primary || DEFAULT_THEME_COLORS.primary);\n  const [accentSaving, setAccentSaving] = useState(false);
  const themePending = useRef(false);

  const rows: MobileSettingRow[] = [
    {
      id: "account",
      href: "/settings/account",
      icon: "profile",
      title: "Account",
      text: "Profile, security, personal information",
    },
    {
      id: "privacy",
      href: "/settings/account#privacy",
      icon: "shield",
      title: "Privacy",
      text: "Account privacy, blocked accounts, activity",
    },
    {
      id: "notifications",
      href: "/settings/app#notifications",
      icon: "bellModern",
      title: "Notifications",
      text: "Likes, comments, follows, messages and more",
    },
    { id: "accessibility", href: "/settings/app#accessibility", icon: "sliders", title: "Accessibility", text: "Motion, text size and contrast" },
    { id: "requests", href: "/settings/follow-requests", icon: "profile", title: "Follow requests", text: "Review who can follow your private account" },
    { id: "close-friends", href: "/settings/close-friends", icon: "profile", title: "Close friends", text: "Choose your private sharing circle" },
    { id: "archive", href: "/settings/archive", icon: "clock", title: "Archive", text: "Manage your archived moments and posts" },
    {
      id: "language",
      href: "/settings/app#language",
      icon: "globe",
      title: "Language",
      text: "App language and regional settings",
    },
    {
      id: "media",
      href: "/settings/app#media",
      icon: "reels",
      title: "Media & Storage",
      text: "Auto-play, video quality, data usage",
    },
    {
      id: "feed",
      href: "/settings/app#feed",
      icon: "sliders",
      title: "Feed Preferences",
      text: "Content, suggestions, sensitive content",
    },
    {
      id: "blocked",
      href: "/settings/blocked",
      icon: "profile",
      title: "Blocked Accounts",
      text: "Manage blocked users",
    },
    {
      id: "help",
      href: "/help",
      icon: "messages",
      title: "Help & Support",
      text: "Help center, contact us, report a problem",
    },
    {
      id: "about",
      href: "/about",
      icon: "info",
      title: "About Avenzo",
      text: "Version, terms, privacy policy",
    },
  ];

  const normalized = search.trim().toLowerCase();
  const visibleRows = normalized
    ? rows.filter((row) =>
        (row.title + " " + row.text).toLowerCase().includes(normalized)
      )
    : rows;
  const appearanceMatches =
    !normalized ||
    "appearance light dark system theme color".includes(normalized);

  async function saveProfileAccent(mode: "auto" | "custom", color = accentDraft) {
    if (!profile?.id || accentSaving) return;
    setAccentSaving(true); setThemeStatus("");
    const autoPalette = profileColors?.auto || (profileColors?.mode === "auto" ? profileColors : DEFAULT_THEME_COLORS);
    const next: ThemeColors = mode === "custom"
      ? { ...themeFromAccent(color, "custom", "custom"), mode: "custom", auto: autoPalette, custom: themeFromAccent(color, "custom", "custom") }
      : { ...autoPalette, mode: "auto", auto: autoPalette };
    const { error } = await supabase.from("profiles").update({ theme_colors: next }).eq("id", profile.id);
    if (error) setThemeStatus("Could not save profile accent color.");
    else { setProfileColors(next); setAccentDraft(next.primary); setThemeStatus(mode === "custom" ? "Custom profile accent saved." : "Auto-from-DP accent restored."); router.refresh(); }
    setAccentSaving(false);
  }

  async function changeTheme(theme: ThemePreference) {
    if (!mobileSettings || mobileSettings.theme === theme || themePending.current) return;
    themePending.current = true;
    setThemeSaving(true);

    const previous = mobileSettings;
    const next = { ...mobileSettings, theme };
    setMobileSettings(next);
    setThemeStatus("");
    applyAppPreferences(next);

    try {
      const { data, error } = await supabase
        .from("app_settings")
        .update({ theme })
        .eq("user_id", next.user_id)
        .select("user_id")
        .maybeSingle();

      if (error || data?.user_id !== next.user_id) {
        setMobileSettings(previous);
        applyAppPreferences(previous);
        setThemeStatus("Could not save theme.");
        return;
      }

      setThemeStatus("Theme saved.");
    } catch {
      setMobileSettings(previous);
      applyAppPreferences(previous);
      setThemeStatus("Could not save theme.");
    } finally {
      themePending.current = false;
      setThemeSaving(false);
    }
  }

  async function signOut() {
    await supabase.auth.signOut();
    router.replace("/login");
    router.refresh();
  }

  return (
    <>
      <div className="settings-mobile-reference">
        {profile && (
          <Link className="settings-mobile-profile-card" href="/settings/account">
            <AvatarImage
              src={avatarFor(profile)}
              alt={profile.display_name}
              size={108}
            />
            <span>
              <b className="verified-line">
                {profile.display_name}
                <VerifiedBadge verified={profile.verified} />
              </b>
              <small>@{profile.username}</small>
              {profile.bio && <em>{profile.bio}</em>}
            </span>
            <i aria-hidden="true">›</i>
          </Link>
        )}

        <label className="settings-mobile-search">
          <Icon name="search" size={18} />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value.slice(0, 80))}
            placeholder="Search settings..."
            aria-label="Search settings"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch("")}
              aria-label="Clear settings search"
            >
              <Icon name="close" size={14} />
            </button>
          )}
        </label>

        <div className="settings-mobile-list">
          {visibleRows.slice(0, 3).map((row) => (
            <Link key={row.id} href={row.href} className="settings-mobile-row">
              <span className="settings-mobile-row-icon">
                <Icon name={row.icon} size={21} />
              </span>
              <span>
                <b>{row.title}</b>
                <small>{row.text}</small>
              </span>
              <i>›</i>
            </Link>
          ))}

          {appearanceMatches && profile && (\n            <div className="settings-profile-accent">
              <div className="settings-profile-accent-head"><b>Profile accent</b><small>Auto from your DP or set a custom color.</small></div>
              <div className="settings-profile-accent-actions">
                <button type="button" className={!profileColors || profileColors.mode !== "custom" ? "active" : ""} onClick={() => void saveProfileAccent("auto")} disabled={accentSaving}>Auto from DP</button>
                <button type="button" className={profileColors?.mode === "custom" ? "active" : ""} onClick={() => void saveProfileAccent("custom")} disabled={accentSaving}>Custom</button>
                <label className="settings-accent-picker" aria-label="Custom accent color"><input type="color" value={accentDraft} onChange={e => setAccentDraft(e.target.value)} onBlur={() => profileColors?.mode === "custom" && void saveProfileAccent("custom", accentDraft)} /><span>{accentDraft.toUpperCase()}</span></label>
              </div>
            </div>
          )}\n\n          {appearanceMatches && mobileSettings && (
            <div className="settings-mobile-row settings-mobile-appearance">
              <span className="settings-mobile-row-icon">
                <Icon name="palette" size={21} />
              </span>
              <span>
                <b>Appearance</b>
                <small>Light mode, dark mode, theme color</small>
              </span>
              <div className="settings-theme-segment" role="group" aria-label="Appearance">
                {(["light", "dark", "system"] as const).map((theme) => (
                  <button
                    key={theme}
                    type="button"
                    className={mobileSettings.theme === theme ? "active" : ""}
                    onClick={() => void changeTheme(theme)}
                    disabled={themeSaving}
                  >
                    {theme === "light" ? "Light" : theme === "dark" ? "Dark" : "System"}
                  </button>
                ))}
              </div>
            </div>
          )}

          {visibleRows.slice(3).map((row) => (
            <Link key={row.id} href={row.href} className="settings-mobile-row">
              <span className="settings-mobile-row-icon">
                <Icon name={row.icon} size={21} />
              </span>
              <span>
                <b>{row.title}</b>
                <small>{row.text}</small>
              </span>
              <i>›</i>
            </Link>
          ))}

          {normalized && visibleRows.length === 0 && !appearanceMatches && (
            <div className="settings-mobile-empty">
              <Icon name="search" size={24} />
              <b>No settings found</b>
              <small>Try another setting name.</small>
            </div>
          )}
        </div>

        {themeStatus && (
          <div className="settings-mobile-status" role="status">
            {themeStatus}
          </div>
        )}

        {!normalized && (
          <button
            type="button"
            className="settings-mobile-logout"
            onClick={() => void signOut()}
          >
            <Icon name="logout" size={21} />
            <span>Log Out</span>
            <i>›</i>
          </button>
        )}
      </div>

      <div className="settings-desktop-hub">\n        {profile && <div className="settings-profile-accent settings-profile-accent-desktop">\n            <div className="settings-profile-accent">
              <div className="settings-profile-accent-head"><b>Profile accent</b><small>Auto from your DP or set a custom color.</small></div>
              <div className="settings-profile-accent-actions">
                <button type="button" className={!profileColors || profileColors.mode !== "custom" ? "active" : ""} onClick={() => void saveProfileAccent("auto")} disabled={accentSaving}>Auto from DP</button>
                <button type="button" className={profileColors?.mode === "custom" ? "active" : ""} onClick={() => void saveProfileAccent("custom")} disabled={accentSaving}>Custom</button>
                <label className="settings-accent-picker" aria-label="Custom accent color"><input type="color" value={accentDraft} onChange={e => setAccentDraft(e.target.value)} onBlur={() => profileColors?.mode === "custom" && void saveProfileAccent("custom", accentDraft)} /><span>{accentDraft.toUpperCase()}</span></label>
              </div>
            </div>
        </div> }
        <div className="settings-hub">
          <section>
            <div className="settings-group-label">{t("App").toUpperCase()}</div>
            <SettingsCard
              href="/settings/app"
              icon="settings"
              title={t("App Settings")}
              text="Appearance, language, notifications, feed, media and accessibility."
            />
          </section>

          <section>
            <div className="settings-group-label">{t("Account").toUpperCase()}</div>
            <SettingsCard
              href="/settings/account"
              icon="profile"
              title={t("Profile & Account")}
              text="Profile, username, security, privacy and account information."
            />
            <SettingsCard
              href="/settings/follow-requests"
              icon="activity"
              title="Follow Requests"
              text="Review pending requests for your private account."
            />
            <SettingsCard
              href="/settings/close-friends"
              icon="profile"
              title="Close Friends"
              text="Manage your private audience for Notes, Stories and private sharing."
            />
            <SettingsCard
              href="/settings/archive"
              icon="saved"
              title="Story Archive & Highlights"
              text="Manage archived Stories and keep selected moments on your profile."
            />
            <SettingsCard
              href="/settings/blocked"
              icon="activity"
              title={t("Blocked Accounts")}
              text="View and unblock accounts you have blocked."
            />
          </section>

          <section>
            <div className="settings-group-label">{t("Other").toUpperCase()}</div>
            <SettingsCard
              href="/help"
              icon="messages"
              title={t("Help & Support")}
              text="Get help with your account and AVENZO features."
            />
            <SettingsCard
              href="/about"
              icon="activity"
              title={t("About")}
              text="Learn about AVENZO."
            />
            <SettingsCard
              href="/terms"
              icon="activity"
              title={t("Terms")}
              text="Read the AVENZO terms."
            />
            <SettingsCard
              href="/privacy"
              icon="activity"
              title={t("Privacy Policy")}
              text="Understand how AVENZO handles your data."
            />
          </section>
        </div>
      </div>


    </>
  );
}
