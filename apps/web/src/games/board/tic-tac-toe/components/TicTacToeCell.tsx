"use client";

import type { CSSProperties } from "react";
import type { CellValue, Player } from "../logic/types";

interface TicTacToeCellProps {
  index: number;
  value: CellValue;
  previewPlayer: Player | null;
  isWinningCell: boolean;
  hasWinner: boolean;
  winner: Player | null;
  isDisabled: boolean;
  motionClass: string;
  motionStyle: CSSProperties | undefined;
  onClick: (index: number) => void;
}

export function TicTacToeCell({
  index,
  value,
  previewPlayer,
  isWinningCell,
  hasWinner,
  winner,
  isDisabled,
  motionClass,
  motionStyle,
  onClick,
}: TicTacToeCellProps) {
  const row = Math.floor(index / 3) + 1;
  const col = (index % 3) + 1;

  const accessibleLabel = value
    ? `Row ${row}, Column ${col}, ${value === "X" ? "Player 1 marked X" : "Player 2 marked O"}`
    : `Row ${row}, Column ${col}, empty`;

  const isDimmed = hasWinner && !isWinningCell;

  // Cell state surface styling
  const surfaceStyles = isWinningCell
    ? winner === "X"
      ? "bg-[#fff7ed] border-[#fdba74]"
      : "bg-[#eff6ff] border-[#93c5fd]"
    : value !== null
    ? "bg-white border-[#e6e3dc]"
    : "bg-[#faf9f6] border-[#e6e3dc] sm:hover:bg-white sm:hover:border-[#cfc9be]";

  const canShowPreview = value === null && !isDisabled && previewPlayer !== null;

  return (
    <div className={motionClass} style={motionStyle}>
      <button
        type="button"
        onClick={() => onClick(index)}
        disabled={isDisabled || value !== null}
        aria-label={accessibleLabel}
        className={`ttt-cell-well group relative w-full aspect-square rounded-xl sm:rounded-2xl border overflow-hidden flex items-center justify-center select-none active:scale-[0.95] disabled:active:scale-100 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1c1917] focus-visible:ring-offset-2 motion-reduce:transition-none motion-reduce:transform-none cursor-pointer ${surfaceStyles} ${
          isDimmed ? "opacity-45" : "opacity-100"
        }`}
      >
        {/* Subtle radial color aura behind placed marks */}
        {value === "X" && (
          <span
            className={`pointer-events-none absolute inset-2 rounded-full transition-opacity duration-300 ${
              isWinningCell ? "opacity-100" : "opacity-65"
            }`}
            style={{
              background:
                "radial-gradient(circle, rgba(224, 83, 10, 0.14) 0%, rgba(249, 115, 22, 0.04) 55%, transparent 75%)",
            }}
            aria-hidden="true"
          />
        )}
        {value === "O" && (
          <span
            className={`pointer-events-none absolute inset-2 rounded-full transition-opacity duration-300 ${
              isWinningCell ? "opacity-100" : "opacity-65"
            }`}
            style={{
              background:
                "radial-gradient(circle, rgba(37, 99, 235, 0.14) 0%, rgba(56, 189, 248, 0.04) 55%, transparent 75%)",
            }}
            aria-hidden="true"
          />
        )}

        {/* Ghost preview silhouette on hover / touch press before release */}
        {canShowPreview && previewPlayer === "X" && (
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="#e0530a"
            strokeWidth={2.75}
            strokeLinecap="round"
            strokeLinejoin="round"
            className="w-10 h-10 sm:w-12 sm:h-12 opacity-0 sm:group-hover:opacity-25 group-active:opacity-35 transition-opacity duration-150 pointer-events-none"
            aria-hidden="true"
          >
            <line x1="18" y1="6" x2="6" y2="18" />
            <line x1="6" y1="6" x2="18" y2="18" />
          </svg>
        )}
        {canShowPreview && previewPlayer === "O" && (
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="#2563eb"
            strokeWidth={2.75}
            strokeLinecap="round"
            strokeLinejoin="round"
            className="w-10 h-10 sm:w-12 sm:h-12 opacity-0 sm:group-hover:opacity-25 group-active:opacity-35 transition-opacity duration-150 pointer-events-none"
            aria-hidden="true"
          >
            <circle cx="12" cy="12" r="7.5" />
          </svg>
        )}

        {/* Player 1 Mark: Animated Crisp Two-Stroke Orange X */}
        {value === "X" && (
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="#e0530a"
            strokeWidth={3.1}
            strokeLinecap="round"
            strokeLinejoin="round"
            className={`relative z-10 w-10 h-10 sm:w-12 sm:h-12 ttt-mark-pop ${
              isWinningCell ? "ttt-win-mark" : ""
            }`}
            aria-hidden="true"
          >
            <line
              x1="18"
              y1="6"
              x2="6"
              y2="18"
              className="ttt-stroke-draw"
              style={{ "--ttt-dash": 18, "--ttt-delay": "0ms" } as CSSProperties}
            />
            <line
              x1="6"
              y1="6"
              x2="18"
              y2="18"
              className="ttt-stroke-draw"
              style={{ "--ttt-dash": 18, "--ttt-delay": "70ms" } as CSSProperties}
            />
          </svg>
        )}

        {/* Player 2 Mark: Animated Smooth 360-degree Sweep Blue O */}
        {value === "O" && (
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="#2563eb"
            strokeWidth={3.1}
            strokeLinecap="round"
            strokeLinejoin="round"
            className={`relative z-10 w-10 h-10 sm:w-12 sm:h-12 ttt-mark-pop ${
              isWinningCell ? "ttt-win-mark" : ""
            }`}
            aria-hidden="true"
          >
            <circle
              cx="12"
              cy="12"
              r="7.5"
              transform="rotate(-90 12 12)"
              className="ttt-circle-draw"
            />
          </svg>
        )}
      </button>
    </div>
  );
}
