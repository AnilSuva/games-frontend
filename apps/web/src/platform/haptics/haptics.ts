/**
 * Cross-platform mobile Haptics utility for OmniPlay.
 *
 * Wraps `navigator.vibrate` safely: gracefully no-ops on SSR, desktop browsers,
 * iOS Safari, or environments where vibration is disabled/unsupported.
 */

const HAPTICS_STORAGE_KEY = "omniplay_haptics_enabled";
const LEGACY_HAPTICS_STORAGE_KEY = "omniplay:haptics";

let hapticsEnabledOverride: boolean | null = null;
const hapticsListeners = new Set<() => void>();

function readHapticsPreference(): boolean {
  if (hapticsEnabledOverride !== null) {
    return hapticsEnabledOverride;
  }
  if (typeof window === "undefined") {
    return false;
  }
  try {
    const stored =
      window.localStorage?.getItem(HAPTICS_STORAGE_KEY) ??
      window.localStorage?.getItem(LEGACY_HAPTICS_STORAGE_KEY);
    if (stored === "false" || stored === "0") {
      return false;
    }
  } catch {
    // Ignore storage access errors (private browsing / sandboxed iframes).
  }
  return true;
}

function canVibrate(): boolean {
  if (typeof navigator === "undefined") {
    return false;
  }
  if (typeof navigator.vibrate !== "function") {
    return false;
  }
  return readHapticsPreference();
}

function triggerVibration(pattern: number[]): boolean {
  if (!canVibrate()) {
    return false;
  }
  try {
    return Boolean(navigator.vibrate(pattern));
  } catch {
    return false;
  }
}

export const haptics = {
  /** Whether the runtime supports hardware vibration and haptics are enabled. */
  isSupported(): boolean {
    return typeof navigator !== "undefined" && typeof navigator.vibrate === "function";
  },

  /** Enable or disable haptic feedback for subsequent cues. */
  setEnabled(enabled: boolean): void {
    hapticsEnabledOverride = enabled;
    if (typeof window !== "undefined") {
      try {
        window.localStorage?.setItem(HAPTICS_STORAGE_KEY, String(enabled));
      } catch {
        // Ignore storage errors.
      }
    }
    for (const listener of hapticsListeners) {
      listener();
    }
  },

  toggle(): boolean {
    const nextEnabled = !readHapticsPreference();
    haptics.setEnabled(nextEnabled);
    return nextEnabled;
  },

  subscribe(listener: () => void): () => void {
    hapticsListeners.add(listener);
    return () => {
      hapticsListeners.delete(listener);
    };
  },

  isEnabled(): boolean {
    return readHapticsPreference();
  },

  /** Crisp micro-tick on button tap or UI toggle. */
  tap(): boolean {
    return triggerVibration([8]);
  },

  /** Firm tactile placement thud for pieces and marks. */
  place(): boolean {
    return triggerVibration([14]);
  },

  /** Multi-pulse capture, wall slam, or shockwave impact. */
  impact(): boolean {
    return triggerVibration([18, 25, 10]);
  },

  /** Celebratory rhythmic burst on match victory. */
  win(): boolean {
    return triggerVibration([20, 40, 20, 40, 45]);
  },

  /** Double bump feedback for illegal moves or blocked actions. */
  error(): boolean {
    return triggerVibration([35, 30, 35]);
  },
} as const;
