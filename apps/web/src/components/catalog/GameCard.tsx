"use client";

import Link from "next/link";
import type { GameMetadata } from "@/platform/registry/types";
import { soundManager } from "@/platform/audio";
import { haptics } from "@/platform/haptics/haptics";
import {
  enterFullscreen,
  resetManualFullscreenExit,
} from "@/platform/fullscreen/fullscreenManager";
import { TapRippleLayer } from "@/components/game-ui/tactile/TactileSurface";
import { useTapRipple } from "@/components/game-ui/tactile/useTapRipple";
import {
  formatGameStatBadge,
  useGameStats,
} from "@/platform/storage/gameStatsStore";
import { getGameModeBadges } from "./catalogFilters";
import { GameArtwork } from "./GameArtwork";

interface GameCardProps {
  game: GameMetadata;
  className?: string;
}

export function ModeBadgePill({
  label,
  compact = false,
}: {
  label: string;
  compact?: boolean;
}) {
  const isOnline = label === "Online";
  const isLargeParty = label === "2–12P";

  const toneClass = isOnline
    ? "bg-emerald-50/90 text-emerald-800 border-emerald-200/80"
    : isLargeParty
    ? "bg-orange-50/90 text-[#c2410c] border-orange-200/80"
    : "bg-[#f4f2ec] text-[#57534e] border-[#e6e3dc]";

  const sizeClass = compact
    ? "px-1.5 py-0.5 text-[10px] leading-none"
    : "px-2 py-0.5 text-[11px] leading-tight";

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border font-medium whitespace-nowrap ${sizeClass} ${toneClass}`}
    >
      {isOnline && (
        <span
          className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0"
          aria-hidden="true"
        />
      )}
      {label}
    </span>
  );
}

export function GameCard({ game, className = "" }: GameCardProps) {
  const isAvailable = game.status === "available";
  const href = `/games/${game.id}`;
  const badges = getGameModeBadges(game);
  const { ripples, spawnRipple, removeRipple } = useTapRipple(!isAvailable);
  const { entries } = useGameStats();
  const statBadge = isAvailable ? formatGameStatBadge(entries[game.id]) : null;

  const categoryLabel =
    game.category === "board"
      ? "Board & Card"
      : game.category === "arcade"
      ? "Arcade"
      : "Party Tool";

  const content = (
    <>
      {isAvailable && (
        <TapRippleLayer
          ripples={ripples}
          onRemove={removeRipple}
          color="rgba(28, 25, 23, 0.12)"
        />
      )}

      <div className="relative z-10 flex flex-col">
        <GameArtwork id={game.id} size="card" />

        <div className="mt-3 flex items-center justify-between gap-2">
          <span className="text-[11px] font-medium text-[#78716c] tracking-wide">
            {categoryLabel}
          </span>

          {isAvailable ? (
            <span className="text-[11px] font-semibold text-[#1c1917] opacity-80 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:opacity-100">
              Play →
            </span>
          ) : (
            <span className="text-[11px] font-medium text-[#9c978e]">
              Coming soon
            </span>
          )}
        </div>

        <h3 className="mt-1 text-base font-semibold text-[#1c1917] tracking-tight truncate">
          {game.title}
        </h3>

        <p className="mt-1 min-h-[2.25rem] text-xs text-[#6b665f] line-clamp-2 leading-relaxed font-normal">
          {game.shortDescription}
        </p>
      </div>

      <div className="relative z-10 mt-3.5 pt-2.5 border-t border-[#f0eee9] flex items-center gap-1.5 overflow-hidden">
        {badges.slice(0, statBadge ? 2 : 3).map((badge) => (
          <ModeBadgePill key={badge} label={badge} />
        ))}
        {statBadge && (
          <span className="ml-auto inline-flex items-center rounded-full border border-orange-200/80 bg-orange-50/90 px-2 py-0.5 text-[11px] font-medium leading-tight text-[#c2410c] truncate max-w-[132px]">
            {statBadge}
          </span>
        )}
      </div>
    </>
  );

  if (!isAvailable) {
    return (
      <div
        aria-disabled="true"
        aria-label={`${game.title} - Coming Soon`}
        className={`relative flex flex-col justify-between p-4 rounded-2xl bg-[#faf9f6] border border-[#eeece6] opacity-70 cursor-default select-none ${className}`.trim()}
      >
        {content}
      </div>
    );
  }

  return (
    <Link
      href={href}
      aria-label={`${game.title} - Play`}
      onPointerDown={(e) => {
        spawnRipple(e);
        haptics.tap();
      }}
      onClick={() => {
        soundManager.play("buttonClick");
        resetManualFullscreenExit();
        void enterFullscreen();
      }}
      className={`catalog-cartridge group relative overflow-hidden flex flex-col justify-between p-4 rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1c1917] ${className}`.trim()}
    >
      {content}
    </Link>
  );
}
