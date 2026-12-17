"use client";

import { useEffect } from "react";
import { filterAnalyticsEvent } from "@/platform/analytics";

declare global {
  interface Window {
    va?: (...args: unknown[]) => void;
    vaq?: unknown[][];
  }
}

// Vercel's first-party script tracks initial views and browser history changes.
export function WebAnalytics() {
  useEffect(() => {
    if (document.getElementById("omniplay-analytics")) return;
    window.va ??= (...args) => (window.vaq ??= []).push(args);
    window.va("beforeSend", filterAnalyticsEvent);

    const script = document.createElement("script");
    script.id = "omniplay-analytics";
    script.src = "/_vercel/insights/script.js";
    script.defer = true;
    document.head.appendChild(script);
  }, []);

  return null;
}
