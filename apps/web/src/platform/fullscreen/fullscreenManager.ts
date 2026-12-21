/**
 * Cross-browser client-safe Fullscreen API manager for OmniPlay.
 *
 * Designed to fail silently (never throwing or emitting unhandled promise
 * rejections) on browsers that restrict the Fullscreen API (e.g. iOS Safari,
 * SSR, or blocked iframe environments) and to respect user manual exits.
 */

type FullscreenCapableElement = HTMLElement & {
  webkitRequestFullscreen?: () => Promise<void> | void;
};

type FullscreenCapableDocument = Document & {
  webkitFullscreenEnabled?: boolean;
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
};

export interface ExitFullscreenOptions {
  /**
   * Whether the exit was initiated explicitly by the user (e.g. Exit button).
   * Set to `false` for programmatic exits like navigating back to the catalog
   * so returning to a game later is not treated as a manual refusal.
   */
  manual?: boolean;
}

const PROGRAMMATIC_EXIT_GRACE_MS = 1000;
const TABLET_MIN_VIEWPORT_PX = 600;

let wasManuallyExited = false;
let lastProgrammaticExitAt = 0;

/**
 * Returns true only on mobile-phone viewports with coarse touch input.
 * Excludes desktop browsers (including narrow resized windows and touchscreen
 * laptops) and excludes tablets (where the shortest viewport side is >= 600px).
 */
export function isMobileFullscreenEligible(): boolean {
  if (typeof window === "undefined") {
    return false;
  }

  const width = window.innerWidth;
  const height = window.innerHeight;
  if (!(width > 0 && height > 0)) {
    return false;
  }

  if (Math.min(width, height) >= TABLET_MIN_VIEWPORT_PX) {
    return false;
  }

  if (typeof window.matchMedia === "function") {
    try {
      const hasCoarsePrimary = window.matchMedia("(pointer: coarse)").matches;
      const hasFinePrimary = window.matchMedia("(pointer: fine)").matches;
      return hasCoarsePrimary && !hasFinePrimary;
    } catch {
      return false;
    }
  }

  const touchPoints =
    typeof navigator !== "undefined" && typeof navigator.maxTouchPoints === "number"
      ? navigator.maxTouchPoints
      : 0;
  return touchPoints > 0;
}

function getFullscreenDocument(): FullscreenCapableDocument | null {
  if (typeof document === "undefined") {
    return null;
  }
  return document as FullscreenCapableDocument;
}

function resolveTargetElement(element?: HTMLElement | null): FullscreenCapableElement | null {
  if (element) {
    return element as FullscreenCapableElement;
  }
  const doc = getFullscreenDocument();
  return (doc?.documentElement as FullscreenCapableElement | null) ?? null;
}

/**
 * Returns whether the current browser context exposes a usable Fullscreen API.
 */
export function isFullscreenSupported(element?: HTMLElement | null): boolean {
  const doc = getFullscreenDocument();
  if (!doc) {
    return false;
  }

  const enabledFlag = doc.fullscreenEnabled ?? doc.webkitFullscreenEnabled;
  if (enabledFlag === false) {
    return false;
  }

  const target = resolveTargetElement(element);
  if (!target) {
    return false;
  }

  return (
    typeof target.requestFullscreen === "function" ||
    typeof target.webkitRequestFullscreen === "function"
  );
}

/**
 * Returns true when an element is currently presented in fullscreen mode.
 */
export function isCurrentlyFullscreen(): boolean {
  const doc = getFullscreenDocument();
  if (!doc) {
    return false;
  }
  return Boolean(doc.fullscreenElement || doc.webkitFullscreenElement);
}

/**
 * Whether the player explicitly exited fullscreen inside the current game session.
 */
export function getWasManuallyExited(): boolean {
  return wasManuallyExited;
}

/**
 * Resets the manual-exit flag (for example on new game launch or explicit Enter click).
 */
export function resetManualFullscreenExit(): void {
  wasManuallyExited = false;
  lastProgrammaticExitAt = 0;
}

/**
 * Marks that the player explicitly exited fullscreen so subsequent game gestures
 * avoid forcing fullscreen against their preference.
 */
export function markManualFullscreenExit(): void {
  wasManuallyExited = true;
}

/**
 * Reconciles `wasManuallyExited` when the browser emits a `fullscreenchange` event
 * transitioning out of fullscreen (e.g. via Esc key or mobile back/swipe gesture).
 */
export function syncFullscreenChangeExit(wasFullscreenBefore: boolean): boolean {
  const nowFullscreen = isCurrentlyFullscreen();
  if (nowFullscreen) {
    return true;
  }

  if (wasFullscreenBefore) {
    const isWithinProgrammaticGrace =
      lastProgrammaticExitAt > 0 && Date.now() - lastProgrammaticExitAt < PROGRAMMATIC_EXIT_GRACE_MS;
    if (isWithinProgrammaticGrace) {
      lastProgrammaticExitAt = 0;
    } else {
      wasManuallyExited = true;
    }
  }

  return false;
}

/**
 * Requests browser fullscreen synchronously inside the calling user gesture.
 * Uses `{ navigationUI: "hide" }` to conceal mobile browser bars, with fallback
 * for older engines and safe Promise catching so it never throws.
 */
export function enterFullscreen(element?: HTMLElement): Promise<boolean> {
  wasManuallyExited = false;
  lastProgrammaticExitAt = 0;

  if (!isFullscreenSupported(element)) {
    return Promise.resolve(false);
  }

  const target = resolveTargetElement(element);
  if (!target) {
    return Promise.resolve(false);
  }

  if (isCurrentlyFullscreen()) {
    return Promise.resolve(true);
  }

  try {
    let result: unknown;
    if (typeof target.requestFullscreen === "function") {
      try {
        result = target.requestFullscreen({ navigationUI: "hide" });
      } catch {
        // Older engines can throw synchronously when given the options object.
        result = target.requestFullscreen();
      }
    } else if (typeof target.webkitRequestFullscreen === "function") {
      result = target.webkitRequestFullscreen();
    } else {
      return Promise.resolve(false);
    }

    if (result && typeof (result as Promise<void>).then === "function") {
      return (result as Promise<void>).then(
        () => true,
        () => false,
      );
    }

    return Promise.resolve(true);
  } catch {
    return Promise.resolve(false);
  }
}

/**
 * Requests fullscreen automatically on a new game launch on mobile devices only
 * (resets any prior session's manual exit). No-ops on desktop and tablet.
 */
export function enterAutoFullscreen(element?: HTMLElement): Promise<boolean> {
  if (!isMobileFullscreenEligible()) {
    return Promise.resolve(false);
  }
  resetManualFullscreenExit();
  return enterFullscreen(element);
}

/**
 * Requests fullscreen on an in-game interaction on mobile devices only, unless
 * the player manually exited fullscreen earlier during this session.
 */
export function enterFullscreenIfAllowed(element?: HTMLElement): Promise<boolean> {
  if (wasManuallyExited || !isMobileFullscreenEligible()) {
    return Promise.resolve(false);
  }
  return enterFullscreen(element);
}

/**
 * Exits fullscreen safely when active.
 */
export function exitFullscreen(options: ExitFullscreenOptions = {}): Promise<boolean> {
  const { manual = true } = options;

  if (manual) {
    wasManuallyExited = true;
    lastProgrammaticExitAt = 0;
  } else {
    lastProgrammaticExitAt = Date.now();
  }

  const doc = getFullscreenDocument();
  if (!doc || !isCurrentlyFullscreen()) {
    if (!manual) {
      lastProgrammaticExitAt = 0;
    }
    return Promise.resolve(false);
  }

  try {
    let result: unknown;
    if (typeof doc.exitFullscreen === "function") {
      result = doc.exitFullscreen();
    } else if (typeof doc.webkitExitFullscreen === "function") {
      result = doc.webkitExitFullscreen();
    } else {
      lastProgrammaticExitAt = 0;
      return Promise.resolve(false);
    }

    if (result && typeof (result as Promise<void>).then === "function") {
      return (result as Promise<void>).then(
        () => true,
        () => {
          lastProgrammaticExitAt = 0;
          return false;
        },
      );
    }

    return Promise.resolve(true);
  } catch {
    lastProgrammaticExitAt = 0;
    return Promise.resolve(false);
  }
}

/**
 * Toggles fullscreen state from an explicit user action (such as the HUD button).
 */
export function toggleFullscreen(element?: HTMLElement): Promise<boolean> {
  if (isCurrentlyFullscreen()) {
    return exitFullscreen({ manual: true });
  }
  resetManualFullscreenExit();
  return enterFullscreen(element);
}
