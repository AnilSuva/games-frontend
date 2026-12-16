"use client";

import { TactileSurface } from "@/components/game-ui/tactile/TactileSurface";
import { soundManager } from "@/platform/audio";
import { haptics } from "@/platform/haptics/haptics";
import type { DotsBoxesState, PlatformPlayer } from "../logic/types";

interface ScoreHeaderProps {
  state: DotsBoxesState;
  mode: "1v1" | "vs-bot" | "online";
  botDifficulty?: string;
  myOnlinePlayer?: PlatformPlayer | null;
  roomCode?: string | null;
  onChangeMode?: () => void;
}

export function ScoreHeader({
  state,
  mode,
  botDifficulty = "medium",
  myOnlinePlayer,
  roomCode,
  onChangeMode,
}: ScoreHeaderProps) {
  const { scores, currentPlayer, config, consecutiveBoxesThisTurn, status } = state;
  const totalBoxes = Math.max(1, config.rows * config.cols);

  const orangeName =
    mode === "online"
      ? myOnlinePlayer === "orange"
        ? "You"
        : "Opp"
      : mode === "vs-bot"
      ? "You"
      : "P1";

  const blueName =
    mode === "vs-bot"
      ? `Bot (${botDifficulty.charAt(0).toUpperCase()})`
      : mode === "online"
      ? myOnlinePlayer === "blue"
        ? "You"
        : "Opp"
      : "P2";

  const isOrangeTurn = status === "in_progress" && currentPlayer === "orange";
  const isBlueTurn = status === "in_progress" && currentPlayer === "blue";

  return (
    <div className="w-full max-w-[540px] mx-auto shrink-0 flex flex-col gap-1">
      {/* Compact single-row score + mode bar */}
      <div className="w-full flex items-center justify-between gap-1.5 sm:gap-2">
        {/* Orange Player */}
        <div
          className={`flex-1 min-w-0 h-9 flex items-center justify-between px-2.5 rounded-xl border transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
            isOrangeTurn
              ? "bg-[#fff7ed] border-[#fdba74] text-[#9a3412] scale-[1.02] shadow-xs opacity-100"
              : "bg-white/85 border-[#e6e3dc] text-[#6b665f] scale-[0.98] opacity-75"
          }`}
        >
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="w-2.5 h-2.5 rounded-full bg-[#e0530a] shrink-0" />
            <span className="text-[11px] font-semibold text-[#1c1917] truncate">
              {orangeName}
            </span>
            {isOrangeTurn && consecutiveBoxesThisTurn > 0 && (
              <span className="text-[9px] font-black uppercase tracking-wider text-[#e0530a] shrink-0">
                +1
              </span>
            )}
          </div>
          <span className="text-base font-black font-mono text-[#e0530a] tabular-nums ml-1">
            {scores.orange}
          </span>
        </div>

        {/* Center Modes / Room Chip */}
        {onChangeMode ? (
          <TactileSurface
            as="button"
            type="button"
            onClick={() => {
              haptics.tap();
              soundManager.play("buttonClick");
              onChangeMode();
            }}
            className="tactile-btn h-8 px-2.5 rounded-xl bg-white/90 border border-[#e6e3dc] sm:hover:border-[#1c1917]/30 text-[10px] font-semibold text-[#6b665f] sm:hover:text-[#1c1917] flex items-center gap-1 shrink-0 cursor-pointer"
          >
            <span className="relative z-10">
              {mode === "online" ? (roomCode ? `Leave · ${roomCode}` : "Leave") : "Modes"}
            </span>
          </TactileSurface>
        ) : (
          <span className="text-[10px] font-bold tracking-wider text-[#9c978e] uppercase px-1 shrink-0">
            VS
          </span>
        )}

        {/* Blue Player */}
        <div
          className={`flex-1 min-w-0 h-9 flex items-center justify-between px-2.5 rounded-xl border transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
            isBlueTurn
              ? "bg-[#eff6ff] border-[#93c5fd] text-[#1d4ed8] scale-[1.02] shadow-xs opacity-100"
              : "bg-white/85 border-[#e6e3dc] text-[#6b665f] scale-[0.98] opacity-75"
          }`}
        >
          <span className="text-base font-black font-mono text-[#2563eb] tabular-nums mr-1">
            {scores.blue}
          </span>
          <div className="flex items-center gap-1.5 min-w-0">
            {isBlueTurn && consecutiveBoxesThisTurn > 0 && (
              <span className="text-[9px] font-black uppercase tracking-wider text-[#2563eb] shrink-0">
                +1
              </span>
            )}
            <span className="text-[11px] font-semibold text-[#1c1917] truncate">
              {blueName}
            </span>
            <span className="w-2.5 h-2.5 rounded-full bg-[#2563eb] shrink-0" />
          </div>
        </div>
      </div>

      {/* Slim 3px Match Progress Bar */}
      <div className="w-full bg-[#e6e3dc] rounded-full h-[3px] overflow-hidden flex">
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
    </div>
  );
}
