"use client";

import { memo, type CSSProperties } from "react";

export interface ConnectFourDiscProps {
  player: "X" | "O";
  isWinning?: boolean;
  isDimmed?: boolean;
  isPreview?: boolean;
  className?: string;
}

const DISC_STYLES = {
  X: {
    background:
      "radial-gradient(circle at 35% 30%, #fb923c 0%, #e0530a 58%, #9a3412 100%)",
    baseShadow:
      "inset 0 2px 3px rgba(255, 255, 255, 0.35), inset 0 -2px 3px rgba(0, 0, 0, 0.25)",
    winShadow:
      "0 0 18px 3px rgba(224, 83, 10, 0.55), inset 0 2px 3px rgba(255, 255, 255, 0.4)",
    previewShadow:
      "0 4px 10px rgba(224, 83, 10, 0.35), inset 0 2px 3px rgba(255, 255, 255, 0.35), inset 0 -2px 3px rgba(0, 0, 0, 0.25)",
  },
  O: {
    background:
      "radial-gradient(circle at 35% 30%, #60a5fa 0%, #2563eb 58%, #1e3a8a 100%)",
    baseShadow:
      "inset 0 2px 3px rgba(255, 255, 255, 0.35), inset 0 -2px 3px rgba(0, 0, 0, 0.25)",
    winShadow:
      "0 0 18px 3px rgba(37, 99, 235, 0.55), inset 0 2px 3px rgba(255, 255, 255, 0.4)",
    previewShadow:
      "0 4px 10px rgba(37, 99, 235, 0.35), inset 0 2px 3px rgba(255, 255, 255, 0.35), inset 0 -2px 3px rgba(0, 0, 0, 0.25)",
  },
} as const;

/**
 * Single source of truth for Connect Four disc visuals across placed cells,
 * physics-animated falling discs, and column hover/touch preview discs.
 */
export const ConnectFourDisc = memo(function ConnectFourDisc({
  player,
  isWinning = false,
  isDimmed = false,
  isPreview = false,
  className = "",
}: ConnectFourDiscProps) {
  const palette = DISC_STYLES[player];

  const discStyle: CSSProperties = {
    background: palette.background,
    boxShadow: isWinning
      ? palette.winShadow
      : isPreview
      ? palette.previewShadow
      : palette.baseShadow,
  };

  return (
    <div
      className={`relative w-full h-full rounded-full flex items-center justify-center transition-opacity duration-300 ${
        isWinning ? "ttt-win-mark ring-2 ring-white/90" : ""
      } ${isDimmed ? "opacity-40" : isPreview ? "opacity-80 scale-95 transition-transform duration-150" : "opacity-100"} ${className}`.trim()}
      style={discStyle}
    >
      {/* Subtle concentric recessed groove matching physical token depth */}
      <span
        className="pointer-events-none w-[66%] h-[66%] rounded-full border border-black/15 shadow-[inset_0_1px_2px_rgba(0,0,0,0.22),0_1px_1px_rgba(255,255,255,0.24)]"
        aria-hidden="true"
      />
    </div>
  );
});
