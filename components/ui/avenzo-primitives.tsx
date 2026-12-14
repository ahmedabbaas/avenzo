"use client";

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";

export type AvenzoButtonVariant = "primary" | "secondary" | "ghost";
export type AvenzoButtonSize = "sm" | "md" | "lg";

export function Reveal({ children, className = "", delay = 0, once = true }: { children: React.ReactNode; className?: string; delay?: number; once?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") {
      const frame = requestAnimationFrame(() => setVisible(true));
      return () => cancelAnimationFrame(frame);
    }
    const node = ref.current;
    if (!node) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        setVisible(true);
        if (once) observer.disconnect();
      } else if (!once) setVisible(false);
      }, { rootMargin: "0px 0px -8% 0px", threshold: 0.08 });
    observer.observe(node);
    return () => observer.disconnect();
  }, [once]);
  return <div ref={ref} className={`avz-reveal-wrap ${className}`} data-visible={visible} style={{ "--avz-reveal-delay": delay + "ms" } as React.CSSProperties}>{children}</div>;
}

export function PageTransition({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <div className={`avz-page-transition ${className}`}>{children}</div>;
}

export function Button({ variant = "secondary", size = "md", magnetic = false, className = "", children, onPointerMove, onPointerLeave, onPointerDown, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: AvenzoButtonVariant; size?: AvenzoButtonSize; magnetic?: boolean }) {
  const ref = useRef<HTMLButtonElement>(null);
  const handleMove: React.PointerEventHandler<HTMLButtonElement> = (event) => {
    if (magnetic && ref.current && event.pointerType !== "touch") {
      const rect = ref.current.getBoundingClientRect();
      const x = (event.clientX - rect.left - rect.width / 2) * 0.08;
      const y = (event.clientY - rect.top - rect.height / 2) * 0.08;
      ref.current.style.setProperty("--avz-magnetic-x", x + "px");
      ref.current.style.setProperty("--avz-magnetic-y", y + "px");
    }
    onPointerMove?.(event);
  };
  const leave: React.PointerEventHandler<HTMLButtonElement> = (event) => {
    ref.current?.style.setProperty("--avz-magnetic-x", "0px");
    ref.current?.style.setProperty("--avz-magnetic-y", "0px");
    onPointerLeave?.(event);
  };
  const down: React.PointerEventHandler<HTMLButtonElement> = (event) => {
    if (ref.current) {
      const rect = ref.current.getBoundingClientRect();
      ref.current.style.setProperty("--avz-ripple-x", ((event.clientX - rect.left) / rect.width * 100) + "%");
      ref.current.style.setProperty("--avz-ripple-y", ((event.clientY - rect.top) / rect.height * 100) + "%");
    }
    onPointerDown?.(event);
  };
  return <button ref={ref} className={`avz-button avz-button--${variant} avz-button--${size} ${className}`} onPointerMove={handleMove} onPointerLeave={leave} onPointerDown={down} {...props}>{children}</button>;
}

export function IconButton({ label, className = "", children, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return <button className={`avz-icon-button avz-tooltip ${className}`} aria-label={label} data-tooltip={label} {...props}>{children}</button>;
}

export function Card({ className = "", children, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={`avz-card ${className}`} {...props}>{children}</div>;
}

export function Avatar({ src, alt = "Avatar", size = 44, ring = true, initials, className = "" }: { src?: string | null; alt?: string; size?: number; ring?: boolean; initials?: string; className?: string }) {
  return <span className={`avz-avatar ${ring ? "avz-avatar--ring" : ""} ${className}`} style={{ width: size, height: size }} aria-label={alt}>
    <span className="avz-avatar__inner">{src ?
      // eslint-disable-next-line @next/next/no-img-element -- User avatars can use temporary or signed URLs.
      <img src={src} alt={alt} width={size} height={size} loading="lazy" /> : <span aria-hidden="true" style={{ fontSize: Math.max(12, size * .34), fontWeight: 700 }}>{initials || "A"}</span>}</span>
  </span>;
}

export function Badge({ tone = "default", children, className = "" }: { tone?: "default" | "lime" | "success" | "danger"; children: React.ReactNode; className?: string }) {
  return <span className={`avz-badge ${tone === "lime" ? "avz-badge--lime" : ""} ${className}`} data-tone={tone}>{children}</span>;
}

export function Skeleton({ width = "100%", height = 14, radius = 8, className = "" }: { width?: number | string; height?: number | string; radius?: number; className?: string }) {
  return <span className={`avz-skeleton ${className}`} aria-hidden="true" style={{ display: "block", width, height, borderRadius: radius }} />;
}

export function Tooltip({ label, children, className = "" }: { label: string; children: React.ReactNode; className?: string }) {
  return <span className={`avz-tooltip ${className}`} data-tooltip={label}>{children}</span>;
}

export function Tabs<T extends string>({ items, value, onChange, className = "", ariaLabel = "Tabs" }: { items: { value: T; label: React.ReactNode; disabled?: boolean }[]; value: T; onChange: (value: T) => void; className?: string; ariaLabel?: string }) {
  return <div className={`avz-tabs ${className}`} role="tablist" aria-label={ariaLabel}>
    {items.map((item) => <button key={item.value} type="button" role="tab" aria-selected={value === item.value} disabled={item.disabled} className="avz-tab" onClick={() => onChange(item.value)}>{item.label}</button>)}
  </div>;
}

export function Modal({ open, title, onClose, children, footer, className = "" }: { open: boolean; title?: React.ReactNode; onClose: () => void; children: React.ReactNode; footer?: React.ReactNode; className?: string }) {
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    const oldOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const handleKey = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    document.addEventListener("keydown", handleKey);
    closeRef.current?.focus();
    return () => { document.body.style.overflow = oldOverflow; document.removeEventListener("keydown", handleKey); previous?.focus?.(); };
  }, [open, onClose]);
  if (!open) return null;
  return <div className="avz-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section className={`avz-modal ${className}`} role="dialog" aria-modal="true" aria-labelledby="avz-modal-title">
      <header className="avz-modal__header"><div id="avz-modal-title">{title}</div><button ref={closeRef} className="avz-icon-button" type="button" aria-label="Close dialog" onClick={onClose}>×</button></header>
      <div className="avz-modal__body">{children}</div>{footer ? <footer className="avz-modal__footer">{footer}</footer> : null}
    </section>
  </div>;
}

type ToastItem = { id: number; message: string; tone: "default" | "success" | "error" };
type ToastContextValue = { pushToast: (message: string, tone?: ToastItem["tone"]) => void };
const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const nextId = useRef(0);
  const pushToast = useCallback((message: string, tone: ToastItem["tone"] = "default") => {
    const id = ++nextId.current;
    setToasts((current) => [...current, { id, message, tone }].slice(-4));
    window.setTimeout(() => setToasts((current) => current.filter((toast) => toast.id !== id)), 4200);
  }, []);
  const value = useMemo(() => ({ pushToast }), [pushToast]);
  return <ToastContext.Provider value={value}>{children}<div className="avz-toast-stack" aria-live="polite" aria-atomic="false">{toasts.map((toast) => <div className={`avz-toast avz-toast--${toast.tone}`} key={toast.id} role={toast.tone === "error" ? "alert" : "status"}>{toast.message}</div>)}</div></ToastContext.Provider>;
}

export function useToast() {
  const context = useContext(ToastContext);
  if (!context) throw new Error("useToast must be used inside ToastProvider");
  return context;
}
