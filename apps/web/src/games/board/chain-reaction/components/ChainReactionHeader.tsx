import React from "react";
import { TactileSurface } from "@/components/game-ui/tactile/TactileSurface";
import { soundManager } from "@/platform/audio";
import { haptics } from "@/platform/haptics/haptics";
import type { Player } from "../logic/types";

interface ChainReactionHeaderProps {
  currentPlayer: Player;
  counts: Record<Player, number>;
  movesPlayed?: number;
  mode: "1v1" | "vs-bot" | "online";
  humanPlayer?: Player;
  isOnline?: boolean;
  isMatchPaused?: boolean;
  roomCode?: string | null;
  onChangeMode?: () => void;
}

export function ChainReactionHeader({
  currentPlayer,
  counts,
  mode,
  humanPlayer = "X",
  isOnline = false,
  isMatchPaused = false,
  roomCode = null,
  onChangeMode,
}: ChainReactionHeaderProps) {
  const isPlayer1Turn = currentPlayer === "X";
  const isPlayer2Turn = currentPlayer === "O";

  const p1Label =
    mode === "online" || isOnline
      ? humanPlayer === "X"
        ? "You"
        : "Opp"
      : mode === "vs-bot" && humanPlayer === "X"
      ? "You"
      : "P1";

  const p2Label =
    mode === "online" || isOnline
      ? humanPlayer === "O"
        ? "You"
        : "Opp"
      : mode === "vs-bot" && humanPlayer === "X"
      ? "Bot"
      : "P2";

  return (
    <div className="w-full max-w-[480px] mx-auto flex items-center justify-between gap-1.5 sm:gap-2 select-none">
      {/* Player 1 (Orange, X) */}
      <div
        className={`flex-1 min-w-0 h-9 flex items-center justify-between gap-1.5 px-2.5 rounded-xl border transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          isPlayer1Turn
            ? "bg-[#fff7ed] border-[#fdba74] shadow-xs scale-[1.02] opacity-100"
            : "bg-white/85 border-[#e6e3dc] scale-[0.98] opacity-75"
        }`}
      >
        <div className="flex items-center gap-1.5 min-w-0">
          <div className="w-2.5 h-2.5 rounded-full bg-[#e0530a] shrink-0" />
          <span className="text-[11px] font-semibold tracking-tight text-[#1c1917] truncate">
            {p1Label}
          </span>
        </div>
        <span className="text-sm font-black text-[#e0530a] font-mono tabular-nums shrink-0">
          {counts.X}
        </span>
      </div>

      {/* Modes / Leave · Room Chip */}
      {onChangeMode ? (
        <TactileSurface
          as="button"
          type="button"
          onClick={() => {
            haptics.tap();
            soundManager.play("buttonClick");
            onChangeMode();
          }}
          className="tactile-btn h-8 px-2.5 rounded-xl bg-white/90 border border-[#e6e3dc] sm:hover:border-[#1c1917]/30 text-[10px] font-semibold text-[#6b665f] sm:hover:text-[#1c1917] shrink-0 cursor-pointer"
        >
          <span className="relative z-10">
            {isOnline
              ? isMatchPaused
                ? "Reconnecting..."
                : roomCode
                ? `Leave · ${roomCode}`
                : "Leave"
              : "Modes"}
          </span>
        </TactileSurface>
      ) : (
        <div className="text-[10px] font-bold tracking-wider text-[#9c978e] uppercase px-1 shrink-0">
          VS
        </div>
      )}

      {/* Player 2 (Blue, O) */}
      <div
        className={`flex-1 min-w-0 h-9 flex items-center justify-between gap-1.5 px-2.5 rounded-xl border transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          isPlayer2Turn
            ? "bg-[#eff6ff] border-[#93c5fd] shadow-xs scale-[1.02] opacity-100"
            : "bg-white/85 border-[#e6e3dc] scale-[0.98] opacity-75"
        }`}
      >
        <span className="text-sm font-black text-[#2563eb] font-mono tabular-nums shrink-0">
          {counts.O}
        </span>
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="text-[11px] font-semibold tracking-tight text-[#1c1917] truncate text-right">
            {p2Label}
          </span>
          <div className="w-2.5 h-2.5 rounded-full bg-[#2563eb] shrink-0" />
        </div>
      </div>
    </div>
  );
}
