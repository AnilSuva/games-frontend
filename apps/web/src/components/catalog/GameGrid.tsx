import { Fragment } from "react";
import type { GameMetadata } from "@/platform/registry/types";
import { GameCard } from "./GameCard";
import { GameTile } from "./GameTile";

interface GameGridProps {
  games: GameMetadata[];
  emptyMessage?: string;
  className?: string;
}

export function GameGrid({
  games,
  emptyMessage = "No games match your filter.",
  className = "",
}: GameGridProps) {
  if (games.length === 0) {
    return (
      <div className="py-12 text-center text-[#6b665f] rounded-2xl border border-dashed border-[#e6e3dc] bg-white/55">
        <p className="text-sm font-medium text-[#1c1917]">{emptyMessage}</p>
        <p className="text-xs mt-1 text-[#9c978e]">
          Try clearing the search query or selecting All.
        </p>
      </div>
    );
  }

  return (
    <section
      aria-label="Games catalog"
      className={`grid gap-2.5 sm:gap-4 lg:gap-5 grid-cols-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 ${className}`.trim()}
    >
      {games.map((game) => (
        <Fragment key={game.id}>
          <GameTile game={game} className="lg:hidden" />
          <GameCard game={game} className="hidden lg:flex" />
        </Fragment>
      ))}
    </section>
  );
}
