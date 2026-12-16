import type { GameMetadata } from "@/platform/registry/types";

export type CatalogFilterId = "all" | "online" | "board" | "arcade" | "utility";

export interface CatalogFilterCounts {
  all: number;
  online: number;
  board: number;
  arcade: number;
  utility: number;
}

export interface CatalogFilterChip {
  id: CatalogFilterId;
  label: string;
  count: number;
}

/**
 * Returns whether a manifest entry is released and visible in the public catalog.
 */
export function isPlayableCatalogGame(game: Pick<GameMetadata, "status" | "isVisible">): boolean {
  return game.status === "available" && game.isVisible !== false;
}

/**
 * Returns whether a game supports live online multiplayer.
 */
export function isGameOnlineCapable(
  game: Pick<GameMetadata, "id" | "supportedModes">,
): boolean {
  return game.supportedModes.includes("online-2p") || game.id === "uno-no-mercy";
}

function matchesFilterCategory(
  game: Pick<GameMetadata, "id" | "category" | "supportedModes">,
  activeFilter: CatalogFilterId,
): boolean {
  switch (activeFilter) {
    case "all":
      return true;
    case "online":
      return isGameOnlineCapable(game);
    case "board":
      return game.category === "board";
    case "arcade":
      return game.category === "arcade";
    case "utility":
      return game.category === "random-royale";
  }
}

function matchesSearchQuery(game: GameMetadata, searchQuery?: string): boolean {
  const normalized = searchQuery?.trim().toLowerCase() ?? "";
  if (!normalized) return true;

  if (game.title.toLowerCase().includes(normalized)) return true;
  if (game.shortDescription.toLowerCase().includes(normalized)) return true;
  if (game.tags.some((tag) => tag.toLowerCase().includes(normalized))) return true;
  if (getGameModeBadges(game).some((badge) => badge.toLowerCase().includes(normalized))) {
    return true;
  }
  return false;
}

/**
 * Filters playable, visible games by the active catalog chip and optional search query.
 * Unreleased `coming-soon` stubs never leak into playable catalog results.
 */
export function filterCatalogGames<T extends GameMetadata>(
  games: readonly T[],
  activeFilter: CatalogFilterId,
  searchQuery?: string,
): T[] {
  return games.filter(
    (game) =>
      isPlayableCatalogGame(game) &&
      matchesFilterCategory(game, activeFilter) &&
      matchesSearchQuery(game, searchQuery),
  );
}

/**
 * Filters `coming-soon` stubs for the muted bottom teaser section.
 * Hidden when filtering strictly by online multiplayer or party tools.
 */
export function filterComingSoonGames<T extends GameMetadata>(
  games: readonly T[],
  activeFilter: CatalogFilterId,
  searchQuery?: string,
): T[] {
  if (activeFilter === "online" || activeFilter === "utility") {
    return [];
  }

  return games.filter(
    (game) =>
      game.status === "coming-soon" &&
      game.isVisible !== false &&
      (activeFilter === "all" || game.category === activeFilter) &&
      matchesSearchQuery(game, searchQuery),
  );
}

/**
 * Computes exact playable game counts for every filter chip.
 */
export function getCatalogFilterCounts(games: readonly GameMetadata[]): CatalogFilterCounts {
  const playable = games.filter(isPlayableCatalogGame);

  let online = 0;
  let board = 0;
  let arcade = 0;
  let utility = 0;

  for (const game of playable) {
    if (isGameOnlineCapable(game)) online += 1;
    if (game.category === "board") board += 1;
    else if (game.category === "arcade") arcade += 1;
    else if (game.category === "random-royale") utility += 1;
  }

  return {
    all: playable.length,
    online,
    board,
    arcade,
    utility,
  };
}

/**
 * Builds ordered filter chip definitions with accurate live counts.
 */
export function getCatalogFilterChips(games: readonly GameMetadata[]): CatalogFilterChip[] {
  const counts = getCatalogFilterCounts(games);
  return [
    { id: "all", label: "All", count: counts.all },
    { id: "online", label: "Online", count: counts.online },
    { id: "board", label: "Board & Card", count: counts.board },
    { id: "arcade", label: "Arcade", count: counts.arcade },
    { id: "utility", label: "Party & Tools", count: counts.utility },
  ];
}

/**
 * Returns scannable, consistent display badges summarizing how each game is played.
 */
export function getGameModeBadges(game: GameMetadata): string[] {
  if (game.status !== "available") {
    return ["Coming Soon"];
  }

  const badges: string[] = [];

  if (isGameOnlineCapable(game)) {
    badges.push("Online");
  }

  if (game.id === "uno-no-mercy") {
    badges.push("2–12P");
    return badges;
  }

  if (game.id === "spin-wheel") {
    badges.push("Group Tool");
    return badges;
  }

  if (game.id === "light-fingers") {
    badges.push("Multi-Touch");
  }

  if (game.supportedModes.includes("pvp-bot")) {
    badges.push("vs Bot");
  }

  if (game.supportedModes.includes("local-2p")) {
    badges.push("1v1");
  }

  return badges;
}
