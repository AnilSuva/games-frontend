"use client";

import type { DotsBoxesState, PlatformPlayer } from "../logic/types";

interface ScoreHeaderProps {
  state: DotsBoxesState;
  mode: "1v1" | "vs-bot" | "online";
  botDifficulty?: string;
  myOnlinePlayer?: PlatformPlayer | null;
}

export function ScoreHeader({
  state,
  mode,
  botDifficulty = "medium",
  myOnlinePlayer,
}: ScoreHeaderProps) {
  const { scores, currentPlayer, config, consecutiveBoxesThisTurn, status } = state;
  const totalBoxes = config.rows * config.cols;
  const totalCompleted = scores.orange + scores.blue;

  const orangeName =
    mode === "online"
      ? myOnlinePlayer === "orange"
        ? "You (Orange)"
        : "Opponent (Orange)"
      : "Player 1 (Orange)";

  const blueName =
    mode === "vs-bot"
      ? `Bot (${botDifficulty.charAt(0).toUpperCase() + botDifficulty.slice(1)})`
      : mode === "online"
      ? myOnlinePlayer === "blue"
        ? "You (Blue)"
        : "Opponent (Blue)"
      : "Player 2 (Blue)";

  const isOrangeTurn = status === "in_progress" && currentPlayer === "orange";
  const isBlueTurn = status === "in_progress" && currentPlayer === "blue";

  return (
    <div className="w-full max-w-[440px] mx-auto mb-2.5 flex flex-col gap-1.5">
      {/* Player Score Pills */}
      <div className="grid grid-cols-2 gap-2.5">
        {/* Orange Player */}
        <div
          className={`flex items-center justify-between px-3 py-2 rounded-xl border transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
            isOrangeTurn
              ? "bg-[#fff7ed] border-[#fdba74] text-[#9a3412] scale-[1.03] shadow-xs opacity-100"
              : "bg-white/85 border-[#e6e3dc] text-[#6b665f] scale-[0.98] opacity-75"
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-2.5 h-2.5 rounded-full bg-[#e0530a] shrink-0" />
            <div className="flex flex-col text-left min-w-0">
              <span className="text-[11px] font-semibold text-[#1c1917] truncate">
                {orangeName}
              </span>
              {isOrangeTurn && consecutiveBoxesThisTurn > 0 ? (
                <span className="inline-flex items-center gap-1 mt-0.5 text-[9px] font-black uppercase tracking-wider text-[#e0530a] animate-pulse">
                  +1 TURN
                </span>
              ) : isOrangeTurn ? (
                <span className="text-[10px] text-[#c2410c] font-medium">Active Turn</span>
              ) : null}
            </div>
          </div>
          <span className="text-xl font-black font-mono text-[#e0530a] tabular-nums ml-1">
            {scores.orange}
          </span>
        </div>

        {/* Blue Player */}
        <div
          className={`flex items-center justify-between px-3 py-2 rounded-xl border transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
            isBlueTurn
              ? "bg-[#eff6ff] border-[#93c5fd] text-[#1d4ed8] scale-[1.03] shadow-xs opacity-100"
              : "bg-white/85 border-[#e6e3dc] text-[#6b665f] scale-[0.98] opacity-75"
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-2.5 h-2.5 rounded-full bg-[#2563eb] shrink-0" />
            <div className="flex flex-col text-left min-w-0">
              <span className="text-[11px] font-semibold text-[#1c1917] truncate">
                {blueName}
              </span>
              {isBlueTurn && consecutiveBoxesThisTurn > 0 ? (
                <span className="inline-flex items-center gap-1 mt-0.5 text-[9px] font-black uppercase tracking-wider text-[#2563eb] animate-pulse">
                  +1 TURN
                </span>
              ) : isBlueTurn ? (
                <span className="text-[10px] text-[#1d4ed8] font-medium">Active Turn</span>
              ) : null}
            </div>
          </div>
          <span className="text-xl font-black font-mono text-[#2563eb] tabular-nums ml-1">
            {scores.blue}
          </span>
        </div>
      </div>

      {/* Match progress bar */}
      <div className="w-full bg-[#e6e3dc] rounded-full h-1.5 overflow-hidden flex">
        <div
          className="bg-[#e0530a] transition-all duration-300"
          style={{ width: `${(scores.orange / totalBoxes) * 100}%` }}
        />
        <div className="bg-transparent flex-1" />
        <div
          className="bg-[#2563eb] transition-all duration-300"
          style={{ width: `${(scores.blue / totalBoxes) * 100}%` }}
        />
      </div>
      <div className="flex justify-between items-center text-[11px] text-[#6b665f] px-1">
        <span>Boxes: {totalCompleted} / {totalBoxes}</span>
        <span>
          {totalBoxes - totalCompleted === 1
            ? "1 remaining"
            : `${totalBoxes - totalCompleted} remaining`}
        </span>
      </div>
    </div>
  );
}
