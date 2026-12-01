/* eslint-disable @next/next/no-img-element */
"use client";

import { type ChangeEvent, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { DEFAULT_THEME_COLORS, extractThemeFromImage, resolveProfileTheme, themeFromAccent, type ThemeColors } from "../../social/lib/profile-theme";
import { createClient } from "../../../lib/supabase/client";
import {
  AVATAR_MAX_BYTES,
  BIO_MAX_LENGTH,
  DISPLAY_NAME_MAX_LENGTH,
  isValidDisplayName,
  isValidEmail,
  isValidPassword,
  isValidUsername,
  normalizeEmail,
  normalizeUsername,
} from "../../auth/validation";
import AvatarImage from "../../social/components/avatar-image";
import { avatarFor } from "../../social/lib/profile";
import type { PrivacySettings } from "../types";
import { useUiTranslation } from "../lib/i18n";
import { extractThemeFromImage } from "../../social/lib/profile-theme";

type AccountProfile = {
  id: string;
  username: string;
  display_name: string;
  bio: string;
  avatar_url: string | null;
  website: string;
  gender: string | null;
  date_of_birth: string | null;
  verified: boolean;
  created_at: string;
  theme_colors: ThemeColors | null;
};

type UsernameState = "idle" | "checking" | "available" | "taken" | "invalid" | "error";

function Section({
  id,
  title,
  text,
  children,
}: {
  id?: string;
  title: string;
  text: string;
  children: React.ReactNode;
}) {
  return (
    <section id={id} className="settings-form-section">
      <div className="settings-form-head">
        <h2>{title}</h2>
        <p>{text}</p>
      </div>
      <div className="settings-form-body">{children}</div>
    </section>
  );
}

function AudienceSelect({
  label,
  value,
  onChange,
}: {
  label: string;
  value: PrivacySettings["who_can_follow"];
  onChange: (value: PrivacySettings["who_can_follow"]) => void;
}) {
  return (
    <label className="settings-field settings-field-row">
      <span>{label}</span>
      <select
        value={value}
        onChange={(event) =>
          onChange(event.target.value as PrivacySettings["who_can_follow"])
        }
      >
        <option value="everyone">Everyone</option>
        <option value="people_i_follow">People I follow</option>
        <option value="no_one">No one</option>
      </select>
    </label>
  );
}

export default function AccountSettingsForm({
  initialProfile,
  initialPrivacy,
  email,
  phone,
}: {
  initialProfile: AccountProfile;
  initialPrivacy: PrivacySettings;
  email: string;
  phone: string;
}) {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const t = useUiTranslation();

  const [profile, setProfile] = useState(initialProfile);
  const [themeColors, setThemeColors] = useState<ThemeColors>(resolveProfileTheme(initialProfile.theme_colors));
  const [customAccent, setCustomAccent] = useState(initialProfile.theme_colors?.mode === "custom" ? initialProfile.theme_colors.primary : "#c6ff45");
  const legacyThemeAttempted = useRef(false);
  const [privacy, setPrivacy] = useState(initialPrivacy);
  const [name, setName] = useState(initialProfile.display_name);
  const [username, setUsername] = useState(initialProfile.username);
  const [savedUsername, setSavedUsername] = useState(initialProfile.username);
  const [bio, setBio] = useState(initialProfile.bio || "");
  const [website, setWebsite] = useState(initialProfile.website || "");
  const [gender, setGender] = useState(initialProfile.gender || "");
  const [dob, setDob] = useState(initialProfile.date_of_birth || "");
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreview, setAvatarPreview] = useState("");
  const [usernameState, setUsernameState] = useState<UsernameState>("idle");
  const [profileStatus, setProfileStatus] = useState("");
  const [profileSaving, setProfileSaving] = useState(false);

  const [emailValue, setEmailValue] = useState(email);
  const [emailStatus, setEmailStatus] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [securityStatus, setSecurityStatus] = useState("");
  const [securityBusy, setSecurityBusy] = useState(false);

  const [mfaFactorId, setMfaFactorId] = useState("");
  const [mfaQrCode, setMfaQrCode] = useState("");
  const [mfaCode, setMfaCode] = useState("");
  const [mfaVerified, setMfaVerified] = useState(false);

  const [privacyStatus, setPrivacyStatus] = useState("");
  const [privacySaving, setPrivacySaving] = useState(false);

  const [deactivateConfirm, setDeactivateConfirm] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteValue, setDeleteValue] = useState("");
  const [dangerStatus, setDangerStatus] = useState("");
  const [dangerBusy, setDangerBusy] = useState(false);

  useEffect(() => {
    if (
      username === savedUsername ||
      !isValidUsername(username)
    ) {
      return;
    }

    let active = true;
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch(
          "/api/auth/username?username=" + encodeURIComponent(username),
          { cache: "no-store" }
        );
        const result = await response.json();

        if (!active) return;

        if (!response.ok) {
          setUsernameState("error");
          return;
        }

        setUsernameState(result.available ? "available" : "taken");
      } catch {
        if (active) setUsernameState("error");
      }
    }, 350);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [username, savedUsername]);

  useEffect(() => {
    let active = true;

    void supabase.auth.mfa.listFactors().then(({ data }) => {
      if (!active) return;
      const verified = data?.totp?.find((factor) => factor.status === "verified");
      if (verified) {
        setMfaFactorId(verified.id);
        setMfaVerified(true);
      }
    });

    return () => {
      active = false;
    };
  }, [supabase]);

  useEffect(() => {
    if (legacyThemeAttempted.current || profile.theme_colors || !profile.avatar_url) return;
    legacyThemeAttempted.current = true;
    let active = true;
    void extractThemeFromImage(profile.avatar_url).then(async (palette) => {
      if (!active) return;
      setThemeColors(palette);
      const { error } = await supabase.from("profiles").update({ theme_colors: palette }).eq("id", profile.id);
      if (!error && active) setProfile((current) => ({ ...current, theme_colors: palette }));
    });
    return () => { active = false; };
  }, [profile.id, profile.avatar_url, profile.theme_colors, supabase]);

  async function setAccentMode(mode: "auto" | "custom") {
    const autoPalette = profile.theme_colors?.auto || (themeColors.mode === "auto" ? themeColors : DEFAULT_THEME_COLORS);
    const next = mode === "custom" ? { ...themeFromAccent(customAccent, "custom", "custom"), auto: autoPalette } : { ...autoPalette, mode: "auto" as const };
    setThemeColors(next);
    const { error } = await supabase.from("profiles").update({ theme_colors: next }).eq("id", profile.id);
    if (error) setProfileStatus("Could not save profile accent.");
    else { setProfile((current) => ({ ...current, theme_colors: next })); setProfileStatus("Profile accent saved."); }
  }
  async function updateCustomAccent(hex: string) {
    setCustomAccent(hex);
    if (themeColors.mode !== "custom") return;
    const next = { ...themeFromAccent(hex, "custom", "custom"), auto: profile.theme_colors?.auto || (themeColors.mode === "auto" ? themeColors : DEFAULT_THEME_COLORS) };
    setThemeColors(next);
    const { error } = await supabase.from("profiles").update({ theme_colors: next }).eq("id", profile.id);
    if (!error) setProfile((current) => ({ ...current, theme_colors: next }));
    else setProfileStatus("Could not save custom accent.");
  }

  function chooseAvatar(event: ChangeEvent<HTMLInputElement>) {
    const picked = event.target.files?.[0] || null;

    if (avatarPreview) URL.revokeObjectURL(avatarPreview);

    if (!picked) {
      setAvatarFile(null);
      setAvatarPreview("");
      return;
    }

    if (!picked.type.startsWith("image/") || picked.size > AVATAR_MAX_BYTES) {
      setProfileStatus("Profile picture must be an image up to 5 MB.");
      event.target.value = "";
      return;
    }

    setAvatarFile(picked);
    setAvatarPreview(URL.createObjectURL(picked));
    setProfileStatus("");
  }

  async function saveProfile() {
    const cleanName = name.trim();
    const cleanBio = bio.trim();
    const cleanWebsite = website.trim();

    if (!isValidDisplayName(cleanName)) {
      setProfileStatus("Full name must be 1–80 characters.");
      return;
    }

    if (cleanBio.length > BIO_MAX_LENGTH) {
      setProfileStatus("Bio must be 160 characters or less.");
      return;
    }

    if (username !== savedUsername) {
      if (!isValidUsername(username)) {
        setProfileStatus("Username must be 3–30 characters using letters, numbers, underscores or periods.");
        return;
      }
      if (usernameState !== "available") {
        setProfileStatus(
          usernameState === "taken"
            ? "This username is already taken. Please choose another one."
            : "Wait for username availability to finish checking."
        );
        return;
      }
    }

    if (cleanWebsite && cleanWebsite.length > 2048) {
      setProfileStatus("Website URL is too long.");
      return;
    }

    setProfileSaving(true);
    setProfileStatus("");

    try {
      let avatarUrl = profile.avatar_url || "";
      let nextThemeColors: ThemeColors = profile.theme_colors || DEFAULT_THEME_COLORS;

      if (avatarFile) {
        const ext =
          avatarFile.name
            .split(".")
            .pop()
            ?.toLowerCase()
            .replace(/[^a-z0-9]/g, "")
            .slice(0, 8) || "jpg";

        const path =
          profile.id + "/avatars/" + crypto.randomUUID() + "." + ext;

        const { error: uploadError } = await supabase.storage
          .from("media")
          .upload(path, avatarFile, {
            contentType: avatarFile.type,
            upsert: false,
          });

        if (uploadError) throw uploadError;
        avatarUrl = supabase.storage.from("media").getPublicUrl(path).data.publicUrl;
        const autoPalette = await extractThemeFromImage(avatarFile);
        nextThemeColors = profile.theme_colors?.mode === "custom"
          ? { ...themeFromAccent(profile.theme_colors.primary, "custom", "custom"), auto: autoPalette }
          : { ...autoPalette, mode: "auto", auto: autoPalette };
      }

