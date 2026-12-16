import React from "react";
import type { Player } from "../logic/types";

interface ChainReactionHeaderProps {
  currentPlayer: Player;
  counts: Record<Player, number>;
  movesPlayed: number;
  mode: "1v1" | "vs-bot";
  humanPlayer?: Player;
}

export function ChainReactionHeader({
  currentPlayer,
  counts,
  mode,
  humanPlayer = "X",
}: ChainReactionHeaderProps) {
  const isPlayer1Turn = currentPlayer === "X";
  const isPlayer2Turn = currentPlayer === "O";

  return (
    <div className="w-full max-w-[400px] mx-auto mb-2 px-1 flex items-center justify-between gap-3 select-none">
      {/* Player 1 (Orange, X) */}
      <div
        className={`flex-1 flex items-center gap-2 px-3 py-1.5 rounded-xl border transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          isPlayer1Turn
            ? "bg-[#fff7ed] border-[#fdba74] shadow-xs scale-[1.03] opacity-100"
            : "bg-white/85 border-[#e6e3dc] scale-[0.98] opacity-75"
        }`}
      >
        <div className="w-2.5 h-2.5 rounded-full bg-[#e0530a] shrink-0" />
        <div className="flex flex-col min-w-0 flex-1">
          <span className="text-[11px] font-semibold tracking-tight text-[#1c1917] truncate">
            {mode === "vs-bot" && humanPlayer === "X" ? "You (Orange)" : "Orange (P1)"}
          </span>
          <span className="text-[10px] text-[#6b665f] font-mono tabular-nums">
            {counts.X} {counts.X === 1 ? "orb" : "orbs"}
          </span>
        </div>
        {isPlayer1Turn && (
          <span className="relative flex h-2 w-2 shrink-0" aria-hidden="true">
            <span className="animate-ping motion-reduce:animate-none absolute inline-flex h-full w-full rounded-full bg-[#e0530a] opacity-75" />
            <span className="relative inline-flex rounded-full h-2 w-2 bg-[#e0530a]" />
          </span>
        )}
      </div>

      {/* VS / Turn Indicator */}
      <div className="text-[10px] font-bold tracking-wider text-[#9c978e] uppercase px-1">
        VS
      </div>

      {/* Player 2 (Blue, O) */}
      <div
        className={`flex-1 flex items-center justify-end gap-2 px-3 py-1.5 rounded-xl border transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          isPlayer2Turn
            ? "bg-[#eff6ff] border-[#93c5fd] shadow-xs scale-[1.03] opacity-100"
            : "bg-white/85 border-[#e6e3dc] scale-[0.98] opacity-75"
        }`}
      >
        {isPlayer2Turn && (
          <span className="relative flex h-2 w-2 shrink-0" aria-hidden="true">
            <span className="animate-ping motion-reduce:animate-none absolute inline-flex h-full w-full rounded-full bg-[#2563eb] opacity-75" />
            <span className="relative inline-flex rounded-full h-2 w-2 bg-[#2563eb]" />
          </span>
        )}
        <div className="flex flex-col min-w-0 flex-1 text-right">
          <span className="text-[11px] font-semibold tracking-tight text-[#1c1917] truncate">
            {mode === "vs-bot" && humanPlayer === "X" ? "Bot (Blue)" : "Blue (P2)"}
          </span>
          <span className="text-[10px] text-[#6b665f] font-mono tabular-nums">
            {counts.O} {counts.O === 1 ? "orb" : "orbs"}
          </span>
        </div>
        <div className="w-2.5 h-2.5 rounded-full bg-[#2563eb] shrink-0" />
      </div>
    </div>
  );
}
