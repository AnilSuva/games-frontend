"use client";

import { useRef, useState, useCallback } from "react";
import type { GameMetadata } from "@/platform/registry/types";
import type {
  GameLifecycle,
  GameMode,
  IGameController,
  TurnAccent,
  TurnAuraTheme,
} from "@/games/common/types";
import { GameHUD } from "./GameHUD";
import { GameHost } from "./GameHost";
import { PauseModal } from "./PauseModal";
import { QuickReactionOverlay } from "@/components/game-ui/QuickReactions";
import { useGameFullscreenLifecycle } from "@/platform/fullscreen/useFullscreen";
import { useWakeLock } from "@/platform/wakelock/useWakeLock";

interface GameContainerProps {
  game: GameMetadata;
}

interface AuraPaletteConfig {
  id: TurnAuraTheme;
  primaryRgb: string;
  secondaryRgb: string;
}

const AURA_LAYERS: readonly AuraPaletteConfig[] = [
  { id: "orange", primaryRgb: "224, 83, 10", secondaryRgb: "249, 115, 22" },
  { id: "blue", primaryRgb: "37, 99, 235", secondaryRgb: "56, 189, 248" },
  { id: "green", primaryRgb: "22, 163, 74", secondaryRgb: "74, 222, 128" },
  { id: "yellow", primaryRgb: "234, 179, 8", secondaryRgb: "250, 204, 21" },
] as const;

function resolveTurnTheme(turnPlayer: TurnAccent | null): TurnAuraTheme | null {
  switch (turnPlayer) {
    case "X":
    case "red":
      return "orange";
    case "O":
    case "blue":
      return "blue";
    case "green":
      return "green";
    case "yellow":
      return "yellow";
    default:
      return null;
  }
}

export function GameContainer({ game }: GameContainerProps) {
  const controllerRef = useRef<IGameController | null>(null);
  const shellRef = useRef<HTMLDivElement | null>(null);

  useGameFullscreenLifecycle(shellRef, game.id);

  const [isPaused, setIsPaused] = useState(false);
  const [lifecycle, setLifecycle] = useState<GameLifecycle>("pre-game");
  const [canChangeMode, setCanChangeMode] = useState(false);
  const [selectedMode] = useState<GameMode>(
    game.supportedModes[0] || "local-2p"
  );
  const [turnPlayer, setTurnPlayer] = useState<TurnAccent | null>(null);

  // Keep mobile & desktop screens awake only during live, unpaused gameplay.
  useWakeLock(lifecycle === "playing" && !isPaused);

  const activeTheme: TurnAuraTheme | null =
    lifecycle === "playing" ? resolveTurnTheme(turnPlayer) : null;

  // Pause / Resume callbacks
  const handlePause = useCallback(() => {
    setIsPaused(true);
    controllerRef.current?.pause?.();
  }, []);

  const handleResume = useCallback(() => {
    setIsPaused(false);
    controllerRef.current?.resume?.();
  }, []);

  const handleRestart = useCallback(() => {
    setIsPaused(false);
    controllerRef.current?.restart();
  }, []);

  const handleChangeMode = useCallback(() => {
    setIsPaused(false);
    controllerRef.current?.returnToModes?.();
  }, []);

  const handleGameOver = useCallback(() => {
    // Game cartridges handle their integrated end-of-game display directly
  }, []);

  const handleReady = useCallback((controller: IGameController) => {
    controllerRef.current = controller;
    setCanChangeMode(Boolean(controller.returnToModes));
  }, []);

  const handleLifecycleChange = useCallback((newLifecycle: GameLifecycle) => {
    setLifecycle(newLifecycle);
  }, []);

  return (
    <div
      ref={shellRef}
      className="active-game-shell relative flex min-h-0 w-full flex-1 flex-col overflow-hidden bg-[#f7f6f2]"
    >
      {/* Layered GPU-composited ambient turn auras (opacity-only cross-fade) */}
      {AURA_LAYERS.map((layer) => {
        const isActive = activeTheme === layer.id;
        return (
          <div
            key={layer.id}
            data-active={isActive ? "true" : "false"}
            className="turn-aura-layer pointer-events-none absolute inset-0 z-[1] overflow-hidden"
            style={{ opacity: isActive ? 1 : 0 }}
            aria-hidden="true"
          >
            {/* 1. Luminous 4-edge Perimeter Vignette (strongest at top & bottom) */}
            <div
              className="pointer-events-none absolute inset-0"
              style={{
                background: [
                  `linear-gradient(to bottom, rgba(${layer.primaryRgb}, 0.25) 0%, rgba(${layer.secondaryRgb}, 0.09) 18%, transparent 42%)`,
                  `linear-gradient(to top, rgba(${layer.primaryRgb}, 0.28) 0%, rgba(${layer.secondaryRgb}, 0.1) 20%, transparent 45%)`,
                  `linear-gradient(to right, rgba(${layer.primaryRgb}, 0.16) 0%, transparent 24%)`,
                  `linear-gradient(to left, rgba(${layer.primaryRgb}, 0.16) 0%, transparent 24%)`,
                ].join(", "),
              }}
            />

            {/* 2. Breathing Corner Ambient Orbs */}
            <div
              className="turn-ambient-orb pointer-events-none absolute -top-24 -left-24 h-80 w-80 sm:h-[420px] sm:w-[420px] rounded-full"
              style={{
                background: `radial-gradient(circle, rgba(${layer.secondaryRgb}, 0.24) 0%, rgba(${layer.primaryRgb}, 0.08) 45%, transparent 72%)`,
              }}
            />
            <div
              className="turn-ambient-orb turn-ambient-orb-alt pointer-events-none absolute -bottom-28 -right-24 h-88 w-88 sm:h-[460px] sm:w-[460px] rounded-full"
              style={{
                background: `radial-gradient(circle, rgba(${layer.primaryRgb}, 0.26) 0%, rgba(${layer.secondaryRgb}, 0.09) 46%, transparent 74%)`,
              }}
            />
          </div>
        );
      })}

      <GameHUD
        gameId={game.id}
        lifecycle={lifecycle}
        onPause={handlePause}
        onRestart={handleRestart}
        turnTheme={activeTheme}
      />

      {/* Floating reaction bubbles (pointer-events-none, never blocks gameplay) */}
      <QuickReactionOverlay />

      {/* Active Game Cartridge Frame */}
      <div className="active-game-stage relative z-10 flex min-h-0 flex-1 items-center justify-center overflow-hidden px-1.5 py-1 sm:px-4 sm:py-2">
        <GameHost
          gameId={game.id}
          mode={selectedMode}
          onReady={handleReady}
          onGameOver={handleGameOver}
          onLifecycleChange={handleLifecycleChange}
          onTurnChange={setTurnPlayer}
        />
      </div>

      {/* Pause Modal */}
      <PauseModal
        isOpen={isPaused}
        onResume={handleResume}
        onRestart={handleRestart}
        onChangeMode={canChangeMode ? handleChangeMode : undefined}
      />
    </div>
  );
}
