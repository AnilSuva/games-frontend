"use client";

import { useEffect } from "react";
import {
  registerOmniPlayServiceWorker,
  useOnlineStatus,
} from "@/platform/pwa/swRegistration";

/**
 * Registers the PWA Service Worker on production hosts and renders a calm,
 * unobtrusive offline status indicator whenever the device loses network connectivity.
 */
export function ServiceWorkerRegistrar() {
  const isOnline = useOnlineStatus();

  useEffect(() => {
    registerOmniPlayServiceWorker();
  }, []);

  if (isOnline) {
    return null;
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed bottom-[max(0.75rem,env(safe-area-inset-bottom))] left-1/2 z-50 -translate-x-1/2 px-3.5 py-1.5 rounded-full bg-[#1c1917]/92 text-[#f7f6f2] shadow-lg backdrop-blur-md text-[11px] font-medium tracking-tight flex items-center gap-2 whitespace-nowrap"
    >
      <span
        className="w-1.5 h-1.5 rounded-full bg-[#f59e0b] shrink-0"
        aria-hidden="true"
      />
      <span>Offline Mode · Local &amp; Bot games ready</span>
    </div>
  );
}
