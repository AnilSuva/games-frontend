"use client";

import { GolfLoading } from "@/games/arcade/mini-golf-duel/components/GolfLoading";
import { GameLoadingScreen } from "@/components/game-ui/GameLoadingScreen";
import React, { Suspense, useEffect, useMemo } from "react";
import { getGameMetadata } from "@/platform/registry";
import { CARTRIDGE_MAP } from "@/platform/registry/cartridges";
import { recordGameOpened } from "@/platform/storage/gameStatsStore";
import type {
  GameHostProps,
  GameLifecycle,
  GameMode,
  GameResult,
  IGameController,
  TurnAccent,
} from "@/games/common/types";

interface GameHostComponentProps {
  gameId: string;
  mode: GameMode;
  onGameOver: (result: GameResult) => void;
  onScoreUpdate?: (score: number) => void;
  onReady: (controller: IGameController) => void;
  onLifecycleChange?: (lifecycle: GameLifecycle) => void;
  onTurnChange?: (player: TurnAccent | null) => void;
}

function GameLoadingFallback({ title }: { title: string }) {
  return (
    <GameLoadingScreen
      title={title}
      subtitle="Downloading game components…"
      overlay={false}
    />
  );
}

export function GameHost({
  gameId,
  mode,
  onGameOver,
  onScoreUpdate,
  onReady,
  onLifecycleChange,
  onTurnChange,
}: GameHostComponentProps) {
  const metadata = useMemo(() => getGameMetadata(gameId), [gameId]);
  const Cartridge = CARTRIDGE_MAP[gameId];
  const isPlayableCartridge = Boolean(
    metadata && metadata.status !== "coming-soon" && Cartridge
  );

  useEffect(() => {
    if (isPlayableCartridge) {
      recordGameOpened(gameId);
    }
  }, [gameId, isPlayableCartridge]);

  if (!metadata) {
    return (
      <div className="p-8 text-center text-[#e0530a]">
        <p className="text-xs font-semibold">Game cartridge not found in registry.</p>
      </div>
    );
  }

  if (metadata.status === "coming-soon" || !Cartridge) {
    return (
      <div className="flex flex-col items-center justify-center w-full h-full min-h-[320px] p-6 text-center text-[#6b665f]">
        <div className="w-10 h-10 rounded-xl bg-white border border-[#e6e3dc] flex items-center justify-center text-[#1c1917] mb-3 text-lg">
          ⏳
        </div>
        <h2 className="text-base font-semibold text-[#1c1917] mb-1">{metadata.title}</h2>
        <p className="text-xs text-[#6b665f] max-w-xs leading-relaxed">
          This game cartridge is currently under active development. Check back soon.
        </p>
      </div>
    );
  }

  const hostProps: GameHostProps = {
    mode,
    onGameOver,
    onScoreUpdate,
    onReady,
    onLifecycleChange,
    onTurnChange,
  };

  return (
    <Suspense
      fallback={
        gameId === "mini-golf-duel" ? (
          <GolfLoading />
        ) : (
          <GameLoadingFallback title={metadata.title} />
        )
      }
    >
      <Cartridge {...hostProps} />
    </Suspense>
  );
}
