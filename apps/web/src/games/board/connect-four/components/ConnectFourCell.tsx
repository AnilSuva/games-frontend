"use client";

import { memo, type CSSProperties } from "react";
import type { Player } from "../logic/types";
import { ConnectFourDisc } from "./ConnectFourDisc";

interface ConnectFourCellProps {
  value: Player | null;
  isWinningCell: boolean;
  hasWinner?: boolean;
  motionClass?: string;
  motionStyle?: CSSProperties;
}

export const ConnectFourCell = memo(function ConnectFourCell({
  value,
  isWinningCell,
  hasWinner = false,
  motionClass = "",
  motionStyle,
}: ConnectFourCellProps) {
  const isDimmed = hasWinner && value !== null && !isWinningCell;

  return (
    <div
      className={`relative w-full aspect-square rounded-full flex items-center justify-center ${motionClass}`}
      style={motionStyle}
      aria-hidden="true"
    >
      {value ? (
        <ConnectFourDisc
          player={value === "R" ? "X" : "O"}
          isWinning={isWinningCell}
          isDimmed={isDimmed}
        />
      ) : (
        <div className="w-full h-full rounded-full bg-white shadow-[inset_0_2px_4px_rgba(28,25,23,0.09)]" />
      )}
    </div>
  );
});
