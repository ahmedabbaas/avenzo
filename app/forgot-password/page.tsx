"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";
import StudioAccessShell from "../_components/studio-access-shell";
import TurnstileWidget, {
  readTurnstileToken,
  resetTurnstile,
} from "../_components/turnstile-widget";
import { isValidEmail, normalizeEmail } from "../../features/auth/validation";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState("");
  const [emailError, setEmailError] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || sent) return;
    setStatus("");
    setEmailError("");
    const cleanEmail = normalizeEmail(email);

    if (!cleanEmail) {
      setEmailError("Enter your email address.");
      return;
    }

    if (!isValidEmail(cleanEmail)) {
      setEmailError("Enter a valid email address.");
      return;
    }

    setBusy(true);

    try {
      const response = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: cleanEmail,
          turnstileToken: readTurnstileToken(),
        }),
      });

      const result = await response.json();

      if (!response.ok) {
        resetTurnstile();
        setStatus(
          response.status === 503
            ? "Account services are temporarily unavailable."
            : result.error || "Unable to send a reset link."
        );
        return;
      }

      setSent(true);
      setStatus(
        result.message ||
          "If an account exists for that email, a reset link has been sent."
      );
    } catch {
      resetTurnstile();
      setStatus("Unable to reach AVENZO right now.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <StudioAccessShell layout="recovery" title="Reset your password"
      description="Enter your email to request a password reset link."
      alternate={<Link href="/login">Back to log in</Link>}>
      <form className="studio-access-form" onSubmit={submit}>
        <label className="studio-access-field" htmlFor="recovery-email">
          <span>Email address</span>
          <input id="recovery-email" type="email" autoComplete="email" value={email} onChange={event=>{setEmail(event.target.value);setEmailError("");setStatus("");setSent(false);}} placeholder="Enter your email" required disabled={busy} aria-invalid={Boolean(emailError)} aria-describedby={emailError?"recovery-email-error":undefined}/>
        </label>
        {emailError&&<p className="studio-access-error" id="recovery-email-error" role="alert">{emailError}</p>}
        <TurnstileWidget action="password_reset"/>
        {status&&<p className={sent?"studio-access-recovery-success":"studio-access-status"} role="status">{status}</p>}
        <button type="submit" className="studio-access-submit" disabled={busy||sent}>{busy?"Sending…":"Send reset link"}</button>
      </form>
    </StudioAccessShell>
  );
}
