"use client";

import { useEffect } from "react";

export default function ServiceWorkerRegister() {
  useEffect(() => {
    if (!("serviceWorker" in navigator) || process.env.NODE_ENV !== "production") return;
    const register = () => {
      navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {
        // Offline support is progressive enhancement. Registration failure must not affect app startup.
      });
    };
    if ("requestIdleCallback" in window) {
      const idle = window.requestIdleCallback(register, { timeout: 2500 });
      return () => window.cancelIdleCallback(idle);
    }
    const timer = window.setTimeout(register, 1500);
    return () => window.clearTimeout(timer);
  }, []);
  return null;
}
