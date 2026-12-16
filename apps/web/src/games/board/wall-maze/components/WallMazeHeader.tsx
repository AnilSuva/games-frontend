import React from "react";
import { TactileSurface } from "@/components/game-ui/tactile/TactileSurface";
import { soundManager } from "@/platform/audio";
import { haptics } from "@/platform/haptics/haptics";
import { INITIAL_WALLS } from "../logic/rules";
import type { Player } from "../logic/types";

interface WallMazeHeaderProps {
  currentPlayer: Player;
  wallsLeft: Record<Player, number>;
  mode: "local-2p" | "pvp-bot" | "online-2p";
  localPlayerSeat?: Player;
  isBotThinking?: boolean;
  roomCode?: string | null;
  onChangeMode?: () => void;
}

function WallPips({ remaining, accent }: { remaining: number; accent: string }) {
  return (
    <div className="flex items-center gap-[2px]" aria-hidden="true">
      {Array.from({ length: INITIAL_WALLS }).map((_, i) => (
        <span
          key={i}
          className="w-[3px] h-2.5 rounded-full transition-colors duration-150"
          style={{
            backgroundColor: i < remaining ? accent : "#e6e3dc",
            opacity: i < remaining ? 0.9 : 0.7,
          }}
        />
      ))}
    </div>
  );
}

export function WallMazeHeader({
  currentPlayer,
  wallsLeft,
  mode,
  localPlayerSeat = "X",
  isBotThinking = false,
  roomCode = null,
  onChangeMode,
}: WallMazeHeaderProps) {
  const isP1Turn = currentPlayer === "X";
  const isP2Turn = currentPlayer === "O";

  const p1Label =
    mode === "pvp-bot"
      ? "You ▲"
      : mode === "online-2p"
      ? localPlayerSeat === "X"
        ? "You ▲"
        : "Opp ▲"
      : "P1 ▲";

  const p2Label =
    mode === "pvp-bot"
      ? isBotThinking
        ? "Bot..."
        : "Bot ▼"
      : mode === "online-2p"
      ? localPlayerSeat === "O"
        ? "You ▼"
        : "Opp ▼"
      : "P2 ▼";

  return (
    <div className="w-full shrink-0 flex items-center justify-between gap-1.5 sm:gap-2 select-none">
      {/* Player 1: Orange (Goal: Top) */}
      <div
        className={`flex-1 min-w-0 h-10 flex items-center gap-1.5 px-2.5 rounded-xl border transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          isP1Turn
            ? "bg-[#fff7ed] border-[#fdba74] shadow-xs scale-[1.02] opacity-100"
            : "bg-white/85 border-[#e6e3dc] scale-[0.98] opacity-75"
        }`}
      >
        <div className="w-2.5 h-2.5 rounded-full bg-[#e0530a] border border-white shadow-2xs shrink-0" />
        <div className="flex flex-col min-w-0 flex-1">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[11px] font-semibold tracking-tight text-[#1c1917] truncate">
              {p1Label}
            </span>
            <span className="text-[10px] font-mono font-semibold text-[#6b665f] tabular-nums shrink-0">
              {wallsLeft.X}w
            </span>
          </div>
          <WallPips remaining={wallsLeft.X} accent="#e0530a" />
        </div>
      </div>

      {/* Modes / Leave Chip */}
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
            {mode === "online-2p" ? (roomCode ? `Leave · ${roomCode}` : "Leave") : "Modes"}
          </span>
        </TactileSurface>
      ) : (
        <div className="text-[10px] font-bold tracking-wider text-[#9c978e] uppercase shrink-0">
          VS
        </div>
      )}

      {/* Player 2: Blue (Goal: Bottom) */}
      <div
        className={`flex-1 min-w-0 h-10 flex items-center justify-end gap-1.5 px-2.5 rounded-xl border transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          isP2Turn
            ? "bg-[#eff6ff] border-[#93c5fd] shadow-xs scale-[1.02] opacity-100"
            : "bg-white/85 border-[#e6e3dc] scale-[0.98] opacity-75"
        }`}
      >
        <div className="flex flex-col min-w-0 flex-1">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[10px] font-mono font-semibold text-[#6b665f] tabular-nums shrink-0">
              {wallsLeft.O}w
            </span>
            <span className="text-[11px] font-semibold tracking-tight text-[#1c1917] truncate text-right">
              {p2Label}
            </span>
          </div>
          <div className="flex justify-end">
            <WallPips remaining={wallsLeft.O} accent="#2563eb" />
          </div>
        </div>
        <div className="w-2.5 h-2.5 rounded-full bg-[#2563eb] border border-white shadow-2xs shrink-0" />
      </div>
    </div>
  );
}
