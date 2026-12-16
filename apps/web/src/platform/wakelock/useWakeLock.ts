"use client";

import { useEffect } from "react";
import { acquireWakeLock, releaseWakeLock } from "./wakeLockManager";

/**
 * Keeps mobile and desktop screens awake while `enabled` is true.
 * Automatically re-acquires the sentinel when returning to a visible tab
 * (`visibilitychange`) and releases cleanly on disable or unmount.
 */
export function useWakeLock(enabled: boolean): void {
  useEffect(() => {
    if (typeof document === "undefined" || !enabled) {
      void releaseWakeLock();
      return;
    }

    let isActiveEffect = true;
    void acquireWakeLock();

    const handleVisibilityChange = () => {
      if (!isActiveEffect) {
        return;
      }
      if (document.visibilityState === "visible") {
        void acquireWakeLock();
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      isActiveEffect = false;
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      void releaseWakeLock();
    };
  }, [enabled]);
}
