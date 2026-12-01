"use client";

import type { ReactNode, CSSProperties } from "react";\nimport { createClient } from "../../../lib/supabase/client";\nimport { extractThemeFromImage } from "../lib/profile-theme";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import AvatarImage from "./avatar-image";
import Icon from "./icon";
import { formatProfileStat, normalizeProfileWebsite } from "../lib/profile";
import type { ProfileStats } from "../types";\nimport { resolveAvatarTheme, type AvatarTheme } from "../lib/avatar-theme";\nimport { DEFAULT_THEME_COLORS, type ThemeColors } from "../lib/profile-theme";

function useAnimatedStat(value: number) {
  const [count, setCount] = useState(0);
  useEffect(() => {
    const target = Math.max(0, Number(value) || 0);
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setCount(target);
      return;
    }
    let frame = 0;
    const started = performance.now();
    const duration = 850;
    const tick = (now: number) => {
      const progress = Math.min(1, (now - started) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setCount(Math.round(target * eased));
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value]);
  return count;
}

export default function ProfileHeader({ profile, avatar, stats, followersHref, followingHref, actions, onAddStory, notice, verified }: {
  profile: { username: string; display_name: string; bio: string; website?: string | null; theme_colors?: ThemeColors | null };
  avatar: string;
  stats: ProfileStats;
  followersHref: string;
  followingHref: string;
  actions: ReactNode;
  onAddStory?: () => void;
  notice?: string;
  verified?: boolean;
}) {
  const website = normalizeProfileWebsite(profile.website);\n  const headerRef = useRef<HTMLElement>(null);\n  const theme = resolveAvatarTheme(themeColors);\n  const themeStyle = { "--theme-primary": theme.primary, "--theme-dark": theme.dark, "--theme-light": theme.light, "--theme-glow": theme.glow, "--theme-bg": theme.background, "--theme-text": theme.text } as React.CSSProperties;\n  const resolveTheme = (stored?: ThemeColors | null) => stored?.mode === "custom" ? (stored.custom || stored) : (stored?.auto || stored || DEFAULT_THEME_COLORS);\n  const [theme, setTheme] = useState<ThemeColors>(resolveTheme(profile.theme_colors));\n  useEffect(() => {\n    if (profile.theme_colors) { setTheme(resolveTheme(profile.theme_colors)); return; }\n    let active = true;\n    void extractThemeFromImage(avatar).then(async colors => {\n      if (!active) return; setTheme(colors);\n      if (themeOwner && profileId && colors.source === "avatar") {\n        const client = createClient();\n        await client.from("profiles").update({ theme_colors: { ...colors, mode: "auto", auto: colors } }).eq("id", profileId);\n      }\n    });\n    return () => { active = false; };\n  }, [avatar, profile.theme_colors, profileId, themeOwner]);\n  const themeStyle = { "--theme-primary": theme.primary, "--theme-dark": theme.dark, "--theme-light": theme.light, "--theme-glow": theme.glow, "--theme-background": theme.background, "--theme-text": theme.text } as CSSProperties;\n  useEffect(() => { const root = headerRef.current?.closest(".profile-page"); if (!root) return; Object.entries(themeStyle).forEach(([key,value]) => root.setAttribute("style", (root.getAttribute("style") || "") + key + ":" + String(value) + ";")); return () => { Object.keys(themeStyle).forEach(key => (root as HTMLElement).style.removeProperty(key)); }; }, [theme.primary,theme.dark,theme.light,theme.glow,theme.background,theme.text]);
  const posts = useAnimatedStat(stats.posts);
  const followers = useAnimatedStat(stats.followers);
  const following = useAnimatedStat(stats.following);
  const [coverOffset, setCoverOffset] = useState(0);
  useEffect(() => {
    const onScroll = () => setCoverOffset(Math.min(28, Math.max(-28, window.scrollY * 0.08)));
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  return <section ref={headerRef} className="profile-header-premium avz-profile-header" aria-label="Profile overview" style={themeStyle}>
    <div className="avz-profile-cover" style={{ transform: `translateY(${coverOffset}px)` }} aria-hidden="true">
      <div className="avz-profile-cover-art" />
      <span className="avz-profile-cover-glow" />
    </div>
    <div className="profile-header-avatar avz-profile-avatar">
      <div className="avz-profile-avatar-ring"><AvatarImage src={avatar} alt={profile.display_name} size={180} /></div>
      {onAddStory && <button type="button" aria-label="Add moment" onClick={onAddStory}><Icon name="plus" size={15} /></button>}
    </div>
    <div className="profile-header-identity avz-profile-identity">
      <h1>{profile.display_name}{verified && <span className="avz-verified-shimmer" title="Verified account" aria-label="Verified account"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 1.8 14.7 4l3.4-.1 1.1 3.2 2.8 2-1 3.3 1 3.3-2.8 2-1.1 3.2-3.4-.1L12 22l-2.7-2.2-3.4.1-1.1-3.2-2.8-2 1-3.3-1-3.3 2.8-2 1.1-3.2 3.4.1z" fill="currentColor"/><path d="m7.5 12.1 2.8 2.7 6.2-6.2" fill="none" stroke="#10220a" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"/></svg></span>}</h1>
      <span>@{profile.username}</span>
      {profile.bio && <p>{profile.bio}</p>}
      {website && <a className="profile-header-website" href={website.href} target="_blank" rel="noopener noreferrer nofollow"><Icon name="link" size={16} /><span>{website.label}</span></a>}
    </div>
    <div className="profile-header-stats avz-profile-stats" aria-label="Profile statistics">
      <span><b>{formatProfileStat(posts)}</b><small>Posts</small></span>
      <Link href={followersHref}><b>{formatProfileStat(followers)}</b><small>Followers</small></Link>
      <Link href={followingHref}><b>{formatProfileStat(following)}</b><small>Following</small></Link>
    </div>
    <div className="profile-header-actions">{actions}</div>
    {notice && <p className="profile-header-notice" role="status">{notice}</p>}
  </section>;
}
