"use client";

import React from "react";
import { TactileSurface } from "./tactile/TactileSurface";

export interface GameLoadingSyncStatus {
  localReady: boolean;
  remoteReady: boolean;
  localLabel?: string;
  remoteLabel?: string;
}

export interface GameLoadingScreenProps {
  title: string;
  subtitle?: string;
  variant?: "light" | "dark";
  overlay?: boolean;
  syncStatus?: GameLoadingSyncStatus | null;
  onRetry?: () => void;
}

/**
 * Unified loading and two-device readiness screen for all OmniPlay games.
 * Covers dynamic cartridge downloads, Phaser engine compilation, texture
 * synthesis, and online two-player ready barriers so players never see a
 * blank colored frame on cold network loads.
 */
export function GameLoadingScreen({
  title,
  subtitle = "Preparing game arena & components…",
  variant = "light",
  overlay = true,
  syncStatus = null,
  onRetry,
}: GameLoadingScreenProps) {
  const isDark = variant === "dark";

  const wrapperClass = overlay
    ? `absolute inset-0 z-30 flex flex-col items-center justify-center p-5 text-center select-none ${
        isDark ? "bg-[#070a12]/95" : "bg-[#f7f6f2]/96"
      } backdrop-blur-sm`
    : `flex-1 w-full h-full min-h-[300px] flex flex-col items-center justify-center p-5 text-center select-none ${
        isDark ? "bg-[#070a12]" : "bg-[#f7f6f2]"
      }`;

  const cardClass = isDark
    ? "relative w-full max-w-[300px] rounded-2xl bg-slate-900/95 border border-slate-700/80 shadow-[0_20px_50px_rgba(0,0,0,0.7)] px-5 py-6 flex flex-col items-center overflow-hidden"
    : "relative w-full max-w-[300px] rounded-2xl bg-white/95 border border-[#e6e3dc] shadow-[0_14px_38px_rgba(28,25,23,0.1)] px-5 py-6 flex flex-col items-center overflow-hidden";

  const titleClass = isDark
    ? "text-sm font-bold tracking-tight text-white"
    : "text-sm font-bold tracking-tight text-[#1c1917]";

  const subtitleClass = isDark
    ? "text-[11px] font-medium text-slate-400 mt-1 leading-relaxed"
    : "text-[11px] font-medium text-[#6b665f] mt-1 leading-relaxed";

  return (
    <div className={wrapperClass} role="status" aria-live="polite">
      <div className={cardClass}>
        {/* Ambient Dual-Player Top Hairline Accent */}
        <div
          className="pointer-events-none absolute top-0 inset-x-0 h-[3px]"
          style={{
            background: "linear-gradient(90deg, #e0530a 0%, #f59e0b 50%, #2563eb 100%)",
          }}
          aria-hidden="true"
        />

        {onRetry ? (
          <>
            <div
              className={`w-11 h-11 rounded-xl flex items-center justify-center mb-3 border ${
                isDark
                  ? "bg-rose-500/15 border-rose-500/35 text-rose-400"
                  : "bg-rose-50 border-rose-200 text-rose-600"
              }`}
            >
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M12 9v4m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"
                />
              </svg>
            </div>
            <h2 className={titleClass}>{title}</h2>
            <p className={subtitleClass}>Couldn&apos;t finish loading game assets.</p>
            <TactileSurface
              as="button"
              type="button"
              onClick={onRetry}
              className={`mt-4 px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer ${
                isDark
                  ? "bg-white text-slate-950 hover:bg-slate-100"
                  : "bg-[#1c1917] text-white hover:bg-[#322f2c]"
              }`}
            >
              Try Again
            </TactileSurface>
          </>
        ) : (
          <>
            {/* Dual-Player Counter-Rotating Orbital Loader */}
            <div className="relative w-12 h-12 mb-3.5 flex items-center justify-center" aria-hidden="true">
              <div
                className={`absolute inset-0 rounded-full border-2 ${
                  isDark ? "border-orange-500/20" : "border-[#e0530a]/20"
                } border-t-[#e0530a] animate-spin`}
              />
              <div
                className={`absolute inset-1.5 rounded-full border-2 ${
                  isDark ? "border-blue-500/20" : "border-[#2563eb]/20"
                } border-b-[#2563eb] animate-spin [animation-direction:reverse] [animation-duration:1.35s]`}
              />
              <div className="w-2.5 h-2.5 rounded-full bg-gradient-to-br from-[#e0530a] to-[#2563eb] animate-pulse" />
            </div>

            <h2 className={titleClass}>{title}</h2>
            <p className={subtitleClass}>{subtitle}</p>

            {/* Optional Two-Device Multiplayer Readiness Pills */}
            {syncStatus ? (
              <div
                className={`mt-3.5 flex items-center justify-center gap-2 px-3 py-1.5 rounded-xl border text-[11px] font-mono ${
                  isDark
                    ? "bg-slate-950/70 border-slate-700/70"
                    : "bg-[#faf9f6] border-[#e6e3dc]"
                }`}
              >
                <span
                  className={`flex items-center gap-1.5 font-semibold ${
                    syncStatus.localReady
                      ? isDark
                        ? "text-emerald-400"
                        : "text-emerald-700"
                      : isDark
                      ? "text-slate-400"
                      : "text-[#6b665f]"
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      syncStatus.localReady ? "bg-emerald-500" : "bg-amber-500 animate-pulse"
                    }`}
                  />
                  {syncStatus.localLabel ?? "You"}: {syncStatus.localReady ? "Ready ✓" : "Loading"}
                </span>
                <span className={isDark ? "text-slate-600" : "text-[#d2cecd]"}>•</span>
                <span
                  className={`flex items-center gap-1.5 font-semibold ${
                    syncStatus.remoteReady
                      ? isDark
                        ? "text-emerald-400"
                        : "text-emerald-700"
                      : isDark
                      ? "text-amber-300"
                      : "text-amber-700"
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      syncStatus.remoteReady ? "bg-emerald-500" : "bg-amber-500 animate-ping"
                    }`}
                  />
                  {syncStatus.remoteLabel ?? "Rival"}: {syncStatus.remoteReady ? "Ready ✓" : "Loading…"}
                </span>
              </div>
            ) : (
              <div
                className={`mt-3.5 w-36 h-1.5 rounded-full overflow-hidden ${
                  isDark ? "bg-slate-800" : "bg-[#eeece6]"
                }`}
                aria-hidden="true"
              >
                <div
                  className="h-full w-1/2 rounded-full animate-pulse"
                  style={{
                    background: "linear-gradient(90deg, #e0530a 0%, #2563eb 100%)",
                  }}
                />
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
