"use client";

import { FormEvent, useEffect, useState } from "react";

type Mode = "login" | "signup" | "forgot";

declare global {
  interface Window {
    turnstile?: {
      render: (el: HTMLElement, options: Record<string, unknown>) => string;
      reset: (id?: string) => void;
    };
  }
}

function EyeIcon({ crossed = false }: { crossed?: boolean }) {
  return <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{crossed ? <><path d="m3 3 18 18"/><path d="M10.6 10.6a2 2 0 0 0 2.8 2.8"/><path d="M9.9 5.2A11 11 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3.1 3.9M6.2 6.2C3.5 8 2 12 2 12s3.6 7 10 7a10 10 0 0 0 4-.8"/></> : <><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></>}</svg>;
}

export default function AuthExperience() {
  const [mode, setMode] = useState<Mode>("login");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [remember, setRemember] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [success, setSuccess] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState("");
  const [avatarName, setAvatarName] = useState("");
  const siteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;

  useEffect(() => {
    if (!siteKey) return;
    const scriptId = "avenzo-turnstile-script";
    let widgetId: string | undefined;
    const render = () => {
      const host = document.getElementById("avenzo-turnstile");
      if (!host || !window.turnstile || widgetId) return;
      widgetId = window.turnstile.render(host, {
        sitekey: siteKey,
        theme: "light",
        callback: (token: string) => setTurnstileToken(token),
        "expired-callback": () => setTurnstileToken(""),
        "error-callback": () => setTurnstileToken(""),
      });
    };
    let script = document.getElementById(scriptId) as HTMLScriptElement | null;
    if (!script) {
      script = document.createElement("script");
      script.id = scriptId;
      script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
      script.async = true;
      script.defer = true;
      document.head.appendChild(script);
    }
    script.addEventListener("load", render);
    const timer = window.setInterval(render, 300);
    return () => { script?.removeEventListener("load", render); window.clearInterval(timer); };
  }, [siteKey, mode]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    setSuccess(false);
    const values = new FormData(event.currentTarget);
    try {
      let response: Response;
      if (mode === "login") {
        response = await fetch("/api/auth/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            identifier: values.get("identifier"),
            password: values.get("password"),
            rememberSession: remember,
            turnstileToken,
          }),
        });
      } else if (mode === "signup") {
        values.set("turnstileToken", turnstileToken);
        response = await fetch("/api/auth/signup", { method: "POST", body: values });
      } else {
        response = await fetch("/api/auth/forgot-password", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: values.get("email"), turnstileToken }),
        });
      }
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Something went wrong. Please try again.");
      setSuccess(true);
      if (mode === "login") {
        setMessage(result.requiresMfa ? "Password verified. Complete your second verification step." : "Signed in. Opening your Avenzo space…");
        if (!result.requiresMfa) window.location.assign("/home");
      } else if (mode === "signup") {
        setMessage("Account created. Check your inbox and verify your email before signing in." + (result.avatarWarning ? " " + result.avatarWarning : ""));
      } else {
        setMessage(result.message || "If an account exists for that email, a password reset link has been sent.");
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Account services are temporarily unavailable.");
    } finally {
      setBusy(false);
    }
  }

  function switchMode(next: Mode) {
    setMode(next); setMessage(""); setSuccess(false); setTurnstileToken("");
    setShowPassword(false); setShowConfirm(false); setAvatarName("");
  }

  return (
    <main className="auth-v3">
      <div className="auth-v3-glow auth-v3-glow-a" />
      <div className="auth-v3-glow auth-v3-glow-b" />
      <header className="auth-v3-header">
        <a className="auth-v3-brand" href="/" aria-label="Avenzo home">
          <img src="/avenzo-mark.svg" alt="" />
          <span>avenzo<span className="auth-v3-brand-dot">.</span></span>
        </a>
        <span className="auth-v3-header-note">YOUR PEOPLE. YOUR SPACE.</span>
      </header>

      <section className="auth-v3-center">
        <div className="auth-v3-card">
          <div className="auth-v3-logo"><img src="/avenzo-mark.svg" alt="Avenzo" /></div>
          <div className="auth-v3-heading">
            <p className="auth-v3-kicker">{mode === "login" ? "WELCOME BACK" : mode === "signup" ? "JOIN AVENZO" : "ACCOUNT RECOVERY"}</p>
            <h1>{mode === "login" ? "Welcome back" : mode === "signup" ? "Create your account" : "Reset your password"}</h1>
            <p>{mode === "login" ? "Sign in to pick up where you left off." : mode === "signup" ? "Your corner of the internet starts here." : "We’ll email you a secure reset link."}</p>
          </div>

          {mode !== "forgot" && <div className="auth-v3-tabs" role="tablist" aria-label="Account action">
            <button type="button" role="tab" aria-selected={mode === "login"} className={mode === "login" ? "active" : ""} onClick={() => switchMode("login")}>Sign in</button>
            <button type="button" role="tab" aria-selected={mode === "signup"} className={mode === "signup" ? "active" : ""} onClick={() => switchMode("signup")}>Create account</button>
          </div>}

          <form className="auth-v3-form" onSubmit={submit}>
            {mode === "signup" && <>
              <label htmlFor="fullName">FULL NAME</label>
              <input id="fullName" name="fullName" placeholder="Your full name" autoComplete="name" maxLength={80} required />
              <label htmlFor="username">USERNAME</label>
              <div className="auth-v3-prefix"><span>@</span><input id="username" name="username" placeholder="username" autoComplete="username" minLength={3} maxLength={30} pattern="[A-Za-z0-9._]{3,30}" required /></div>
            </>}

            <label htmlFor={mode === "login" ? "identifier" : "email"}>{mode === "login" ? "EMAIL OR USERNAME" : "EMAIL ADDRESS"}</label>
            <input id={mode === "login" ? "identifier" : "email"} name={mode === "login" ? "identifier" : "email"} type={mode === "login" ? "text" : "email"} placeholder={mode === "login" ? "name@example.com or username" : "name@example.com"} autoComplete={mode === "login" ? "username" : "email"} required />

            {mode === "signup" && <>
              <label htmlFor="phone">PHONE NUMBER <span className="auth-v3-optional">OPTIONAL</span></label>
              <input id="phone" name="phone" type="tel" placeholder="+92 300 0000000" autoComplete="tel" maxLength={24} />
              <label htmlFor="avatar">PROFILE PHOTO <span className="auth-v3-optional">OPTIONAL</span></label>
              <label className="auth-v3-upload" htmlFor="avatar"><span className="auth-v3-upload-icon">＋</span><span>{avatarName || "Choose a profile picture"}</span><span className="auth-v3-upload-hint">UP TO 5 MB</span></label>
              <input className="auth-v3-file" id="avatar" name="avatar" type="file" accept="image/jpeg,image/png,image/webp,image/gif" onChange={e => setAvatarName(e.target.files?.[0]?.name || "")} />
            </>}

            {mode !== "forgot" && <>
              <label htmlFor="password">PASSWORD</label>
              <div className="auth-v3-password">
                <input id="password" name="password" type={showPassword ? "text" : "password"} placeholder={mode === "signup" ? "At least 8 characters" : "Enter your password"} autoComplete={mode === "login" ? "current-password" : "new-password"} minLength={mode === "signup" ? 8 : undefined} required />
                <button type="button" onClick={() => setShowPassword(!showPassword)} aria-label={showPassword ? "Hide password" : "Show password"}><EyeIcon crossed={showPassword} /></button>
              </div>
              {mode === "signup" && <>
                <label htmlFor="confirmPassword">CONFIRM PASSWORD</label>
                <div className="auth-v3-password">
                  <input id="confirmPassword" name="confirmPassword" type={showConfirm ? "text" : "password"} placeholder="Enter password again" autoComplete="new-password" minLength={8} required />
                  <button type="button" onClick={() => setShowConfirm(!showConfirm)} aria-label={showConfirm ? "Hide confirm password" : "Show confirm password"}><EyeIcon crossed={showConfirm} /></button>
                </div>
              </>}
            </>}

            {mode === "login" && <div className="auth-v3-options">
              <label className="auth-v3-remember"><input type="checkbox" checked={remember} onChange={e => setRemember(e.target.checked)} /><span />Remember me</label>
              <button type="button" className="auth-v3-text-button" onClick={() => switchMode("forgot")}>Forgot password?</button>
            </div>}
            {mode === "signup" && <p className="auth-v3-terms">A verification link will be sent to your email. You’ll need to verify it before signing in.</p>}
            {mode === "forgot" && <p className="auth-v3-terms">For your security, we’ll show the same confirmation whether or not that email has an account.</p>}

            {siteKey && <div id="avenzo-turnstile" className="auth-v3-turnstile" />}
            {message && <div className={success ? "auth-v3-message success" : "auth-v3-message"} role="status">{message}</div>}
            <button className="auth-v3-submit" type="submit" disabled={busy || Boolean(siteKey && !turnstileToken)}>
              <span>{busy ? "Please wait…" : mode === "login" ? "Sign in" : mode === "signup" ? "Create account" : "Send reset link"}</span>
              <span className="auth-v3-submit-arrow" aria-hidden="true">↗</span>
            </button>
          </form>

          <div className="auth-v3-bottom">
            {mode === "forgot" ? <><span>Remembered your password?</span><button type="button" onClick={() => switchMode("login")}>Back to sign in</button></> :
              mode === "login" ? <><span>Don’t have an account?</span><button type="button" onClick={() => switchMode("signup")}>Sign up</button></> :
              <><span>Already have an account?</span><button type="button" onClick={() => switchMode("login")}>Sign in</button></>}
          </div>
        </div>
        <p className="auth-v3-footnote"><span>AVENZO</span><i /> A MORE PERSONAL SOCIAL SPACE</p>
      </section>
      <footer className="auth-v3-footer"><span>© 2026 AVENZO</span><span>BUILT AROUND YOUR WORLD</span></footer>
    </main>
  );
}
