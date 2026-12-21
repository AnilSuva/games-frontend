"use client";

let phaserPreloadPromise: Promise<unknown> | null = null;

/**
 * Quietly warms the Phaser engine chunk in browser cache while the player picks
 * a mode or waits in an online lobby, avoiding cold download stalls later.
 */
export function preloadPhaserModule(): Promise<unknown> {
  if (typeof window === "undefined") {
    return Promise.resolve();
  }
  if (!phaserPreloadPromise) {
    phaserPreloadPromise = import("phaser").catch(() => {
      phaserPreloadPromise = null;
    });
  }
  return phaserPreloadPromise;
}

/**
 * Schedules background warm-prefetch for Phaser + a game's scene module using
 * `requestIdleCallback` (with short timeout fallback) so interactive rendering
 * never stalls during mode selection or lobby setup. Returns a cancel cleanup.
 */
export function schedulePhaserPrefetch(sceneLoader: () => Promise<unknown>): () => void {
  if (typeof window === "undefined") {
    return () => {};
  }

  let cancelled = false;
  const runPrefetch = () => {
    if (cancelled) return;
    void preloadPhaserModule();
    void sceneLoader().catch(() => {
      // Actual mode launch catches and exposes retry UI if offline/failing.
    });
  };

  if (typeof window.requestIdleCallback === "function") {
    const id = window.requestIdleCallback(runPrefetch, { timeout: 600 });
    return () => {
      cancelled = true;
      window.cancelIdleCallback(id);
    };
  }

  const timerId = window.setTimeout(runPrefetch, 120);
  return () => {
    cancelled = true;
    window.clearTimeout(timerId);
  };
}
