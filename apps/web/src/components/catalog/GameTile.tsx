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
import { getGameModeBadges } from "./catalogFilters";
import { GameArtwork } from "./GameArtwork";
import { ModeBadgePill } from "./GameCard";

interface GameTileProps {
  game: GameMetadata;
  className?: string;
}

/**
 * Compact mobile/tablet cartridge tile designed for clean 2-column portrait scanning.
 */
export function GameTile({ game, className = "" }: GameTileProps) {
  const isAvailable = game.status === "available";
  const href = `/games/${game.id}`;
  const badges = getGameModeBadges(game);
  const { ripples, spawnRipple, removeRipple } = useTapRipple(!isAvailable);

  const content = (
    <>
      {isAvailable && (
        <TapRippleLayer
          ripples={ripples}
          onRemove={removeRipple}
          color="rgba(28, 25, 23, 0.12)"
        />
      )}

      <div className="relative z-10 w-full">
        <GameArtwork id={game.id} size="tile" />
      </div>

      <h3 className="relative z-10 mt-2 w-full text-center text-[13px] sm:text-sm font-semibold text-[#1c1917] tracking-tight leading-snug truncate">
        {game.title}
      </h3>

      <div className="relative z-10 mt-1.5 flex items-center justify-center gap-1 flex-nowrap max-w-full overflow-hidden">
        {badges.slice(0, 2).map((badge) => (
          <ModeBadgePill key={badge} label={badge} compact />
        ))}
      </div>
    </>
  );

  if (!isAvailable) {
    return (
      <div
        aria-disabled="true"
        aria-label={`${game.title} - Coming Soon`}
        className={`relative flex flex-col items-center justify-between p-2.5 sm:p-3 rounded-2xl bg-[#faf9f6] border border-[#eeece6] opacity-70 cursor-default select-none ${className}`.trim()}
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
      className={`catalog-cartridge group relative overflow-hidden flex flex-col items-center justify-between p-2.5 sm:p-3 rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1c1917] ${className}`.trim()}
    >
      {content}
    </Link>
  );
}
