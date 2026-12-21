"use client";

import { useParams } from "next/navigation";
import { GolfLoading } from "@/games/arcade/mini-golf-duel/components/GolfLoading";
import { GameLoadingScreen } from "@/components/game-ui/GameLoadingScreen";
import { getGameMetadata } from "@/platform/registry";

export default function GameLoading() {
  const { gameId } = useParams<{ gameId: string }>();
  if (gameId === "mini-golf-duel") {
    return <div className="active-game-page relative"><GolfLoading /></div>;
  }
  const title = (gameId ? getGameMetadata(gameId)?.title : undefined) ?? "OmniPlay";
  return (
    <div className="active-game-page flex-1 flex min-h-0 flex-col w-full">
      <GameLoadingScreen
        title={title}
        subtitle="Loading game arena…"
        overlay={false}
      />
    </div>
  );
}
