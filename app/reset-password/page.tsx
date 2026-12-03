"use client";

import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "../../lib/supabase/client";

export default function ResetPasswordPage() {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [valid, setValid] = useState(false);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    const supabase = createClient();
    supabase.auth.getSession().then(({ data }) => {
      setValid(Boolean(data.session));
      setReady(true);
      if (!data.session) setMessage("This reset link is invalid or has expired. Request a new one from the sign-in page.");
    });
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
      setMessage("Use at least 8 characters, including a letter and a number.");
      return;
    }
    if (password !== confirm) {
      setMessage("Your passwords do not match.");
      return;
    }
    setBusy(true);
    setMessage("");
    const supabase = createClient();
    const { error } = await supabase.auth.updateUser({ password });
    if (error) {
      setMessage(error.message);
      setBusy(false);
      return;
    }
    await supabase.auth.signOut({ scope: "local" });
    router.replace("/?password=updated");
  }

  return (
    <main className="auth-v3">
      <div className="auth-v3-glow auth-v3-glow-a" />
      <header className="auth-v3-header">
        <a className="auth-v3-brand" href="/"><img src="/avenzo-mark.svg" alt="" /><span>avenzo<span className="auth-v3-brand-dot">.</span></span></a>
        <span className="auth-v3-header-note">SECURE ACCOUNT RECOVERY</span>
      </header>
      <section className="auth-v3-center">
        <div className="auth-v3-card">
          <div className="auth-v3-logo"><img src="/avenzo-mark.svg" alt="Avenzo" /></div>
          <div className="auth-v3-heading">
            <p className="auth-v3-kicker">ACCOUNT SECURITY</p>
            <h1>Choose a new password</h1>
            <p>Make it strong and unique to your Avenzo account.</p>
          </div>
          {!ready ? <p className="auth-v3-terms">Checking your secure reset link…</p> : valid ? (
            <form className="auth-v3-form auth-v3-reset-form" onSubmit={submit}>
              <label htmlFor="new-password">NEW PASSWORD</label>
              <input id="new-password" type="password" autoComplete="new-password" minLength={8} value={password} onChange={e => setPassword(e.target.value)} required />
              <label htmlFor="confirm-password">CONFIRM NEW PASSWORD</label>
              <input id="confirm-password" type="password" autoComplete="new-password" minLength={8} value={confirm} onChange={e => setConfirm(e.target.value)} required />
              {message && <div className="auth-v3-message" role="alert">{message}</div>}
              <button className="auth-v3-submit" type="submit" disabled={busy}><span>{busy ? "Updating…" : "Update password"}</span><span className="auth-v3-submit-arrow">↗</span></button>
            </form>
          ) : <div className="auth-v3-form"><div className="auth-v3-message" role="alert">{message}</div><a className="auth-v3-submit auth-v3-reset-link" href="/"><span>Back to sign in</span><span>↗</span></a></div>}
        </div>
        <p className="auth-v3-footnote"><span>AVENZO</span><i /> PRIVATE BY DESIGN</p>
      </section>
      <footer className="auth-v3-footer"><span>© 2026 AVENZO</span><span>SECURE ACCOUNT RECOVERY</span></footer>
    </main>
  );
}
