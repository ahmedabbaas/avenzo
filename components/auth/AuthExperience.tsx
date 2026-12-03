"use client";

import { FormEvent, useEffect, useState } from "react";

type Mode = "login" | "signup";
declare global { interface Window { turnstile?: { render: (el: HTMLElement, options: Record<string, unknown>) => string; reset: (id?: string) => void }; } }

function Icon({ name }: { name: "eye" | "eyeOff" | "arrow" | "spark" }) {
  const paths = {
    eye: <><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></>,
    eyeOff: <><path d="m3 3 18 18M10.6 10.6a2 2 0 0 0 2.8 2.8"/><path d="M9.9 5.2A11 11 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3.1 3.9M6.2 6.2C3.5 8 2 12 2 12s3.6 7 10 7a10 10 0 0 0 4-.8"/></>,
    arrow: <><path d="M5 12h14M13 6l6 6-6 6"/></>,
    spark: <><path d="m12 2 1.8 6.2L20 10l-6.2 1.8L12 18l-1.8-6.2L4 10l6.2-1.8L12 2Z"/><path d="m19 15 .9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9L19 15Z"/></>,
  };
  return <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{paths[name]}</svg>;
}

function CustomCursor() {
  useEffect(() => {
    const cursor = document.querySelector<HTMLElement>(".custom-cursor");
    if (!cursor || window.matchMedia("(pointer: coarse)").matches) return;
    let x = -100, y = -100, tx = x, ty = y;
    const move = (event: MouseEvent) => { tx = event.clientX; ty = event.clientY; };
    let frame = 0;
    const animate = () => {
      x += (tx - x) * .2; y += (ty - y) * .2;
      cursor.style.transform = `translate3d(${x}px,${y}px,0) translate(-50%,-50%)`;
      frame = requestAnimationFrame(animate);
    };
    const hover = (event: Event) => {
      const target = event.target as HTMLElement;
      cursor.classList.toggle("is-hover", Boolean(target.closest("button,a,input,label,[data-cursor='hover']")));
      cursor.classList.toggle("is-input", Boolean(target.closest("input,textarea,[contenteditable='true']")));
    };
    const down = () => cursor.classList.add("is-down");
    const up = () => cursor.classList.remove("is-down");
    window.addEventListener("mousemove", move);
    document.addEventListener("mouseover", hover);
    window.addEventListener("mousedown", down);
    window.addEventListener("mouseup", up);
    frame = requestAnimationFrame(animate);
    return () => { cancelAnimationFrame(frame); window.removeEventListener("mousemove", move); document.removeEventListener("mouseover", hover); window.removeEventListener("mousedown", down); window.removeEventListener("mouseup", up); };
  }, []);
  return <div className="custom-cursor" aria-hidden="true"><span /></div>;
}

export default function HomePage() {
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
      widgetId = window.turnstile.render(host, { sitekey: siteKey, theme: "dark", callback: (token: string) => setTurnstileToken(token), "expired-callback": () => setTurnstileToken(""), "error-callback": () => setTurnstileToken("") });
    };
    let script = document.getElementById(scriptId) as HTMLScriptElement | null;
    if (!script) {
      script = document.createElement("script"); script.id = scriptId; script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"; script.async = true; script.defer = true; document.head.appendChild(script);
    }
    script.addEventListener("load", render);
    const timer = window.setInterval(render, 300);
    return () => { script?.removeEventListener("load", render); window.clearInterval(timer); };
  }, [siteKey, mode]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setMessage(""); setSuccess(false);
    const form = event.currentTarget;
    const values = new FormData(form);
    try {
      let response: Response;
      if (mode === "login") {
        response = await fetch("/api/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ identifier: values.get("identifier"), password: values.get("password"), rememberSession: remember, turnstileToken }) });
      } else {
        values.set("turnstileToken", turnstileToken);
        response = await fetch("/api/auth/signup", { method: "POST", body: values });
      }
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Something went wrong. Please try again.");
      setSuccess(true);
      setMessage(mode === "login" ? result.requiresMfa ? "Password verified. Complete your second verification step." : "You're signed in. Taking you to Avenzo…" : result.requiresVerification ? "Your account is created. Check your email to verify it and continue." : "Your account has been created.");
      if (mode === "login" && !result.requiresMfa) window.location.assign("/home");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Account services are temporarily unavailable.");
    } finally { setBusy(false); }
  }

  const switchMode = (next: Mode) => { setMode(next); setMessage(""); setSuccess(false); setTurnstileToken(""); };

  return (
    <main className="auth-scene">
      <CustomCursor />
      <div className="scene-grain" /><div className="ambient ambient-one" /><div className="ambient ambient-two" />
      <div className="orbit orbit-one" /><div className="orbit orbit-two" />
      <header className="topbar">
        <a className="brand" href="/" aria-label="Avenzo home"><img src="/avenzo-logo.webp" alt="Avenzo" /><span>avenzo<span className="brand-dot">.</span></span></a>
        <div className="topbar-right"><span className="topbar-status"><i /> YOUR SPACE, YOUR PACE</span><span className="topbar-divider" /><span className="topbar-index">EST. 2026</span></div>
      </header>

      <section className="auth-layout">
        <div className="story-panel">
          <div className="eyebrow"><span className="eyebrow-line" /> A MORE HUMAN INTERNET</div>
          <h1>Make room<br/>for <em>what matters.</em></h1>
          <p className="story-copy">A quieter kind of social. A place for your people, your perspective, and everything worth sharing.</p>
          <div className="visual-stage" aria-hidden="true">
            <div className="visual-grid" /><div className="visual-ring ring-a" /><div className="visual-ring ring-b" /><div className="visual-ring ring-c" />
            <div className="visual-core"><img src="/avenzo-mark.svg" alt="" /></div>
            <div className="float-tag tag-top"><span className="tag-dot" /> YOUR WORLD, IN FOCUS</div>
            <div className="float-tag tag-bottom"><span className="tag-star">✳</span> BUILT AROUND YOU</div>
            <span className="stage-coordinate coord-left">A / 24° 51' N</span><span className="stage-coordinate coord-right">67° 00' E / Z</span>
          </div>
          <div className="story-foot"><span>CONNECTION, WITHOUT THE NOISE.</span><span className="story-foot-mark">AV / 001</span></div>
        </div>

        <div className="form-side">
          <div className="form-card">
            <div className="form-card-top"><span className="form-kicker">{mode === "login" ? "WELCOME BACK" : "A NEW BEGINNING"}</span><span className="secure-mark"><Icon name="spark" /> PRIVATE BY DESIGN</span></div>
            <h2>{mode === "login" ? "Good to see you." : "Find your people."}</h2>
            <p className="form-subtitle">{mode === "login" ? "Sign in and pick up where you belong." : "Create your Avenzo account. It starts here."}</p>
            <div className="mode-switch" role="tablist" aria-label="Account access">
              <button type="button" role="tab" aria-selected={mode === "login"} className={mode === "login" ? "active" : ""} onClick={() => switchMode("login")}>Sign in</button>
              <button type="button" role="tab" aria-selected={mode === "signup"} className={mode === "signup" ? "active" : ""} onClick={() => switchMode("signup")}>Create account</button>
            </div>
            <form className="auth-form" onSubmit={submit}>
              {mode === "signup" && <>
                <label className="field-label" htmlFor="fullName">YOUR NAME</label>
                <div className="input-wrap"><input id="fullName" name="fullName" placeholder="How should we call you?" autoComplete="name" maxLength={80} required /></div>
                <label className="field-label" htmlFor="username">USERNAME</label>
                <div className="input-wrap username-wrap"><span>@</span><input id="username" name="username" placeholder="yourname" autoComplete="username" minLength={3} maxLength={30} required /></div>
              </>}
              <label className="field-label" htmlFor={mode === "login" ? "identifier" : "email"}>{mode === "login" ? "USERNAME OR EMAIL" : "EMAIL ADDRESS"}</label>
              <div className="input-wrap"><input id={mode === "login" ? "identifier" : "email"} name={mode === "login" ? "identifier" : "email"} type={mode === "login" ? "text" : "email"} placeholder={mode === "login" ? "Enter your username or email" : "you@example.com"} autoComplete={mode === "login" ? "username" : "email"} required /></div>
              <label className="field-label" htmlFor="password">PASSWORD</label>
              <div className="input-wrap password-wrap"><input id="password" name="password" type={showPassword ? "text" : "password"} placeholder="Enter your password" autoComplete={mode === "login" ? "current-password" : "new-password"} minLength={mode === "signup" ? 8 : undefined} required /><button className="password-toggle" type="button" aria-label={showPassword ? "Hide password" : "Show password"} onClick={() => setShowPassword(!showPassword)}><Icon name={showPassword ? "eyeOff" : "eye"} /></button></div>
              {mode === "signup" && <><label className="field-label" htmlFor="confirmPassword">CONFIRM PASSWORD</label><div className="input-wrap"><input id="confirmPassword" name="confirmPassword" type="password" placeholder="Enter your password again" autoComplete="new-password" minLength={8} required /></div></>}
              {mode === "login" ? <label className="remember-row"><input type="checkbox" checked={remember} onChange={e => setRemember(e.target.checked)} /><span className="checkmark" /> Keep me signed in</label> : <p className="terms-note">By creating an account, you agree to use Avenzo with respect and care.</p>}
              {siteKey && <div id="avenzo-turnstile" className="turnstile-slot" />}
              {message && <div className={success ? "form-message success" : "form-message"} role="status">{message}</div>}
              <button className="submit-button" type="submit" disabled={busy || Boolean(siteKey && !turnstileToken)}><span>{busy ? "PLEASE WAIT" : mode === "login" ? "ENTER AVENZO" : "CREATE YOUR ACCOUNT"}</span><i><Icon name="arrow" /></i></button>
            </form>
            <div className="form-bottom"><span>{mode === "login" ? "NEW TO AVENZO?" : "ALREADY HAVE AN ACCOUNT?"}</span><button type="button" onClick={() => switchMode(mode === "login" ? "signup" : "login")}>{mode === "login" ? "Create an account" : "Sign in instead"}</button></div>
          </div>
          <div className="side-caption"><span>DESIGNED FOR REAL CONNECTIONS</span><span>SECURE ACCESS <b>✳</b></span></div>
        </div>
      </section>
      <footer className="page-footer"><span>© 2026 AVENZO. ALL RIGHTS RESERVED.</span><span>MADE FOR THE MOMENTS THAT MATTER.</span><span className="footer-live"><i /> SYSTEMS READY</span></footer>
    </main>
  );
}
