"use client";

import { useSyncExternalStore } from "react";

function subscribe(callback: () => void) {
  window.addEventListener("online", callback);
  window.addEventListener("offline", callback);
  return () => {
    window.removeEventListener("online", callback);
    window.removeEventListener("offline", callback);
  };
}

export default function NetworkStatus() {
  const online = useSyncExternalStore(subscribe, () => navigator.onLine, () => true);
  if (online) return null;
  return (
    <div className="network-status-banner network-status-offline" role="status" aria-live="polite">
      <span className="network-status-dot" aria-hidden="true" />
      You’re offline. Reconnect before sending or publishing.
    </div>
  );
}
