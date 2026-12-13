"use client";

import { useEffect, useState } from "react";

/**
 * Global online-only indicator for the web portal.
 * Displays a clear blocking banner whenever the browser loses connectivity.
 */
export default function OnlineStatusBanner() {
  const [online, setOnline] = useState(true);

  useEffect(() => {
    if (typeof navigator !== "undefined") {
      setOnline(navigator.onLine);
    }
    const handleOnline = () => setOnline(true);
    const handleOffline = () => setOnline(false);

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  if (online) return null;

  return (
    <div
      role="alert"
      aria-live="assertive"
      className="sticky top-0 z-50 w-full bg-red-600 px-4 py-2.5 text-center text-xs sm:text-sm font-semibold text-white shadow-md"
    >
      You are offline. Internet connection is required — attendance and portal
      actions are paused until you reconnect.
    </div>
  );
}
