/**
 * Client-safe Screen Wake Lock API manager for OmniPlay.
 *
 * Keeps mobile devices awake during active gameplay, guards against concurrent
 * request/release races, and degrades cleanly to a safe no-op on SSR or
 * unsupported browsers without ever emitting unhandled promise rejections.
 */

export interface WakeLockSentinelLike {
  readonly released?: boolean;
  readonly type?: string;
  release: () => Promise<void> | void;
  addEventListener?: (
    type: "release",
    listener: () => void,
    options?: boolean | AddEventListenerOptions
  ) => void;
  removeEventListener?: (
    type: "release",
    listener: () => void,
    options?: boolean | EventListenerOptions
  ) => void;
}

interface WakeLockApiLike {
  request: (type: "screen") => Promise<WakeLockSentinelLike>;
}

interface WakeLockNavigatorLike {
  wakeLock?: {
    request?: (type: "screen") => Promise<WakeLockSentinelLike>;
  };
}

let activeSentinel: WakeLockSentinelLike | null = null;
let activeReleaseListener: (() => void) | null = null;
let epoch = 0;
let inFlight: { epoch: number; promise: Promise<boolean> } | null = null;

function getWakeLockApi(): WakeLockApiLike | null {
  if (typeof navigator === "undefined" || !("wakeLock" in navigator)) {
    return null;
  }

  const nav = navigator as unknown as WakeLockNavigatorLike;
  if (!nav.wakeLock || typeof nav.wakeLock.request !== "function") {
    return null;
  }

  return nav.wakeLock as WakeLockApiLike;
}

function detachReleaseListener(): void {
  if (
    activeSentinel &&
    activeReleaseListener &&
    typeof activeSentinel.removeEventListener === "function"
  ) {
    try {
      activeSentinel.removeEventListener("release", activeReleaseListener);
    } catch {
      // Ignore listener teardown failures on revoked sentinels.
    }
  }
  activeReleaseListener = null;
}

/**
 * Returns whether the current environment exposes `navigator.wakeLock.request`.
 */
export function isWakeLockSupported(): boolean {
  return getWakeLockApi() !== null;
}

/**
 * Returns whether a live, unreleased screen wake lock sentinel is currently held.
 */
export function isWakeLockActive(): boolean {
  return activeSentinel !== null && activeSentinel.released !== true;
}

/**
 * Acquires a `"screen"` wake lock if supported and not already active.
 * Never throws; returns `false` on unsupported runtimes or browser policy rejections.
 */
export async function acquireWakeLock(): Promise<boolean> {
  if (isWakeLockActive()) {
    return true;
  }

  const wakeLock = getWakeLockApi();
  if (!wakeLock) {
    return false;
  }

  if (typeof document !== "undefined" && document.visibilityState === "hidden") {
    return false;
  }

  if (inFlight && inFlight.epoch === epoch) {
    return inFlight.promise;
  }

  const myEpoch = ++epoch;

  const promise = (async (): Promise<boolean> => {
    try {
      const sentinel = await wakeLock.request("screen");
      if (!sentinel) {
        return false;
      }

      // Guard against releaseWakeLock() (or a newer request) occurring mid-flight.
      if (myEpoch !== epoch) {
        if (sentinel.released !== true && typeof sentinel.release === "function") {
          try {
            await sentinel.release();
          } catch {
            // Ignore errors releasing a superseded sentinel.
          }
        }
        return false;
      }

      detachReleaseListener();
      activeSentinel = sentinel;

      if (typeof sentinel.addEventListener === "function") {
        const handleRelease = () => {
          if (activeSentinel === sentinel) {
            detachReleaseListener();
            activeSentinel = null;
          }
        };
        activeReleaseListener = handleRelease;
        sentinel.addEventListener("release", handleRelease, { once: true });
      }

      return true;
    } catch {
      return false;
    } finally {
      if (inFlight?.epoch === myEpoch) {
        inFlight = null;
      }
    }
  })();

  inFlight = { epoch: myEpoch, promise };
  return promise;
}

/**
 * Releases any active screen wake lock sentinel and invalidates in-flight requests.
 */
export async function releaseWakeLock(): Promise<void> {
  epoch += 1;
  inFlight = null;

  const sentinel = activeSentinel;
  detachReleaseListener();
  activeSentinel = null;

  if (
    sentinel &&
    sentinel.released !== true &&
    typeof sentinel.release === "function"
  ) {
    try {
      await sentinel.release();
    } catch {
      // Ignore errors when the sentinel was already revoked by the OS/browser.
    }
  }
}
