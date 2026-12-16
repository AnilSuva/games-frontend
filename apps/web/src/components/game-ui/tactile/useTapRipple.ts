"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type React from "react";

export interface TapRippleItem {
  id: number;
  x: number;
  y: number;
  size: number;
}

const RIPPLE_TTL_MS = 600;

/**
 * Tracks pointer-down coordinates on an interactive element to drive GPU-composited
 * water-ripple feedback with automatic cleanup and reduced-motion safety.
 */
export function useTapRipple(disabled = false) {
  const [ripples, setRipples] = useState<TapRippleItem[]>([]);
  const nextIdRef = useRef(0);
  const timersRef = useRef<Map<number, number>>(new Map());

  const removeRipple = useCallback((id: number) => {
    const timer = timersRef.current.get(id);
    if (timer !== undefined) {
      window.clearTimeout(timer);
      timersRef.current.delete(id);
    }
    setRipples((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const spawnRipple = useCallback(
    (event: React.PointerEvent<HTMLElement>) => {
      if (disabled) return;
      if (typeof window === "undefined") return;
      if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
        return;
      }

      const target = event.currentTarget;
      const rect = target.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      const hasPointerCoords = event.clientX !== 0 || event.clientY !== 0;
      const x = hasPointerCoords ? event.clientX - rect.left : rect.width / 2;
      const y = hasPointerCoords ? event.clientY - rect.top : rect.height / 2;
      const size = Math.max(rect.width, rect.height) * 0.95;

      const id = ++nextIdRef.current;
      setRipples((prev) => [...prev.slice(-4), { id, x, y, size }]);

      const timeoutId = window.setTimeout(() => {
        timersRef.current.delete(id);
        setRipples((prev) => prev.filter((item) => item.id !== id));
      }, RIPPLE_TTL_MS);
      timersRef.current.set(id, timeoutId);
    },
    [disabled],
  );

  useEffect(() => {
    const activeTimers = timersRef.current;
    return () => {
      activeTimers.forEach((timerId) => window.clearTimeout(timerId));
      activeTimers.clear();
    };
  }, []);

  return {
    ripples,
    spawnRipple,
    removeRipple,
  };
}
