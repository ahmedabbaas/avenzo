"use client";

import { useSyncExternalStore } from "react";

type ConnectionInfo = { effectiveType?: string; downlink?: number; saveData?: boolean };
function getConnection() {
  return (navigator as Navigator & { connection?: ConnectionInfo & EventTarget }).connection;
}
function subscribe(callback: () => void) {
  window.addEventListener("online", callback);
  window.addEventListener("offline", callback);
  const connection = getConnection();
  connection?.addEventListener("change", callback);
  return () => {
    window.removeEventListener("online", callback);
    window.removeEventListener("offline", callback);
    connection?.removeEventListener("change", callback);
  };
}
function getSnapshot() {
  const connection = getConnection();
  return JSON.stringify({
    online: navigator.onLine,
    slow: Boolean(connection?.saveData || connection?.effectiveType === "slow-2g" || connection?.effectiveType === "2g" || connection?.effectiveType === "3g" || (connection?.downlink !== undefined && connection.downlink < 1.2)),
  });
}
function getServerSnapshot() { return JSON.stringify({ online: true, slow: false }); }

export default function NetworkStatus() {
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const { online, slow } = JSON.parse(snapshot) as { online: boolean; slow: boolean };
  if (online && !slow) return null;
  return (
    <div className={`network-status-banner ${online ? "network-status-slow" : "network-status-offline"}`} role="status" aria-live="polite">
      <span className="network-status-dot" aria-hidden="true" />
      {online ? "Slow connection detected. AVENZO is saving data and keeping current content visible." : "You’re offline. Cached assets and drafts remain on this device; sending and publishing will resume when you reconnect."}
    </div>
  );
}
