"use client";

import { soundManager } from "@/platform/audio";
import type {
  UnoCardColor,
  UnoPublicPlayerInfo,
} from "@/platform/multiplayer/types";
import type { TableSeatPosition } from "../logic/uiHelpers";
import { UnoTurnTimer } from "./UnoTurnTimer";
import { TactileSurface } from "@/components/game-ui/tactile/TactileSurface";
import { haptics } from "@/platform/haptics/haptics";

interface UnoTableSeatProps {
  player: UnoPublicPlayerInfo;
  position: TableSeatPosition;
  activeColor: UnoCardColor;
  isTurn: boolean;
  isNext: boolean;
  direction: 1 | -1;
  mercyLimit: number;
  turnDeadlineAt: number | null;
  totalTimeoutMs: number;
  pendingAction: boolean;
  canCatch: boolean;
  onCatchUno: (targetPlayerId: string) => void;
  compact?: boolean;
  inspecting?: boolean;
  onInspectToggle?: () => void;
  animateSwapPulse?: boolean;
  animateDrawBack?: boolean;
}

const ACTIVE_TURN_RING: Record<UnoCardColor, string> = {
  red: "border-[#dc2626] ring-3 ring-[#dc2626]/30",
  yellow: "border-[#eab308] ring-3 ring-[#eab308]/40",
  green: "border-[#16a34a] ring-3 ring-[#16a34a]/30",
  blue: "border-[#2563eb] ring-3 ring-[#2563eb]/30",
};

const AVATAR_TINTS = [
  "bg-rose-600 text-white",
  "bg-blue-600 text-white",
  "bg-emerald-600 text-white",
  "bg-amber-500 text-stone-950",
  "bg-purple-600 text-white",
  "bg-cyan-600 text-white",
  "bg-orange-600 text-white",
  "bg-indigo-600 text-white",
  "bg-teal-600 text-white",
  "bg-pink-600 text-white",
  "bg-lime-600 text-stone-950",
  "bg-fuchsia-600 text-white",
];

export function UnoTableSeat({
  player,
  position,
  activeColor,
  isTurn,
  isNext,
  direction,
  mercyLimit,
  turnDeadlineAt,
  totalTimeoutMs,
  pendingAction,
  canCatch,
  onCatchUno,
  compact = false,
  inspecting = false,
  onInspectToggle,
  animateSwapPulse = false,
  animateDrawBack = false,
}: UnoTableSeatProps) {
  const isSide = position === "left" || position === "right";
  const isMuted = player.status !== "active";
  const isDanger =
    player.status === "active" &&
    player.cardCount >= Math.max(1, mercyLimit - 5);

  const name = player.displayName || `Seat ${player.seat + 1}`;
  const initial = name.charAt(0).toUpperCase();
  const avatarTone = AVATAR_TINTS[player.seat % AVATAR_TINTS.length];

  const widthClass = compact
    ? isSide
      ? "w-[74px] sm:w-[116px] p-1 sm:p-1.5"
      : "w-[78px] sm:w-[122px] p-1 sm:p-1.5"
    : isSide
    ? "w-[76px] sm:w-[132px] p-1.5 sm:p-2"
    : "w-[96px] sm:w-[136px] p-1.5 sm:p-2";

  return (
    <div
      onClick={onInspectToggle}
      role={onInspectToggle ? "button" : undefined}
      tabIndex={onInspectToggle ? 0 : undefined}
      onKeyDown={
        onInspectToggle
          ? (e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onInspectToggle();
              }
            }
          : undefined
      }
      className={`relative rounded-2xl border bg-white/95 transition-transform duration-200 flex flex-col gap-0.5 sm:gap-1 shadow-xs ${
        onInspectToggle ? "cursor-pointer" : ""
      } ${widthClass} ${
        isMuted
          ? "bg-stone-200/80 border-stone-300 opacity-60"
          : isTurn
          ? `${ACTIVE_TURN_RING[activeColor]} shadow-md scale-[1.03]`
          : isDanger
          ? "border-rose-400 bg-rose-50/90 animate-pulse"
          : "border-[#dfd9cd]"
      } ${animateSwapPulse ? "ring-3 ring-amber-400 scale-[1.06]" : ""}`}
    >
      {animateDrawBack && !isMuted && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-2 -right-2 w-4 h-5 rounded-sm bg-[#1c1917] border border-white shadow uno-draw-flight z-20"
        />
      )}

      {/* Top Role Badge (TURN / NEXT) */}
      {isTurn && !isMuted && (
        <span className="absolute -top-2.5 left-1/2 -translate-x-1/2 px-1.5 py-0.5 rounded-full bg-[#1c1917] text-white text-[8px] sm:text-[9px] font-black uppercase tracking-wider shadow whitespace-nowrap">
          PLAYING
        </span>
      )}
      {!isTurn && isNext && !isMuted && (
        <span className="absolute -top-2.5 left-1/2 -translate-x-1/2 px-1.5 py-0.5 rounded-full bg-amber-300 border border-amber-400 text-stone-950 text-[8px] sm:text-[9px] font-black uppercase tracking-wider shadow whitespace-nowrap">
          {direction === 1 ? "NEXT ↻" : "NEXT ↺"}
        </span>
      )}

      {/* Avatar + Name + Card Count */}
      <div className="flex items-center justify-between gap-1 pt-0.5">
        <div className="flex items-center gap-1 min-w-0">
          <span
            className={`${
              compact ? "w-4 h-4 sm:w-5 sm:h-5 text-[9px] sm:text-[10px]" : "w-5 h-5 sm:w-6 sm:h-6 text-[10px] sm:text-xs"
            } rounded-full flex items-center justify-center font-black shrink-0 ${
              isMuted ? "bg-stone-400 text-white" : avatarTone
            }`}
          >
            {initial}
          </span>
          <span className="text-[9px] sm:text-xs font-bold text-[#1c1917] truncate">
            {name}
          </span>
        </div>

        {player.status === "active" ? (
          <span
            className={`px-1 sm:px-1.5 py-0.5 rounded-md font-mono text-[9px] sm:text-xs font-black shrink-0 flex items-center gap-0.5 ${
              isDanger
                ? "bg-rose-600 text-white"
                : "bg-[#f7f6f2] text-[#1c1917] border border-[#e6e3dc]"
            }`}
            title={`${player.cardCount} cards`}
          >
            <span className="hidden sm:inline text-[9px] opacity-70">🃏</span>
            {player.cardCount}
          </span>
        ) : (
          <span className="px-1 py-0.5 rounded bg-stone-300 text-stone-800 text-[8px] font-extrabold uppercase shrink-0">
            {player.status === "eliminated_mercy"
              ? "MERCY"
              : player.status === "kicked_afk"
              ? "AFK"
              : "LEFT"}
          </span>
        )}
      </div>

      {/* Bottom Meta Row: Timer / UNO! / CATCH! */}
      <div className="flex items-center justify-between gap-1 min-h-[14px] sm:min-h-[16px]">
        {isTurn && !isMuted && (
          <UnoTurnTimer
            turnDeadlineAt={turnDeadlineAt}
            totalTimeoutMs={totalTimeoutMs}
            isMyTurn={false}
            compact
          />
        )}
        {player.unoCalled && player.status === "active" && (
          <span className="px-1 py-0.2 rounded bg-amber-400 text-stone-950 text-[8px] font-black">
            UNO!
          </span>
        )}
        {canCatch && player.vulnerableToUnoCatch && (
          <TactileSurface
            as="button"
            type="button"
            disabled={pendingAction}
            hapticCue="none"
            rippleColor="rgba(255, 255, 255, 0.28)"
            onClick={(e) => {
              e.stopPropagation();
              haptics.impact();
              soundManager.play("tileBreak");
              onCatchUno(player.playerId);
            }}
            className="ml-auto px-1.5 py-0.5 rounded bg-rose-600 hover:bg-rose-700 text-white text-[8px] sm:text-[9px] font-black uppercase tracking-wider cursor-pointer animate-bounce"
          >
            <span className="relative z-10">CATCH!</span>
          </TactileSurface>
        )}
      </div>

      {/* Tap-to-inspect Tooltip (helpful for dense 7–12 player mobile tables) */}
      {inspecting && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="absolute z-40 top-full left-1/2 -translate-x-1/2 mt-1 w-36 rounded-xl bg-[#1c1917] text-white p-2 shadow-xl text-[10px] flex flex-col gap-1 border border-stone-700"
        >
          <span className="font-bold truncate">{name}</span>
          <span className="text-stone-300">
            {player.status === "active"
              ? `${player.cardCount} card${player.cardCount === 1 ? "" : "s"} · Seat #${player.seat + 1}`
              : `Status: ${player.status}`}
          </span>
          {canCatch && player.vulnerableToUnoCatch && (
            <button
              type="button"
              disabled={pendingAction}
              onClick={() => {
                soundManager.play("tileBreak");
                onCatchUno(player.playerId);
              }}
              className="mt-0.5 w-full py-1 rounded bg-rose-600 text-white font-black uppercase cursor-pointer"
            >
              Catch UNO (+2)
            </button>
          )}
        </div>
      )}
    </div>
  );
}
