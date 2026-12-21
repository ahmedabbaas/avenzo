"use client";

import { useState } from "react";
import AccessPasswordMotion, {type PasswordMotionState} from "./access-password-motion";
import {passwordValidationError} from "../../features/auth/validation";
import Icon from "../../features/social/components/icon";

export default function PasswordField({
  id,
  value,
  onChange,
  placeholder,
  autoComplete,
  minLength,
  label,
  error = "",
  motion,
  feedbackAttempt = 0,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  autoComplete: string;
  minLength?: number;
  label?: string;
  error?: string;
  motion?: "signup" | "login";
  feedbackAttempt?: number;
}) {
  const [visible, setVisible] = useState(false);
  const [invalidAttempts, setInvalidAttempts] = useState(0);
  const validation = motion === "signup" && value ? passwordValidationError(value) : "";
  const state: PasswordMotionState = !value || visible ? "idle"
    : error || invalidAttempts > 0 ? "rejected"
    : motion === "login" ? "typing"
    : validation ? "weak" : "ready";
  const hint = motion === "signup" && !error ? (state === "ready"
    ? "Meets password requirements."
    : "Use at least 8 characters, including a letter and a number.") : "";
  const describedBy = error ? id + "-error" : hint ? id + "-hint" : undefined;

  return (
    <div className={motion ? "password-wrap access-password-wrap" : "password-wrap"}>
      {label && (
        <label className="auth-label" htmlFor={id}>
          {label}
        </label>
      )}
      <div className="password-control">
        <input
          id={id}
          type={visible ? "text" : "password"}
          value={value}
          onChange={(event) => {
            if (invalidAttempts) setInvalidAttempts(0);
            onChange(event.target.value);
          }}
          onInvalid={motion ? () => setInvalidAttempts(attempts => attempts + 1) : undefined}
          placeholder={placeholder}
          autoComplete={autoComplete}
          minLength={minLength}
          required
          aria-invalid={Boolean(error) || invalidAttempts > 0}
          aria-describedby={describedBy}
        />
        <button
          type="button"
          onClick={() => setVisible((current) => !current)}
          aria-label={visible ? "Hide password" : "Show password"}
        >
          <Icon name="eye" size={20} />
          {visible && <svg className="password-eye-slash" width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>}
        </button>
      </div>
      {motion && <AccessPasswordMotion state={state} count={visible ? 0 : value.length} epoch={invalidAttempts + feedbackAttempt}/>}
      {hint && <p id={id + "-hint"} className="access-password-hint" data-ready={state === "ready"}>{hint}</p>}
      {error && (
        <p className="auth-field-error" id={id + "-error"} role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
