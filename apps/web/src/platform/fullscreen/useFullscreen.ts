"use client";

import { type RefObject, useCallback, useEffect, useRef, useState } from "react";
import {
  enterFullscreen,
  enterFullscreenIfAllowed,
  exitFullscreen,
  getWasManuallyExited,
  isCurrentlyFullscreen,
  isFullscreenSupported,
  isMobileFullscreenEligible,
  resetManualFullscreenExit,
  syncFullscreenChangeExit,
  toggleFullscreen,
} from "./fullscreenManager";

export interface UseFullscreenResult {
  isFullscreen: boolean;
  isSupported: boolean;
  enter: (element?: HTMLElement) => Promise<boolean>;
  exit: () => Promise<boolean>;
  toggle: (element?: HTMLElement) => Promise<boolean>;
}

/**
 * Subscribes to standard and vendor-prefixed fullscreen events, tracks support
 * and active state safely across SSR/hydration, and notifies layout/canvas observers
 * via a rAF-scheduled `resize` event whenever fullscreen transitions occur.
 */
export function useFullscreen(): UseFullscreenResult {
  // Initialize safely for SSR hydration; real browser capabilities sync on mount.
  const [isSupported, setIsSupported] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const prevFullscreenRef = useRef(false);

  useEffect(() => {
    if (typeof document === "undefined") {
      return;
    }

    let rafId: number | null = null;
    const syncInitial = () => {
      setIsSupported(isFullscreenSupported());
      const active = isCurrentlyFullscreen();
      prevFullscreenRef.current = active;
      setIsFullscreen(active);
    };

    // Defer initial DOM capability probe onto rAF so we avoid synchronous setState in effect body.
    rafId = window.requestAnimationFrame(syncInitial);

    const handleFullscreenChange = () => {
      const nowActive = syncFullscreenChangeExit(prevFullscreenRef.current);
      prevFullscreenRef.current = nowActive;
      setIsFullscreen(nowActive);

      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
      rafId = window.requestAnimationFrame(() => {
        window.dispatchEvent(new Event("resize"));
        rafId = null;
      });
    };

    document.addEventListener("fullscreenchange", handleFullscreenChange);
    document.addEventListener("webkitfullscreenchange", handleFullscreenChange);

    return () => {
      document.removeEventListener("fullscreenchange", handleFullscreenChange);
      document.removeEventListener("webkitfullscreenchange", handleFullscreenChange);
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
    };
  }, []);

  const enter = useCallback((element?: HTMLElement) => enterFullscreen(element), []);
  const exit = useCallback(() => exitFullscreen({ manual: true }), []);
  const toggle = useCallback((element?: HTMLElement) => toggleFullscreen(element), []);

  return {
    isFullscreen,
    isSupported,
    enter,
    exit,
    toggle,
  };
}

/**
 * Attaches a one-shot passive `pointerdown` capture safety net for direct-URL visits
 * (when the player bypassed the catalog) and cleanly exits fullscreen when leaving
 * the game route back to the catalog.
 */
export function useGameFullscreenLifecycle(
  containerRef: RefObject<HTMLElement | null>,
  gameKey: string,
): void {
  const previousGameKeyRef = useRef<string | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof window === "undefined") {
      return;
    }

    if (previousGameKeyRef.current !== null && previousGameKeyRef.current !== gameKey) {
      resetManualFullscreenExit();
    }
    previousGameKeyRef.current = gameKey;

    const targetEl = (el.closest(".active-game-page") as HTMLElement | null) ?? el;
    let active = true;

    const handleFirstPointerDown = (event: PointerEvent) => {
      if (!active) {
        return;
      }

      // Skip header controls (Back, Home, Fullscreen Toggle) so exiting/toggling doesn't clash.
      if (event.target instanceof Element && event.target.closest(".active-game-header")) {
        return;
      }

      if (!isMobileFullscreenEligible()) {
        return;
      }

      active = false;
      targetEl.removeEventListener("pointerdown", handleFirstPointerDown, { capture: true });

      if (!isCurrentlyFullscreen() && !getWasManuallyExited()) {
        void enterFullscreenIfAllowed();
      }
    };

    if (isMobileFullscreenEligible() && !isCurrentlyFullscreen() && !getWasManuallyExited()) {
      targetEl.addEventListener("pointerdown", handleFirstPointerDown, {
        capture: true,
        passive: true,
      });
    }

    return () => {
      active = false;
      targetEl.removeEventListener("pointerdown", handleFirstPointerDown, { capture: true });
      window.requestAnimationFrame(() => {
        if (!el.isConnected && !window.location.pathname.startsWith("/games/")) {
          void exitFullscreen({ manual: false });
        }
      });
    };
  }, [containerRef, gameKey]);
}

