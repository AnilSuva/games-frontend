"use client";

import { useMemo, useState } from "react";
import type { GameMetadata } from "@/platform/registry/types";
import { soundManager } from "@/platform/audio";
import { TactileSurface } from "@/components/game-ui/tactile/TactileSurface";
import { useServerWarmup } from "@/platform/multiplayer/serverWakeup";
import {
  type CatalogFilterId,
  filterCatalogGames,
  filterComingSoonGames,
  getCatalogFilterChips,
  getCatalogFilterCounts,
} from "./catalogFilters";
import { GameGrid } from "./GameGrid";
import { RecentlyPlayedStrip } from "./RecentlyPlayedStrip";

interface CatalogDashboardProps {
  games: GameMetadata[];
}

export function CatalogDashboard({ games }: CatalogDashboardProps) {
  const [activeFilter, setActiveFilter] = useState<CatalogFilterId>("all");
  const [searchQuery, setSearchQuery] = useState("");

  // Silent background warm-up ping as soon as the catalog opens.
  // No visible UI here — purely pre-warms the Render host before a user
  // enters an online match.
  useServerWarmup(true);

  const counts = useMemo(() => getCatalogFilterCounts(games), [games]);
  const chips = useMemo(() => getCatalogFilterChips(games), [games]);

  const filteredPlayable = useMemo(
    () => filterCatalogGames(games, activeFilter, searchQuery),
    [games, activeFilter, searchQuery],
  );

  const comingSoonGames = useMemo(
    () => filterComingSoonGames(games, activeFilter, searchQuery),
    [games, activeFilter, searchQuery],
  );

  const handleSelectFilter = (filterId: CatalogFilterId) => {
    if (filterId !== activeFilter) {
      soundManager.play("buttonClick");
    }
    setActiveFilter(filterId);
  };

  const handleClearSearch = () => {
    soundManager.play("buttonClick");
    setSearchQuery("");
  };

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Compact Catalog Heading & Live Counts */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex flex-col sm:flex-row sm:items-baseline sm:gap-3">
          <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-[#1c1917]">
            Choose a game
          </h1>
          <p className="text-xs sm:text-sm text-[#6b665f]">
            Instant board, card &amp; arcade games — zero installs.
          </p>
        </div>

        <div className="inline-flex items-center self-start sm:self-auto gap-1.5 rounded-full bg-white/80 border border-[#e6e3dc] px-2.5 py-1 text-[11px] font-medium text-[#57534e] shadow-2xs tabular-nums">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
          <span>{counts.all} Playable</span>
          <span className="text-[#d2cecd]">•</span>
          <span>{counts.online} Online</span>
        </div>
      </div>

      {/* Recently Played Horizontal Strip (hidden on first visit) */}
      <RecentlyPlayedStrip games={games} />

      {/* Tactile Filter Chip Rail + Compact Search */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5">
        <div
          className="flex items-center gap-1.5 sm:gap-2 overflow-x-auto no-scrollbar -mx-4 px-4 sm:mx-0 sm:px-0 py-0.5 sm:flex-wrap"
          role="group"
          aria-label="Filter catalog games"
        >
          {chips.map((chip) => {
            const isActive = activeFilter === chip.id;
            return (
              <TactileSurface
                key={chip.id}
                as="button"
                type="button"
                aria-pressed={isActive}
                onClick={() => handleSelectFilter(chip.id)}
                rippleColor={
                  isActive ? "rgba(247, 246, 242, 0.24)" : "rgba(28, 25, 23, 0.14)"
                }
                className={`tactile-btn shrink-0 inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1c1917] ${
                  isActive
                    ? "bg-[#1c1917] text-[#f7f6f2] border border-[#1c1917]"
                    : "bg-white text-[#6b665f] border border-[#e6e3dc] hover:text-[#1c1917] hover:border-[#d2cecd]"
                }`}
              >
                <span>{chip.label}</span>
                <span
                  className={`text-[10px] font-mono tabular-nums rounded-full px-1.5 py-0.25 ${
                    isActive
                      ? "bg-white/18 text-[#f7f6f2]"
                      : "bg-[#f4f2ec] text-[#78716c]"
                  }`}
                >
                  {chip.count}
                </span>
              </TactileSurface>
            );
          })}
        </div>

        {/* Compact Search Box */}
        <div className="relative md:w-56 shrink-0">
          <label htmlFor="game-search" className="sr-only">
            Search games
          </label>
          <input
            id="game-search"
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search games..."
            aria-label="Search games"
            className="w-full pl-8 pr-8 py-1.5 text-xs rounded-full bg-white border border-[#e6e3dc] text-[#1c1917] placeholder-[#9c978e] focus:outline-none focus:border-[#1c1917] transition-colors"
          />
          <svg
            className="w-3.5 h-3.5 text-[#9c978e] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={2}
            aria-hidden="true"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
            />
          </svg>
          {searchQuery && (
            <TactileSurface
              as="button"
              type="button"
              onClick={handleClearSearch}
              aria-label="Clear search"
              className="absolute right-1.5 top-1/2 -translate-y-1/2 w-5 h-5 rounded-full flex items-center justify-center text-xs text-[#78716c] hover:text-[#1c1917] hover:bg-[#f4f2ec] cursor-pointer"
            >
              ×
            </TactileSurface>
          )}
        </div>
      </div>

      {/* Playable Game Grid */}
      <div key={activeFilter} id="game-panel" className="catalog-grid-enter">
        <GameGrid games={filteredPlayable} />
      </div>

      {/* Muted Coming Soon Section (separated from playable cards) */}
      {comingSoonGames.length > 0 && (
        <section
          aria-label="Coming soon games"
          className="pt-4 sm:pt-6 space-y-2.5"
        >
          <div className="flex items-center gap-2">
            <h2 className="text-xs font-semibold uppercase tracking-[0.12em] text-[#817a71]">
              Coming Soon
            </h2>
            <span className="text-[11px] font-mono text-[#9c978e] tabular-nums">
              ({comingSoonGames.length})
            </span>
          </div>
          <GameGrid games={comingSoonGames} />
        </section>
      )}
    </div>
  );
}
