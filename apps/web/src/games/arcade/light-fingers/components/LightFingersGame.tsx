"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import type { GameHostProps, IGameController } from "@/games/common/types";
import { GameModeSelector, type GameModeOption } from "@/components/game-ui/GameModeSelector";
import { GameResultPopup } from "@/components/game-ui/GameResultPopup";
import { TactileSurface } from "@/components/game-ui/tactile/TactileSurface";
import { AspectRatioStage } from "@/components/game-host/AspectRatioStage";
import { soundManager } from "@/platform/audio";
import { haptics } from "@/platform/haptics/haptics";
import { VIRTUAL_HEIGHT, VIRTUAL_WIDTH, type BotDifficulty } from "../config/constants";
import { lightFingersAudio } from "../audio/lightFingersAudio";
import { createInitialState, gameReducer } from "../logic/gameLogic";
import { BotBrain } from "../bot/botBrain";
import { LightFingersCanvas } from "./LightFingersCanvas";
import { recordBotMatchResult } from "@/platform/storage/gameStatsStore";
import type {
  GameEvent,
  LightFingersAction,
  LightFingersState,
  LightFingersMode,
  PlayerId,
} from "../logic/types";

const LIGHT_FINGERS_MODES: GameModeOption[] = [
  {
    id: "1v1",
    label: "Local 1v1",
  },
  {
    id: "bot",
    label: "You vs Bot",
    config: {
      title: "Select Difficulty",
      subtitle: "Bot reaction speed and max simultaneous fingers",
      values: ["easy", "medium", "hard"],
      defaultValue: "medium",
      startLabel: "Start Game",
    },
  },
];

const PLAYER_COLOR_FOOTER = (
  <div className="flex items-center justify-center gap-3 text-xs text-[#6b665f]">
    <span className="flex items-center gap-1.5 font-medium">
      <span className="w-2 h-2 rounded-full bg-[#2563eb]" />
      Blue Vault (Top)
    </span>
    <span>vs</span>
    <span className="flex items-center gap-1.5 font-medium">
      <span className="w-2 h-2 rounded-full bg-[#e0530a]" />
      Orange Vault (Bottom)
    </span>
  </div>
);

export default function LightFingersGame({
  onGameOver,
  onScoreUpdate,
  onReady,
  onLifecycleChange,
  onTurnChange,
}: GameHostProps) {
  const [inModeSelection, setInModeSelection] = useState<boolean>(true);
  const [selectedMode, setSelectedMode] = useState<LightFingersMode>("1v1");
  const [difficulty, setDifficulty] = useState<BotDifficulty>("medium");
  const [isPopupDismissed, setIsPopupDismissed] = useState<boolean>(false);

  // Authoritative simulation ref synchronized atomically across pointer input + RAF tick
  const [uiSnapshot, setUiSnapshot] = useState<LightFingersState>(() =>
    createInitialState("1v1", "medium")
  );
  const gameStateRef = useRef<LightFingersState>(uiSnapshot);
  const pendingCanvasEventsRef = useRef<GameEvent[]>([]);
  const botBrainRef = useRef<BotBrain>(new BotBrain("medium"));
  const isPausedRef = useRef<boolean>(false);
  const botResultRecordedRef = useRef<boolean>(false);

  const callbacksRef = useRef({
    onGameOver,
    onScoreUpdate,
    onReady,
    onLifecycleChange,
    onTurnChange,
  });

  useEffect(() => {
    callbacksRef.current = {
      onGameOver,
      onScoreUpdate,
      onReady,
      onLifecycleChange,
      onTurnChange,
    };
  });

  // Pre-game lifecycle & ambient glow reset
  useEffect(() => {
    onLifecycleChange?.("pre-game");
    onTurnChange?.(null);
    return () => {
      onTurnChange?.(null);
    };
  }, [onLifecycleChange, onTurnChange]);

  const emitEventsAndAudio = useCallback((events: readonly GameEvent[]) => {
    if (!events || events.length === 0) return;

    for (const ev of events) {
      if (ev.kind === "coin_collected") {
        lightFingersAudio.playCoinSound();
      } else if (ev.kind === "banknote_collected") {
        lightFingersAudio.playBanknoteSound();
      } else if (ev.kind === "banknote_ripped") {
        lightFingersAudio.playRipSound();
      } else if (ev.kind === "item_grabbed") {
        lightFingersAudio.playGrabSound();
      }
      pendingCanvasEventsRef.current.push(ev);
    }
  }, []);

  const dispatchAction = useCallback(
    (action: LightFingersAction) => {
      const prevState = gameStateRef.current;
      const nextState = gameReducer(prevState, action);
      if (nextState === prevState) return prevState;

      gameStateRef.current = nextState;

      if (nextState.recentEvents.length > 0) {
        emitEventsAndAudio(nextState.recentEvents);
      }

      const hudChanged =
        nextState.status !== prevState.status ||
        nextState.winner !== prevState.winner ||
        nextState.score.orange !== prevState.score.orange ||
        nextState.score.blue !== prevState.score.blue ||
        nextState.mode !== prevState.mode ||
        nextState.difficulty !== prevState.difficulty ||
        action.type === "START_GAME" ||
        action.type === "RESTART_GAME";

      if (hudChanged) {
        setUiSnapshot(nextState);
      }

      if (nextState.status === "finished" && prevState.status === "playing") {
        callbacksRef.current.onLifecycleChange?.("finished");
        callbacksRef.current.onScoreUpdate?.(
          Math.max(nextState.score.orange, nextState.score.blue)
        );

        if (nextState.mode === "bot") {
          if (!botResultRecordedRef.current) {
            botResultRecordedRef.current = true;
            const outcome =
              nextState.winner === "orange"
                ? "win"
                : nextState.winner === "blue"
                ? "loss"
                : "draw";
            recordBotMatchResult("light-fingers", outcome);
          }
          if (nextState.winner === "orange") {
            haptics.win();
            lightFingersAudio.playVictory();
          } else {
            haptics.error();
            lightFingersAudio.playDefeat();
          }
        } else {
          haptics.win();
          lightFingersAudio.playVictory();
        }

        callbacksRef.current.onGameOver({
          winner: nextState.winner || "draw",
          score: Math.max(nextState.score.orange, nextState.score.blue),
          details: {
            orangeScore: nextState.score.orange,
            blueScore: nextState.score.blue,
            mode: nextState.mode,
            difficulty: nextState.difficulty,
          },
        });
      }

      return nextState;
    },
    [emitEventsAndAudio]
  );

  // Restart match handler
  const handleRestart = useCallback(() => {
    soundManager.play("buttonClick");
    botResultRecordedRef.current = false;
    isPausedRef.current = false;
    pendingCanvasEventsRef.current = [];
    const freshState = createInitialState(selectedMode, difficulty);
    botBrainRef.current.reset(difficulty);
    gameStateRef.current = freshState;
    setUiSnapshot(freshState);
    setIsPopupDismissed(false);
    callbacksRef.current.onLifecycleChange?.("playing");
  }, [selectedMode, difficulty]);

  const handleReturnToModes = useCallback(() => {
    botResultRecordedRef.current = false;
    isPausedRef.current = true;
    pendingCanvasEventsRef.current = [];
    setInModeSelection(true);
    setIsPopupDismissed(false);
    callbacksRef.current.onLifecycleChange?.("pre-game");
  }, []);

  // Expose controller to platform
  useEffect(() => {
    const controller: IGameController = {
      restart: handleRestart,
      returnToModes: handleReturnToModes,
      pause: () => {
        isPausedRef.current = true;
      },
      resume: () => {
        isPausedRef.current = false;
      },
      destroy: () => {
        isPausedRef.current = true;
        pendingCanvasEventsRef.current = [];
        botBrainRef.current.reset(difficulty);
      },
    };
    onReady(controller);
  }, [onReady, handleRestart, handleReturnToModes, difficulty]);

  // Start selected match
  const handleStartGame = useCallback(
    (modeId: string, diffSetting?: string) => {
      soundManager.play("buttonClick");
      const mode = modeId as LightFingersMode;
      const diff = (diffSetting as BotDifficulty) || "medium";

      botResultRecordedRef.current = false;
      isPausedRef.current = false;
      pendingCanvasEventsRef.current = [];
      setSelectedMode(mode);
      setDifficulty(diff);
      setInModeSelection(false);
      setIsPopupDismissed(false);

      botBrainRef.current.reset(diff);
      const freshState = createInitialState(mode, diff);
      gameStateRef.current = freshState;
      setUiSnapshot(freshState);
      callbacksRef.current.onLifecycleChange?.("playing");
    },
    []
  );

  // Core Simulation Loop (60 FPS) reading and updating synchronous engine ref cleanly
  useEffect(() => {
    if (inModeSelection) return;

    let animId = 0;
    let lastTime = performance.now();

    const loop = (currentTime: number) => {
      const rawDt = (currentTime - lastTime) / 1000;
      const dt = Math.min(Math.max(rawDt, 0), 0.05);
      lastTime = currentTime;

      const currentState = gameStateRef.current;
      if (!isPausedRef.current && currentState.status === "playing") {
        const afterTick = dispatchAction({ type: "TICK", dt });

        if (afterTick.mode === "bot" && afterTick.status === "playing") {
          const botActions = botBrainRef.current.update(afterTick, dt);
          for (const action of botActions) {
            if (gameStateRef.current.status !== "playing") break;
            dispatchAction(action);
          }
        }
      }

      animId = requestAnimationFrame(loop);
    };

    animId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(animId);
  }, [inModeSelection, dispatchAction]);

  // Synchronous Pointer Input Dispatches (never clobbered by React async batching)
  const handlePointerDown = useCallback(
    (playerId: PlayerId, touchId: number, x: number, y: number) => {
      if (isPausedRef.current) return;
      dispatchAction({
        type: "POINTER_DOWN",
        playerId,
        touchId,
        x,
        y,
      });
    },
    [dispatchAction]
  );

  const handlePointerMove = useCallback(
    (playerId: PlayerId, touchId: number, x: number, y: number) => {
      if (isPausedRef.current) return;
      dispatchAction({
        type: "POINTER_MOVE",
        playerId,
        touchId,
        x,
        y,
      });
    },
    [dispatchAction]
  );

  const handlePointerUp = useCallback(
    (playerId: PlayerId, touchId: number) => {
      dispatchAction({
        type: "POINTER_UP",
        playerId,
        touchId,
      });
    },
    [dispatchAction]
  );

  if (inModeSelection) {
    return (
      <div className="relative w-full h-full min-h-[500px] flex items-center justify-center p-4">
        <GameModeSelector
          gameTitle="Light Fingers"
          modes={LIGHT_FINGERS_MODES}
          onSelectMode={(modeId) => handleStartGame(modeId as LightFingersMode)}
          onSelectConfiguredMode={(modeId, configValue) =>
            handleStartGame(modeId as LightFingersMode, configValue as BotDifficulty)
          }
          footer={PLAYER_COLOR_FOOTER}
        />
      </div>
    );
  }

  let winnerTitle = "Round Over";
  if (uiSnapshot.status === "finished") {
    if (uiSnapshot.mode === "bot") {
      winnerTitle = uiSnapshot.winner === "orange" ? "You Won!" : "Bot Won!";
    } else {
      winnerTitle =
        uiSnapshot.winner === "orange"
          ? "Orange Won!"
          : uiSnapshot.winner === "blue"
          ? "Blue Won!"
          : "It's a Draw!";
    }
  }

  return (
    <div className="lf-game-root relative w-full h-full min-h-0 flex flex-col items-center justify-between gap-1 sm:gap-1.5 p-0.5 sm:p-2 bg-[#f4f3ef] overflow-hidden select-none touch-none">
      {/* Compact Single-Row Table Strip */}
      <div className="w-full max-w-[460px] h-8 shrink-0 flex items-center justify-between px-2.5 rounded-xl bg-white/90 border border-[#e6e3dc] shadow-2xs text-xs">
        <span className="text-[11px] font-semibold text-[#57534e] truncate">
          {selectedMode === "1v1"
            ? "Split Touch 1v1 • First to 15"
            : `Bot (${difficulty}) • First to 15`}
        </span>
        <TactileSurface
          as="button"
          type="button"
          onClick={() => {
            haptics.tap();
            soundManager.play("buttonClick");
            handleReturnToModes();
          }}
          className="px-2 py-0.5 rounded-lg bg-[#f7f6f2] hover:bg-[#eeece6] border border-[#e6e3dc] text-[11px] font-semibold text-[#1c1917] cursor-pointer shrink-0"
          aria-label="Change Mode"
        >
          Modes
        </TactileSurface>
      </div>

      {/* Pixel-Exact Responsive Tabletop Stage */}
      <AspectRatioStage
        aspectRatio={VIRTUAL_WIDTH / VIRTUAL_HEIGHT}
        frameClassName="rounded-2xl overflow-hidden bg-[#0c120c] shadow-xl"
        borderOverlayClassName="border border-[#1c1917]/80"
      >
        <LightFingersCanvas
          state={uiSnapshot}
          stateRef={gameStateRef}
          pendingEventsRef={pendingCanvasEventsRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
        />
      </AspectRatioStage>

      {/* Result Popup */}
      {uiSnapshot.status === "finished" && !isPopupDismissed && (
        <GameResultPopup
          resultText={winnerTitle}
          accentColor={
            uiSnapshot.winner === "orange"
              ? "#e0530a"
              : uiSnapshot.winner === "blue"
              ? "#2563eb"
              : null
          }
          onPlayAgain={handleRestart}
          onClose={() => setIsPopupDismissed(true)}
          onHome={handleReturnToModes}
        />
      )}
    </div>
  );
}
