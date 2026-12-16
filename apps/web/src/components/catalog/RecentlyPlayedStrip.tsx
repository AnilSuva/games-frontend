"use client";

import { useMemo } from "react";
import Link from "next/link";
import type { GameMetadata } from "@/platform/registry/types";
import { soundManager } from "@/platform/audio";
import {
  enterFullscreen,
  resetManualFullscreenExit,
} from "@/platform/fullscreen/fullscreenManager";
import { TactileSurface } from "@/components/game-ui/tactile/TactileSurface";
import {
  formatGameStatBadge,
  useGameStats,
  type GameStatEntry,
} from "@/platform/storage/gameStatsStore";
import { isPlayableCatalogGame } from "./catalogFilters";
import { GameArtwork } from "./GameArtwork";

interface RecentlyPlayedStripProps {
  games: readonly GameMetadata[];
  limit?: number;
}

interface RecentStripItem {
  game: GameMetadata;
  entry: GameStatEntry;
  statBadge: string | null;
}

/**
 * Sleek horizontal strip of recently played live games for returning visitors.
 * Renders nothing (`null`) for first-time visitors with zero local history.
 */
export function RecentlyPlayedStrip({
  games,
  limit = 4,
}: RecentlyPlayedStripProps) {
  const { recentGames } = useGameStats();

  const playableById = useMemo(() => {
    const map = new Map<string, GameMetadata>();
    for (const game of games) {
      if (isPlayableCatalogGame(game)) {
        map.set(game.id, game);
      }
    }
    return map;
  }, [games]);

  const items = useMemo<RecentStripItem[]>(() => {
    const result: RecentStripItem[] = [];
    for (const entry of recentGames) {
      const game = playableById.get(entry.gameId);
      if (!game) continue;
      result.push({
        game,
        entry,
        statBadge: formatGameStatBadge(entry),
      });
      if (result.length >= limit) {
        break;
      }
    }
    return result;
  }, [recentGames, playableById, limit]);

  if (items.length === 0) {
    return null;
  }

  return (
    <section aria-label="Recently played games" className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#817a71]">
          Continue Playing
        </h2>
      </div>

      <div className="flex items-stretch gap-2.5 overflow-x-auto no-scrollbar -mx-4 px-4 sm:mx-0 sm:px-0 py-0.5 lg:grid lg:grid-cols-4 lg:gap-3 lg:overflow-visible">
        {items.map(({ game, statBadge }) => (
          <Link
            key={game.id}
            href={`/games/${game.id}`}
            aria-label={`Continue ${game.title}`}
            onClick={() => {
              soundManager.play("buttonClick");
              resetManualFullscreenExit();
              void enterFullscreen();
            }}
            className="group block shrink-0 w-[214px] sm:w-[232px] lg:w-auto rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1c1917]"
          >
            <TactileSurface
              as="div"
              hapticCue="tap"
              rippleColor="rgba(28, 25, 23, 0.12)"
              className="flex items-center gap-3 p-2.5 rounded-2xl bg-white shadow-[0_1px_3px_rgba(28,25,23,0.05),0_6px_14px_-6px_rgba(28,25,23,0.06)] transition-transform duration-200 group-hover:-translate-y-0.5 active:scale-[0.98]"
            >
              <GameArtwork id={game.id} size="mini" />

              <div className="relative z-10 min-w-0 flex-1">
                <p className="text-[13px] font-semibold text-[#1c1917] tracking-tight truncate leading-tight">
                  {game.title}
                </p>
                {statBadge ? (
                  <p className="mt-0.5 text-[11px] font-medium text-[#e0530a] truncate leading-tight">
                    {statBadge}
                  </p>
                ) : (
                  <p className="mt-0.5 text-[11px] text-[#78716c] truncate leading-tight">
                    Resume →
                  </p>
                )}
              </div>
            </TactileSurface>
          </Link>
        ))}
      </div>
    </section>
  );
}
