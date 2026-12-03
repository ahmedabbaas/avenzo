"use client";

import { FormEvent, useEffect, useState } from "react";

type Mode = "login" | "signup";

declare global {
  interface Window {
    turnstile?: {
      render: (el: HTMLElement, options: Record<string, unknown>) => string;
      reset: (id?: string) => void;
    };
  }
}

function EyeIcon({ crossed = false }: { crossed?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      {crossed ? <><path d="m3 3 18 18" /><path d="M10.6 10.6a2 2 0 0 0 2.8 2.8" /><path d="M9.9 5.2A11 11 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3.1 3.9M6.2 6.2C3.5 8 2 12 2 12s3.6 7 10 7a10 10 0 0 0 4-.8" /></> : <><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" /></>}
    </svg>
  );
}

export default function AuthExperience() {
  const [mode, setMode] = useState<Mode>("login");
  const [showPassword, setShowPassword] = useState(false);
  const [remember, setRemember] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [success, setSuccess] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState("");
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
        theme: "dark",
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
    return () => {
      script?.removeEventListener("load", render);
      window.clearInterval(timer);
    };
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
      } else {
        values.set("turnstileToken", turnstileToken);
        response = await fetch("/api/auth/signup", { method: "POST", body: values });
      }
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Something went wrong. Please try again.");
      setSuccess(true);
      setMessage(
        mode === "login"
          ? result.requiresMfa
            ? "Password verified. Complete your second verification step."
            : "Signed in. Opening your account…"
          : result.requiresVerification
            ? "Your account is ready. Check your email to verify it."
            : "Your account has been created."
      );
      if (mode === "login" && !result.requiresMfa) window.location.assign("/home");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Account services are temporarily unavailable.");
    } finally {
      setBusy(false);
    }
  }

  function switchMode(next: Mode) {
    setMode(next);
    setMessage("");
    setSuccess(false);
    setTurnstileToken("");
    setShowPassword(false);
  }

  return (
    <main className="auth-v2">
      <header className="auth-v2-header">
        <a className="auth-v2-brand" href="/" aria-label="Avenzo home">
          <img src="/avenzo-mark.svg" alt="" />
          <span>avenzo</span>
        </a>
        <span className="auth-v2-header-note">A PLACE TO BE YOURSELF</span>
      </header>

      <section className="auth-v2-main">
        <aside className="auth-v2-intro">
          <div className="auth-v2-intro-top">
            <span className="auth-v2-index">01 / YOUR SPACE</span>
            <span className="auth-v2-rule" />
          </div>
          <div className="auth-v2-copy">
            <p className="auth-v2-overline">SOCIAL, WITH MORE MEANING.</p>
            <h1>Stay close<br />to <span>your world.</span></h1>
            <p className="auth-v2-description">The people, ideas and moments you want to keep around. They belong here.</p>
          </div>
          <div className="auth-v2-bottom">
            <div className="auth-v2-monogram">A<span>.</span></div>
            <p>Make it yours.<br />Make it Avenzo.</p>
          </div>
        </aside>

        <section className="auth-v2-panel" aria-label="Account access">
          <div className="auth-v2-form-wrap">
            <div className="auth-v2-heading">
              <p>{mode === "login" ? "WELCOME BACK" : "GET STARTED"}</p>
              <h2>{mode === "login" ? "Sign in" : "Create your account"}</h2>
              <span>{mode === "login" ? "Good to have you back." : "A few details and you're in."}</span>
            </div>

            <div className="auth-v2-tabs" role="tablist" aria-label="Choose account action">
              <button type="button" role="tab" aria-selected={mode === "login"} className={mode === "login" ? "selected" : ""} onClick={() => switchMode("login")}>Sign in</button>
              <button type="button" role="tab" aria-selected={mode === "signup"} className={mode === "signup" ? "selected" : ""} onClick={() => switchMode("signup")}>Create account</button>
            </div>

            <form className="auth-v2-form" onSubmit={submit}>
              {mode === "signup" && <>
                <label htmlFor="fullName">Full name</label>
                <input id="fullName" name="fullName" placeholder="Your name" autoComplete="name" maxLength={80} required />
                <label htmlFor="username">Username</label>
                <div className="auth-v2-input-prefix"><span>@</span><input id="username" name="username" placeholder="username" autoComplete="username" minLength={3} maxLength={30} required /></div>
              </>}

              <label htmlFor={mode === "login" ? "identifier" : "email"}>{mode === "login" ? "Username or email" : "Email address"}</label>
              <input id={mode === "login" ? "identifier" : "email"} name={mode === "login" ? "identifier" : "email"} type={mode === "login" ? "text" : "email"} placeholder={mode === "login" ? "Enter username or email" : "name@example.com"} autoComplete={mode === "login" ? "username" : "email"} required />

              <label htmlFor="password">Password</label>
              <div className="auth-v2-password">
                <input id="password" name="password" type={showPassword ? "text" : "password"} placeholder="Enter your password" autoComplete={mode === "login" ? "current-password" : "new-password"} minLength={mode === "signup" ? 8 : undefined} required />
                <button type="button" onClick={() => setShowPassword(!showPassword)} aria-label={showPassword ? "Hide password" : "Show password"}><EyeIcon crossed={showPassword} /></button>
              </div>

              {mode === "signup" && <>
                <label htmlFor="confirmPassword">Confirm password</label>
                <input id="confirmPassword" name="confirmPassword" type="password" placeholder="Enter password again" autoComplete="new-password" minLength={8} required />
              </>}

              {mode === "login" ? (
                <label className="auth-v2-remember"><input type="checkbox" checked={remember} onChange={event => setRemember(event.target.checked)} /><span />Keep me signed in</label>
              ) : (
                <p className="auth-v2-terms">By creating an account, you agree to use Avenzo with respect and care.</p>
              )}

              {siteKey && <div id="avenzo-turnstile" className="auth-v2-turnstile" />}
              {message && <div className={success ? "auth-v2-message is-success" : "auth-v2-message"} role="status">{message}</div>}
              <button className="auth-v2-submit" type="submit" disabled={busy || Boolean(siteKey && !turnstileToken)}>
                {busy ? "Please wait…" : mode === "login" ? "Sign in to Avenzo" : "Create account"}
                <span aria-hidden="true">↗</span>
              </button>
            </form>

            <p className="auth-v2-switch">
              {mode === "login" ? "New to Avenzo?" : "Already have an account?"}
              <button type="button" onClick={() => switchMode(mode === "login" ? "signup" : "login")}>{mode === "login" ? "Create an account" : "Sign in"}</button>
            </p>
          </div>
          <footer className="auth-v2-panel-footer"><span>© 2026 AVENZO</span><span>MADE FOR YOUR PEOPLE</span></footer>
        </section>
      </section>
    </main>
  );
}
