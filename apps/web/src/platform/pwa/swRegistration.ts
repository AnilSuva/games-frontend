import { useSyncExternalStore } from "react";

export interface ShouldRegisterServiceWorkerOptions {
  isProd: boolean;
  hasServiceWorker: boolean;
  hostname: string;
}

const LOCAL_HOSTNAMES = new Set([
  "localhost",
  "127.0.0.1",
  "0.0.0.0",
  "::1",
  "[::1]",
]);

/**
 * Pure predicate gating Service Worker registration so local dev & HMR
 * are never interfered with.
 */
export function shouldRegisterServiceWorker({
  isProd,
  hasServiceWorker,
  hostname,
}: ShouldRegisterServiceWorkerOptions): boolean {
  if (!isProd || !hasServiceWorker || typeof hostname !== "string") {
    return false;
  }
  const normalized = hostname.trim().toLowerCase();
  if (!normalized || LOCAL_HOSTNAMES.has(normalized)) {
    return false;
  }
  return true;
}

/**
 * Registers OmniPlay's offline Service Worker (`/sw.js`) safely after window load
 * in production non-local environments. Never throws.
 */
export function registerOmniPlayServiceWorker(): void {
  if (typeof window === "undefined") {
    return;
  }

  const canRegister = shouldRegisterServiceWorker({
    isProd: process.env.NODE_ENV === "production",
    hasServiceWorker:
      typeof navigator !== "undefined" && "serviceWorker" in navigator,
    hostname: window.location?.hostname ?? "",
  });

  if (!canRegister) {
    return;
  }

  const doRegister = () => {
    try {
      void navigator.serviceWorker
        .register("/sw.js", { scope: "/" })
        .catch(() => {
          // Silently ignore registration errors (e.g. private browsing restrictions).
        });
    } catch {
      // Ignore synchronous registration errors.
    }
  };

  if (typeof document !== "undefined" && document.readyState === "complete") {
    doRegister();
  } else {
    window.addEventListener("load", doRegister, { once: true });
  }
}

// ─── Online / Offline External Store ─────────────────────────────────────────

function getOnlineServerSnapshot(): boolean {
  return true;
}

function getOnlineSnapshot(): boolean {
  if (typeof navigator !== "undefined" && typeof navigator.onLine === "boolean") {
    return navigator.onLine;
  }
  return true;
}

function subscribeOnlineStatus(listener: () => void): () => void {
  if (typeof window === "undefined" || typeof window.addEventListener !== "function") {
    return () => {};
  }

  window.addEventListener("online", listener);
  window.addEventListener("offline", listener);

  return () => {
    window.removeEventListener("online", listener);
    window.removeEventListener("offline", listener);
  };
}

/**
 * Subscribes to `navigator.onLine` via React 19 `useSyncExternalStore`.
 * Zero `setState` in `useEffect` and SSR-safe (`true` on server).
 */
export function useOnlineStatus(): boolean {
  return useSyncExternalStore(
    subscribeOnlineStatus,
    getOnlineSnapshot,
    getOnlineServerSnapshot
  );
}
