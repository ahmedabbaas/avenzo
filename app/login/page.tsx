"use client";

import { FormEvent, useEffect, useState } from "react";
import PasswordField from "../_components/password-field";
import Image from "next/image";
import { ArrowUpRight, Globe2, ShieldCheck } from "lucide-react";
import "./studio-access.css";
import TurnstileWidget, {
  readTurnstileToken,
  resetTurnstile,
} from "../_components/turnstile-widget";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { isValidEmail } from "../../features/auth/validation";
import ThemeSwitch from "../../components/theme-switch";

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
    <main className="studio-access">
      <section className="studio-access-visual" aria-label="About AVENZO">
        <div className="studio-access-brand">
          <Image src="/avenzo-logo-premium.png" alt="" width={48} height={48} priority />
          <span>AVENZO<span className="studio-access-dot">.</span></span>
        </div>
        <div className="studio-access-editorial">
          <div className="studio-access-kicker"><span /> THE SOCIAL SPACE</div>
          <p>Good company.<br /><em>On your terms.</em></p>
          <div className="studio-access-caption">A place for your people, the everyday moments and everything worth sharing.</div>
        </div>
        <div className="studio-access-visual-footer"><span>AVENZO / WEB</span><Globe2 size={18} aria-hidden="true" /></div>
      </section>
      <section className="studio-access-side" aria-labelledby="studio-access-title">
        <header className="studio-access-top">
          <div className="studio-access-mobile-brand"><Image src="/avenzo-logo-premium.png" alt="" width={46} height={46} priority /><span>AVENZO.</span></div>
          <ThemeSwitch />
        </header>
        <div className="studio-access-form-wrap">
          <div className="studio-access-micro"><ShieldCheck size={16} aria-hidden="true" /> {mfaRequired ? "TWO-STEP VERIFICATION" : "YOUR ACCOUNT"}</div>
          <div className="studio-access-heading">
            <h1 id="studio-access-title">{mfaRequired ? "One last step." : "Welcome back."}</h1>
            <p>{mfaRequired ? "Enter the six-digit code from your authenticator app." : "Sign in to catch up with your people."}</p>
          </div>
        <form className="studio-access-form" onSubmit={mfaRequired ? verifyMfa : submit}>
          {mfaRequired ? (
            <label className="studio-access-field" htmlFor="mfa-code">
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
              <label className="studio-access-field" htmlFor="identifier">
                <span>Email or username</span>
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
                label="Password"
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

              <div className="studio-access-options">
                <label className="studio-access-remember">
                  <input
                    type="checkbox"
                    checked={rememberSession}
                    onChange={(event) => setRememberSession(event.target.checked)}
                  />

                  Remember me
                </label>
                <Link href="/forgot-password">Forgot password?</Link>
              </div>
              <TurnstileWidget action="login" />
            </>
          )}

          {status && <div className="studio-access-status" role="status">{status}</div>}

          <button
            className="studio-access-submit"
            disabled={busy || (mfaRequired ? mfaCode.length !== 6 : !identifier.trim() || !password)}
          >
            <span>{busy ? "Please wait…" : mfaRequired ? "Verify & Continue" : "Log in"}</span>
            <ArrowUpRight size={19} aria-hidden="true" />
          </button>

          {mfaRequired && (
            <button
              type="button"
              className="studio-access-back"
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
          <p className="studio-access-signup">New to Avenzo? <Link href="/signup">Create an account</Link></p>
        )}
        {mfaRequired && <p className="studio-access-signup">Your account is protected with two-factor verification.</p>}
        </div>
        <footer className="studio-access-footer">
          <Link href="/privacy">Privacy</Link><Link href="/terms">Terms</Link><span>AVENZO</span>
        </footer>
      </section>
    </main>
  );
}
