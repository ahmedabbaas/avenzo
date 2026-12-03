"use client";

import { FormEvent, useEffect, useState } from "react";
import ThemeSwitch from "../../components/theme-switch";
import PasswordField from "../_components/password-field";
import BrandLogo from "../../components/brand-logo";
import Icon from "../../features/social/components/icon";
import TurnstileWidget, {
  readTurnstileToken,
  resetTurnstile,
} from "../_components/turnstile-widget";
import SiteFooter from "../_components/site-footer";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { isValidEmail } from "../../features/auth/validation";
import { Camera, Heart, MessageCircle, Sparkles } from "lucide-react";

export default function LoginPage() {
  const router = useRouter();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [status, setStatus] = useState("");
  const [identifierError, setIdentifierError] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const [rememberSession, setRememberSession] = useState(true);
  const [busy, setBusy] = useState(false);
  const [mfaRequired, setMfaRequired] = useState(false);
  const [mfaCode, setMfaCode] = useState("");

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const error = params.get("error");
    let nextStatus = "";

    if (error === "verify") nextStatus = "Verify your email before signing in.";
    if (error === "profile") nextStatus = "Your profile could not be loaded.";
    if (error === "confirmation") {
      nextStatus = "That confirmation link is invalid or expired.";
    }
    if (error === "backend") {
      nextStatus = "Account services are temporarily unavailable.";
    }
    if (error === "session") {
      nextStatus = "Your session expired. Sign in again to continue.";
    }
    if (params.get("registered") === "1") {
      nextStatus = "Account created. Check your email, then sign in.";
    }
    if (params.get("reset") === "1") {
      nextStatus = "Password updated. Sign in with your new password.";
    }
    if (params.get("deleted") === "1") {
      nextStatus = "Your AVENZO account has been deleted.";
    }
    const needsMfa = params.get("mfa") === "1";
    if (needsMfa) {
      nextStatus = "Enter your authenticator code to finish signing in.";
    }

    if (!nextStatus && !needsMfa) return;
    const timer = window.setTimeout(() => {
      if (needsMfa) setMfaRequired(true);
      if (nextStatus) setStatus(nextStatus);
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setStatus("");
    setIdentifierError("");
    setPasswordError("");

    const cleanIdentifier = identifier.trim();

    if (!cleanIdentifier) {
      setIdentifierError("Enter your username or email.");
      return;
    }

    if (cleanIdentifier.includes("@") && !isValidEmail(cleanIdentifier)) {
      setIdentifierError("Enter a valid email address.");
      return;
    }

    if (!password) {
      setPasswordError("Enter your password.");
      return;
    }

    setBusy(true);

    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          identifier: cleanIdentifier,
          password,
          rememberSession,
          turnstileToken: readTurnstileToken(),
        }),
      });

      const result = await response.json();

      if (!response.ok) {
        resetTurnstile();
        const message =
          response.status === 503
            ? "Account services are temporarily unavailable."
            : result.error || "Unable to sign in.";

        if (result.field === "identifier") {
          setIdentifierError(message);
        } else if (result.field === "password" || result.field === "credentials") {
          setPasswordError(message);
        } else {
          setStatus(message);
        }
        return;
      }

      if (result.requiresMfa) {
        setMfaRequired(true);
        setStatus("Enter your authenticator code to finish signing in.");
        return;
      }

      router.replace("/home");
    } catch {
      setStatus("Unable to reach AVENZO right now.");
    } finally {
      setBusy(false);
    }
  }

  async function verifyMfa(event: FormEvent) {
    event.preventDefault();

    if (mfaCode.length !== 6) {
      setStatus("Enter the 6-digit authenticator code.");
      return;
    }

    setBusy(true);
    setStatus("");

    try {
      const response = await fetch("/api/auth/mfa", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: mfaCode }),
      });
      const result = await response.json();

      if (!response.ok) {
        setStatus(result.error || "Unable to verify authenticator code.");
        return;
      }

      router.replace("/home");
      router.refresh();
    } catch {
      setStatus("Unable to verify two-factor authentication right now.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="ig-login-page">
      <div className="ig-login-backdrop" aria-hidden="true">
        <span className="ig-login-orb ig-login-orb-one" />
        <span className="ig-login-orb ig-login-orb-two" />
        <span className="ig-login-orb ig-login-orb-three" />
        <div className="ig-float-card ig-float-heart"><Heart size={19} fill="currentColor" /><span>Moments worth sharing</span></div>
        <div className="ig-float-card ig-float-camera"><Camera size={20} /><span>Capture your world</span></div>
        <div className="ig-float-card ig-float-chat"><MessageCircle size={19} /><span>Stay connected</span></div>
        <span className="ig-sparkle ig-sparkle-one"><Sparkles size={22} /></span>
        <span className="ig-sparkle ig-sparkle-two"><Sparkles size={15} /></span>
      </div>

      <section className="ig-login-card" aria-labelledby="ig-login-title">
        <div className="ig-login-brand">
          <div className="ig-login-logo"><BrandLogo size={48} priority /></div>
          <span>AVENZO</span>
        </div>

        <div className="ig-login-heading">
          <span className="ig-login-eyebrow">YOUR WORLD, TOGETHER</span>
          <h1 id="ig-login-title">{mfaRequired ? "One last step." : "Welcome back"}</h1>
          <p>{mfaRequired ? "Enter your authenticator code to continue." : "Connect with friends and share your moments."}</p>
        </div>

        <form className="ig-login-form" onSubmit={mfaRequired ? verifyMfa : submit}>
          {mfaRequired ? (
            <label className="ig-field" htmlFor="mfa-code">
              <span>AUTHENTICATOR CODE</span>
              <input
                id="mfa-code"
                value={mfaCode}
                onChange={(event) => setMfaCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
                inputMode="numeric"
                autoComplete="one-time-code"
                placeholder="000000"
                maxLength={6}
                required
              />
            </label>
          ) : (
            <>
              <label className="ig-field" htmlFor="identifier">
                <span>EMAIL OR USERNAME</span>
                <input
                  id="identifier"
                  value={identifier}
                  onChange={(event) => {
                    setIdentifier(event.target.value);
                    setIdentifierError("");
                    setStatus("");
                  }}
                  placeholder="Enter your email or username"
                  autoComplete="username"
                  spellCheck={false}
                  required
                  aria-invalid={Boolean(identifierError)}
                  aria-describedby={identifierError ? "identifier-error" : undefined}
                />
              </label>
              {identifierError && <p className="auth-field-error" id="identifier-error" role="alert">{identifierError}</p>}

              <PasswordField
                id="password"
                label="PASSWORD"
                value={password}
                onChange={(value) => {
                  setPassword(value);
                  setPasswordError("");
                  setStatus("");
                }}
                placeholder="Enter your password"
                autoComplete="current-password"
                error={passwordError}
              />

              <div className="ig-login-options">
                <label className="ig-remember">
                  <input
                    type="checkbox"
                    checked={rememberSession}
                    onChange={(event) => setRememberSession(event.target.checked)}
                  />
                  <span className="ig-checkmark" />
                  Remember me
                </label>
                <Link href="/forgot-password">Forgot password?</Link>
              </div>
              <TurnstileWidget action="login" />
            </>
          )}

          {status && <div className="auth-message ig-login-message" role="status">{status}</div>}

          <button
            className="ig-login-submit"
            disabled={busy || (mfaRequired ? mfaCode.length !== 6 : !identifier.trim() || !password)}
          >
            <span>{busy ? "Please wait..." : mfaRequired ? "Verify & Continue" : "Log in"}</span>
            <span className="ig-submit-arrow" aria-hidden="true">↗</span>
          </button>

          {mfaRequired && (
            <button
              type="button"
              className="ig-back-button"
              onClick={async () => {
                await fetch("/api/auth/logout", { method: "POST" }).catch(() => undefined);
                setMfaRequired(false);
                setMfaCode("");
                setStatus("");
              }}
            >
              Back to password login
            </button>
          )}
        </form>

        {!mfaRequired && (
          <>
            <div className="ig-divider"><span /> <b>OR</b> <span /></div>
            <button type="button" className="ig-google-button" onClick={() => setStatus("Google sign-in is not connected in this frontend-only design.")}>
              <svg viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 24.5c0-1.4-.1-2.8-.4-4.1H24v7.8h11a9.4 9.4 0 0 1-4.1 6.2v5.1h6.6c3.9-3.6 6.1-8.8 6.1-15Z"/><path fill="#FF3D00" d="M24 44c5.5 0 10.1-1.8 13.5-4.9l-6.6-5.1c-1.8 1.2-4 1.9-6.9 1.9-5.3 0-9.8-3.6-11.4-8.4H5.8v5.3A20 20 0 0 0 24 44Z"/><path fill="#4CAF50" d="M12.6 27.5a12 12 0 0 1 0-7v-5.3H5.8a20 20 0 0 0 0 17.6l6.8-5.3Z"/><path fill="#1976D2" d="M24 12.1c3 0 5.7 1 7.8 3.1l5.8-5.8C34.1 6.1 29.5 4 24 4A20 20 0 0 0 5.8 15.2l6.8 5.3c1.6-4.8 6.1-8.4 11.4-8.4Z"/></svg>
              Continue with Google
            </button>
            <p className="ig-signup-prompt">Don’t have an account? <Link href="/signup">Sign up</Link></p>
          </>
        )}
        {mfaRequired && <p className="ig-signup-prompt">Two-factor verification keeps your account safe.</p>}
      </section>

      <footer className="ig-login-footer">
        <span>© 2026 AVENZO</span>
        <span>SHARE YOUR WORLD</span>
      </footer>
    </main>
  );
}
