/**
 * Server warm-up utility for OmniPlay's Render-hosted multiplayer server.
 *
 * SSR-safe and zero-dependency: all browser access (`window`, `fetch`,
 * `AbortController`) is guarded with `typeof` checks, so the pure helpers
 * and module store work safely during server-side rendering and in tests.
 *
 * Exposes:
 * - `deriveHealthUrlFromWsUrl` — pure URL conversion (ws → http/health)
 * - `getServerWarmupStatus` / `subscribeServerWarmup` / `resetServerWarmupForTests`
 *   — an external store for React (`useSyncExternalStore`)
 * - `getServerSnapshot` — stable frozen SSR snapshot for `useSyncExternalStore`'s
 *   getServerSnapshot argument
 * - `warmUpMultiplayerServer` — cooldown/deduplicated health ping
 * - `useServerWarmup` — React hook (no set-state-in-effect)
 */

import { getMultiplayerWsUrl } from "./config";

// ─── Pure URL helper ─────────────────────────────────────────────────────────

/**
 * Converts a WebSocket URL to the matching /health HTTP URL.
 *
 *   ws://host:3001/ws          → http://host:3001/health
 *   wss://games-backend.onrender.com/ws → https://games-backend.onrender.com/health
 *   ws://host:3001/ws/         → http://host:3001/health   (trailing slash)
 *   ws://host:3001             → http://host:3001/health   (missing /ws)
 *   invalid                    → null
 */
export function deriveHealthUrlFromWsUrl(wsUrl: string): string | null {
  if (!wsUrl || typeof wsUrl !== "string") {
    return null;
  }
  try {
    const url = new URL(wsUrl.trim());
    const protocol = url.protocol === "wss:" ? "https:" : "http:";
    let pathname = url.pathname.replace(/\/+$/, ""); // strip trailing slashes
    if (pathname.endsWith("/ws")) {
      pathname = pathname.slice(0, -3) || ""; // remove trailing "/ws"
    }
    return `${protocol}//${url.host}${pathname}/health`;
  } catch {
    return null;
  }
}

// ─── External store (module-level) ───────────────────────────────────────────

export type ServerWarmupStatusValue =
  | "idle"
  | "checking"
  | "waking"
  | "ready"
  | "unreachable";

interface WarmupStoreState {
  status: ServerWarmupStatusValue;
  lastReadyAt: number | null;
}

/** Stable frozen snapshot returned by `getServerSnapshot` (SSR / initial render). */
export const SERVER_SNAPSHOT: WarmupStoreState = Object.freeze({
  status: "idle",
  lastReadyAt: null,
});

/** Stable module-level getter — never allocates a new object. */
export function getServerSnapshot(): WarmupStoreState {
  return SERVER_SNAPSHOT;
}

let storeStatus: ServerWarmupStatusValue = "idle";
let storeLastReadyAt: number | null = null;
let inFlightPromise: Promise<boolean> | null = null;
let slowTimerHandle: ReturnType<typeof setTimeout> | null = null;
let timeoutHandle: ReturnType<typeof setTimeout> | null = null;
let abortController: AbortController | null = null;
const listeners = new Set<() => void>();

// Cached immutable snapshot reference — getSnapshot returns this same
// reference until state changes, satisfying useSyncExternalStore's
// referential-equality requirement.
let currentSnapshot: WarmupStoreState | null = null;

function computeSnapshot(): WarmupStoreState {
  return Object.freeze({
    status: storeStatus,
    lastReadyAt: storeLastReadyAt,
  });
}

function refreshSnapshot(): void {
  currentSnapshot = computeSnapshot();
  listeners.forEach((listener) => listener());
}

export function getServerWarmupStatus(): WarmupStoreState {
  if (currentSnapshot === null) {
    currentSnapshot = computeSnapshot();
  }
  return currentSnapshot;
}

export function subscribeServerWarmup(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function resetServerWarmupForTests(): void {
  storeStatus = "idle";
  storeLastReadyAt = null;
  inFlightPromise = null;
  currentSnapshot = null;
  if (slowTimerHandle !== null) {
    clearTimeout(slowTimerHandle);
    slowTimerHandle = null;
  }
  if (timeoutHandle !== null) {
    clearTimeout(timeoutHandle);
    timeoutHandle = null;
  }
  if (abortController !== null) {
    abortController.abort();
    abortController = null;
  }
  listeners.clear();
}

// ─── warmUpMultiplayerServer ─────────────────────────────────────────────────

const COOLDOWN_MS = 60_000;
const DEFAULT_SLOW_THRESHOLD_MS = 2_000;
const DEFAULT_TIMEOUT_MS = 35_000;

export function warmUpMultiplayerServer(options: {
  force?: boolean;
  slowThresholdMs?: number;
  timeoutMs?: number;
} = {}): Promise<boolean> {
  const {
    force = false,
    slowThresholdMs = DEFAULT_SLOW_THRESHOLD_MS,
    timeoutMs = DEFAULT_TIMEOUT_MS,
  } = options;

  // SSR-safe no-op: never throw, never fetch outside a browser.
  if (typeof window === "undefined" || typeof fetch !== "function") {
    return Promise.resolve(false);
  }

  const now = Date.now();

  // Cooldown: already ready within the last 60s.
  if (
    !force &&
    storeStatus === "ready" &&
    storeLastReadyAt !== null &&
    now - storeLastReadyAt < COOLDOWN_MS
  ) {
    return Promise.resolve(true);
  }

  // Deduplication: return the in-flight promise if one exists.
  if (inFlightPromise !== null) {
    return inFlightPromise;
  }

  const healthUrl = deriveHealthUrlFromWsUrl(getMultiplayerWsUrl());
  if (!healthUrl) {
    storeStatus = "unreachable";
    refreshSnapshot();
    return Promise.resolve(false);
  }

  storeStatus = "checking";
  refreshSnapshot();

  let settled = false;

  const clearTimers = () => {
    if (slowTimerHandle !== null) {
      clearTimeout(slowTimerHandle);
      slowTimerHandle = null;
    }
    if (timeoutHandle !== null) {
      clearTimeout(timeoutHandle);
      timeoutHandle = null;
    }
  };

  const run = async (): Promise<boolean> => {
    let localAbort: AbortController | null = null;
    try {
      localAbort = new AbortController();
      abortController = localAbort;

      // Slow timer: if /health hasn't responded by now, signal a cold start.
      slowTimerHandle = setTimeout(() => {
        if (!settled) {
          storeStatus = "waking";
          refreshSnapshot();
        }
      }, slowThresholdMs);

      // Hard abort timeout so Render cold starts cannot hang indefinitely.
      if (timeoutMs > 0) {
        timeoutHandle = setTimeout(() => {
          localAbort?.abort();
        }, timeoutMs);
      }

      const res = await fetch(healthUrl, {
        cache: "no-store",
        signal: localAbort.signal,
      });

      if (!settled) {
        settled = true;
        clearTimers();
        if (res.ok) {
          storeLastReadyAt = Date.now();
          storeStatus = "ready";
          refreshSnapshot();
          return true;
        }
        storeStatus = "unreachable";
        refreshSnapshot();
        return false;
      }
      return false;
    } catch {
      // Fetch error, timeout, or abort → unreachable (never throw).
      if (!settled) {
        settled = true;
        clearTimers();
        storeStatus = "unreachable";
        refreshSnapshot();
      }
      return false;
    } finally {
      inFlightPromise = null;
      abortController = null;
    }
  };

  const promise = run();
  inFlightPromise = promise;
  return promise;
}

// ─── React hook ──────────────────────────────────────────────────────────────

import { useEffect, useSyncExternalStore } from "react";

/**
 * Reads the server warm-up status via `useSyncExternalStore` (zero
 * set-state-in-effect risk, 100% SSR-safe) and triggers a silent background
 * warm-up ping on mount when `autoTrigger` is true.
 *
 * Returns `{ status, retry }`. `retry` forces a fresh ping.
 */
export function useServerWarmup(autoTrigger = true): {
  status: ServerWarmupStatusValue;
  retry: () => void;
} {
  const snapshot = useSyncExternalStore(
    subscribeServerWarmup,
    getServerWarmupStatus,
    getServerSnapshot
  );

  useEffect(() => {
    if (autoTrigger) {
      void warmUpMultiplayerServer();
    }
  }, [autoTrigger]);

  const retry = () => {
    void warmUpMultiplayerServer({ force: true });
  };

  return { status: snapshot.status, retry };
}
