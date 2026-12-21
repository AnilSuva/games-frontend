"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import type { GameHostProps, IGameController } from "@/games/common/types";
import { GameModeSelector, type GameModeOption } from "@/components/game-ui/GameModeSelector";
import { GameResultPopup } from "@/components/game-ui/GameResultPopup";
import { GameLoadingScreen } from "@/components/game-ui/GameLoadingScreen";
import { consumeStartingPlayer, type PlatformPlayer } from "@/games/common/startingPlayer";
import { soundManager } from "@/platform/audio";
import { GAME_WIDTH, GAME_HEIGHT } from "../config/balance";
import type { BrickBlastWinner } from "../game/types";
import { createResultSoundGuard, getResultSound } from "@/games/common/resultSound";
import { observePhaserResize } from "@/games/common/phaserResize";
import { schedulePhaserPrefetch } from "@/games/common/phaserPreload";
import { useOnlineBrickBlast } from "@/platform/multiplayer/useOnlineBrickBlast";
import { OnlineMatchLobby } from "@/components/game-ui/OnlineMatchLobby";
import { AspectRatioStage } from "@/components/game-host/AspectRatioStage";
import { TactileSurface } from "@/components/game-ui/tactile/TactileSurface";
import { haptics } from "@/platform/haptics/haptics";
import { recordBotMatchResult } from "@/platform/storage/gameStatsStore";

const BRICK_BLAST_MODES: GameModeOption[] = [
  { id: "1v1", label: "Local 1v1" },
  {
    id: "bot",
    label: "You vs Bot",
    config: {
      title: "Select Difficulty",
      subtitle: "Bot reaction speed and paddle tracking",
      values: ["easy", "medium", "hard"],
      defaultValue: "medium",
      startLabel: "Start Match",
    },
  },
  {
    id: "online",
    label: "Online",
  },
];

const PLAYER_COLOR_FOOTER = (
  <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-2 text-xs text-[#6b665f]">
    <p className="w-full text-center font-semibold text-[#1c1917]">Two balls in play. Miss either one and you lose.</p>
    <span className="flex items-center gap-1.5 font-medium">
      <span className="w-2 h-2 rounded-full bg-[#2563eb]" />
      Blue (Top)
    </span>
    <span>vs</span>
    <span className="flex items-center gap-1.5 font-medium">
      <span className="w-2 h-2 rounded-full bg-[#e0530a]" />
      Orange (Bottom)
    </span>
  </div>
);

type BrickBlastGameMode = "1v1" | "vs-bot" | "online";

function winnerName(winner: BrickBlastWinner) {
  return winner === "draw" ? "draw" : winner === "orange" ? "Orange" : "Blue";
}

export default function BrickBlastGame({
  onGameOver,
  onScoreUpdate,
  onReady,
  onLifecycleChange,
  onTurnChange,
}: GameHostProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const phaserGameRef = useRef<Phaser.Game | null>(null);
  const sceneRef = useRef<import("../game/BrickBlastScene").BrickBlastScene | null>(null);
  const resultSoundGuardRef = useRef(createResultSoundGuard());
  const onlineResultSoundGuardRef = useRef(createResultSoundGuard());
  const botResultRecordedRef = useRef<boolean>(false);

  const [inModeSelection, setInModeSelection] = useState<boolean>(true);
  const [selectedMode, setSelectedMode] = useState<BrickBlastGameMode>("1v1");
  const [botDifficulty, setBotDifficulty] = useState<"easy" | "medium" | "hard">("medium");
  const [botPaddle] = useState<PlatformPlayer>("blue");
  const [isPopupDismissed, setIsPopupDismissed] = useState<boolean>(false);
  const [isSceneReady, setIsSceneReady] = useState<boolean>(false);
  const [isRemoteReadyEvent, setIsRemoteReadyEvent] = useState<boolean>(false);
  const [isRemoteStartEvent, setIsRemoteStartEvent] = useState<boolean>(false);
  const [isMatchStarted, setIsMatchStarted] = useState<boolean>(false);
  const [loadFailed, setLoadFailed] = useState<boolean>(false);
  const [bootAttempt, setBootAttempt] = useState<number>(0);
  const [gameOverResult, setGameOverResult] = useState<{
    winner: BrickBlastWinner;
    score: number;
  } | null>(null);

  // Online multiplayer integration
  const online = useOnlineBrickBlast();

  const onlineRef = useRef(online);
  useEffect(() => {
    onlineRef.current = online;
  });

  const callbacksRef = useRef({
    onGameOver,
    onScoreUpdate,
    onReady,
    onLifecycleChange,
  });
  useEffect(() => {
    callbacksRef.current = {
      onGameOver,
      onScoreUpdate,
      onReady,
      onLifecycleChange,
    };
  });

  useEffect(() => {
    onLifecycleChange?.("pre-game");
    onTurnChange?.(null);
  }, [onLifecycleChange, onTurnChange]);

  useEffect(() => {
    void soundManager.preloadResultSounds();
    return schedulePhaserPrefetch(() => import("../game/BrickBlastScene"));
  }, []);

  const handleSelectMode = useCallback(
    (modeId: string) => {
      if (modeId === "1v1") {
        resultSoundGuardRef.current.reset();
        botResultRecordedRef.current = false;
        setSelectedMode("1v1");
        setIsSceneReady(false);
        setIsRemoteReadyEvent(false);
        setIsRemoteStartEvent(false);
        setIsMatchStarted(false);
        setLoadFailed(false);
        setInModeSelection(false);
        setIsPopupDismissed(false);
        setGameOverResult(null);
        onScoreUpdate?.(0);
      } else if (modeId === "online") {
        resultSoundGuardRef.current.reset();
        onlineResultSoundGuardRef.current.reset();
        botResultRecordedRef.current = false;
        setSelectedMode("online");
        setIsSceneReady(false);
        setIsRemoteReadyEvent(false);
        setIsRemoteStartEvent(false);
        setIsMatchStarted(false);
        setLoadFailed(false);
        setInModeSelection(false);
        setIsPopupDismissed(false);
        setGameOverResult(null);
        online.connect();
      }
    },
    [onScoreUpdate, online]
  );

  const handleReturnToModes = useCallback(() => {
    resultSoundGuardRef.current.reset();
    onlineResultSoundGuardRef.current.reset();
    botResultRecordedRef.current = false;
    if (selectedMode === "online") {
      online.leaveRoom();
    }
    if (phaserGameRef.current) {
      phaserGameRef.current.destroy(true);
      phaserGameRef.current = null;
    }
    sceneRef.current = null;
    setSelectedMode("1v1");
    setIsSceneReady(false);
    setIsRemoteReadyEvent(false);
    setIsRemoteStartEvent(false);
    setIsMatchStarted(false);
    setLoadFailed(false);
    setInModeSelection(true);
    setIsPopupDismissed(false);
    setGameOverResult(null);
    onLifecycleChange?.("pre-game");
    onTurnChange?.(null);
  }, [onLifecycleChange, onTurnChange, online, selectedMode]);

  // Handle online rematch start
  const prevOnlineStatusRef = useRef<string | null>(null);
  useEffect(() => {
    if (selectedMode !== "online") return;
    const currentStatus = online.gameState?.status;
    const prevStatus = prevOnlineStatusRef.current;
    prevOnlineStatusRef.current = currentStatus ?? null;

    if ((prevStatus === "won" || prevStatus === "draw") && currentStatus === "in_progress") {
      onlineResultSoundGuardRef.current.reset();
      setIsPopupDismissed(false);
      setGameOverResult(null);
      setIsRemoteReadyEvent(false);
      setIsRemoteStartEvent(false);
      setIsMatchStarted(false);
      const nextStarter = online.gameState?.startingPlayer || "orange";
      sceneRef.current?.restartMatch(nextStarter, "online", undefined, {
        sendInput: online.sendInput,
        sendGameEvent: online.sendGameEvent,
        sendBallSync: online.sendBallSync,
        sendBrickDestroyed: online.sendBrickDestroyed,
        myRole: online.myRole ?? "orange",
        myPlayerId: online.myPlayerId ?? undefined,
        isHost: online.myRole === "orange",
      });
      online.sendReady();
      onScoreUpdate?.(0);
    }
  }, [selectedMode, online.gameState?.status, online, onScoreUpdate]);

  // Handle online match pause/resume on disconnect
  const wasOnlinePausedRef = useRef(false);
  useEffect(() => {
    if (selectedMode !== "online") return;
    if (online.isMatchPaused) {
      wasOnlinePausedRef.current = true;
      sceneRef.current?.pauseGame();
    } else if (wasOnlinePausedRef.current && online.connectionState === "in_game") {
      wasOnlinePausedRef.current = false;
      sceneRef.current?.resumeGame();
    }
  }, [selectedMode, online.isMatchPaused, online.connectionState]);

  // Handle online game over sound and callback
  useEffect(() => {
    if (selectedMode !== "online" || !online.isGameOver) return;
    const winner = online.gameState?.winner;

    if (online.isWinner) {
      if (onlineResultSoundGuardRef.current.claim("victory") === "victory") {
        soundManager.playVictory();
      }
    } else if (online.isLoser) {
      if (onlineResultSoundGuardRef.current.claim("lose") === "lose") {
        soundManager.playLose();
      }
    }

    if (winner) {
      onGameOver({
        winner: winnerName(winner),
        score:
          online.myRole === "orange"
            ? online.gameState?.scores.orange ?? 0
            : online.gameState?.scores.blue ?? 0,
        details: {
          winnerColor: winner,
          mode: "online",
          game: "brick-blast",
          resultReason: online.gameState?.resultReason,
        },
      });
    }
  }, [
    selectedMode,
    online.isGameOver,
    online.isWinner,
    online.isLoser,
    online.gameState?.winner,
    online.gameState?.scores,
    online.gameState?.resultReason,
    online.myRole,
    onGameOver,
  ]);

  // Stable refs to latest handlers inside Phaser lifecycle
  const handleRestartRef = useRef<() => void>(() => {});
  const handleReturnToModesRef = useRef<() => void>(() => {});

  const handleRestart = useCallback(() => {
    if (selectedMode === "online") {
      online.requestRematch();
      return;
    }
    const nextStarter = consumeStartingPlayer("brick-blast");
    resultSoundGuardRef.current.reset();
    botResultRecordedRef.current = false;
    setIsPopupDismissed(false);
    setGameOverResult(null);
    sceneRef.current?.restartMatch(nextStarter, selectedMode, botDifficulty, undefined, botPaddle);
    onLifecycleChange?.("playing");
    onScoreUpdate?.(0);
  }, [botDifficulty, botPaddle, onLifecycleChange, onScoreUpdate, online, selectedMode]);

  useEffect(() => {
    handleRestartRef.current = handleRestart;
    handleReturnToModesRef.current = handleReturnToModes;
  });

  const handleSelectConfiguredMode = useCallback(
    (modeId: string, value: string) => {
      if (modeId !== "bot") return;
      resultSoundGuardRef.current.reset();
      botResultRecordedRef.current = false;
      setSelectedMode("vs-bot");
      setBotDifficulty(value === "easy" || value === "hard" ? value : "medium");
      setIsSceneReady(false);
      setIsRemoteReadyEvent(false);
      setIsRemoteStartEvent(false);
      setIsMatchStarted(false);
      setLoadFailed(false);
      setInModeSelection(false);
      setIsPopupDismissed(false);
      setGameOverResult(null);
      onScoreUpdate?.(0);
    },
    [onScoreUpdate]
  );

  // Phaser Game instance lifecycle: mounted strictly when in an active game
  const isInOnlineMatch =
    selectedMode === "online" &&
    (online.connectionState === "in_game" || online.connectionState === "game_over") &&
    Boolean(online.gameState);

  const isOnlineLobby = !inModeSelection && selectedMode === "online" && !isInOnlineMatch;

  const opponentPlayerId =
    online.room?.players.find((p) => p.playerId !== online.myPlayerId)?.playerId ?? null;
  const isRemoteReady = Boolean(
    isRemoteReadyEvent ||
      (opponentPlayerId && online.gameState?.readyPlayers?.includes(opponentPlayerId)) ||
      online.gameState?.matchStarted
  );

  useEffect(() => {
    if (selectedMode !== "online" || !isSceneReady || isMatchStarted) return;

    if (online.gameState?.matchStarted || isRemoteStartEvent) {
      const raf = window.requestAnimationFrame(() => {
        setIsMatchStarted(true);
        sceneRef.current?.startOnlineMatch();
        callbacksRef.current.onLifecycleChange?.("playing");
      });
      return () => window.cancelAnimationFrame(raf);
    }

    if (online.isHost && isRemoteReady) {
      const raf = window.requestAnimationFrame(() => {
        onlineRef.current.sendGameEvent("match_start");
        setIsMatchStarted(true);
        sceneRef.current?.startOnlineMatch();
        callbacksRef.current.onLifecycleChange?.("playing");
      });
      return () => window.cancelAnimationFrame(raf);
    }
  }, [
    selectedMode,
    isSceneReady,
    isRemoteReady,
    isRemoteStartEvent,
    isMatchStarted,
    online.isHost,
    online.gameState?.matchStarted,
  ]);

  useEffect(() => {
    if (inModeSelection || isOnlineLobby) return;

    let isMounted = true;
    let gameInstance: Phaser.Game | null = null;

    async function initPhaser() {
      if (!containerRef.current || !isMounted) return;

      try {
        const [{ default: Phaser }, { BrickBlastScene }] = await Promise.all([
          import("phaser"),
          import("../game/BrickBlastScene"),
        ]);
        if (!isMounted || !containerRef.current) return;

      const startingPlayer =
        selectedMode === "online"
          ? onlineRef.current.gameState?.startingPlayer || "orange"
          : consumeStartingPlayer("brick-blast");

      const config: Phaser.Types.Core.GameConfig = {
        type: Phaser.AUTO,
        parent: containerRef.current,
        width: GAME_WIDTH,
        height: GAME_HEIGHT,
        backgroundColor: "#faf9f6",
        transparent: false,
        scale: {
          mode: Phaser.Scale.FIT,
          autoCenter: Phaser.Scale.CENTER_BOTH,
        },
        input: {
          activePointers: 3,
        },
      };

      gameInstance = new Phaser.Game(config);
      phaserGameRef.current = gameInstance;

      gameInstance.events.once("ready", () => {
        if (!isMounted || !gameInstance) return;

        const localPlayerRole: PlatformPlayer = onlineRef.current.myRole ?? "orange";
        const isHost: boolean = onlineRef.current.myRole === "orange";

        const scene = gameInstance.scene.add("BrickBlastScene", BrickBlastScene, true, {
          startingPlayer,
          mode: selectedMode,
          difficulty: botDifficulty,
          botPaddle,
          localPlayerRole,
          isHost,
          autoStartOnline: Boolean(onlineRef.current.gameState?.matchStarted),
          online:
            selectedMode === "online"
              ? {
                  sendInput: (input: string, data?: unknown) =>
                    onlineRef.current.sendInput(input, data as Parameters<typeof onlineRef.current.sendInput>[1]),
                  sendGameEvent: (event: string, data?: unknown) =>
                    onlineRef.current.sendGameEvent(event, data as Parameters<typeof onlineRef.current.sendGameEvent>[1]),
                  sendBallSync: (data: Parameters<typeof onlineRef.current.sendBallSync>[0]) =>
                    onlineRef.current.sendBallSync(data),
                  sendBrickDestroyed: (data: Parameters<typeof onlineRef.current.sendBrickDestroyed>[0]) =>
                    onlineRef.current.sendBrickDestroyed(data),
                  myRole: onlineRef.current.myRole ?? "orange",
                  myPlayerId: onlineRef.current.myPlayerId ?? undefined,
                  isHost,
                }
              : undefined,
          callbacks: {
            onScoreUpdate: (score: number) => {
              if (!isMounted) return;
              callbacksRef.current.onScoreUpdate?.(score);
            },
            onLevelChange: () => {
              // Level transitions are handled internally in Phaser
            },
            onGameOver: (result: { winner: BrickBlastWinner; score: number }) => {
              if (!isMounted) return;

              if (selectedMode !== "online") {
                const humanPlayer: PlatformPlayer =
                  selectedMode === "vs-bot" && botPaddle === "orange" ? "blue" : "orange";
                const resultSound = resultSoundGuardRef.current.claim(
                  getResultSound({
                    mode: selectedMode,
                    winner: result.winner,
                    humanPlayer,
                  })
                );
                if (resultSound === "victory") soundManager.playVictory();
                if (resultSound === "lose") soundManager.playLose();

                if (selectedMode === "vs-bot" && !botResultRecordedRef.current) {
                  botResultRecordedRef.current = true;
                  recordBotMatchResult(
                    "brick-blast",
                    result.winner === "draw" ? "draw" : result.winner === humanPlayer ? "win" : "loss"
                  );
                }

                setGameOverResult(result);
                callbacksRef.current.onGameOver({
                  winner: winnerName(result.winner),
                  score: result.score,
                  details: {
                    winnerColor: result.winner,
                    mode: selectedMode,
                    game: "brick-blast",
                  },
                });
              }
            },
            onLifecycleChange: (status: "playing" | "paused" | "finished") => {
              if (status === "playing" || status === "finished") {
                callbacksRef.current.onLifecycleChange?.(status);
              }
            },
            onSceneReady: () => {
              if (!isMounted) return;
              setIsSceneReady(true);
              if (selectedMode === "online") {
                onlineRef.current.sendReady();
                if (onlineRef.current.gameState?.matchStarted) {
                  setIsMatchStarted(true);
                  callbacksRef.current.onLifecycleChange?.("playing");
                }
              } else {
                setIsMatchStarted(true);
                callbacksRef.current.onLifecycleChange?.("playing");
              }
            },
          },
        }) as import("../game/BrickBlastScene").BrickBlastScene;

        sceneRef.current = scene;

        if (selectedMode === "online") {
          onlineRef.current.setRemoteHandlers({
            onRemoteInput: (data) => scene.handleRemoteInput(data),
            onRemoteEvent: (data) => {
              if (data.event === "player_ready") {
                setIsRemoteReadyEvent(true);
                return;
              }
              if (data.event === "match_start") {
                setIsRemoteStartEvent(true);
                return;
              }
              scene.handleRemoteEvent(data);
            },
            onBallSync: (data) => scene.handleBallSync(data),
            onBrickDestroyed: (data) => scene.handleBrickDestroyed(data),
          });
        }

        const controller: IGameController = {
          restart: () => handleRestartRef.current(),
          returnToModes: () => handleReturnToModesRef.current(),
          pause: () => scene.pauseGame(),
          resume: () => scene.resumeGame(),
          destroy: () => {
            gameInstance?.destroy(true);
            phaserGameRef.current = null;
          },
        };

        callbacksRef.current.onReady(controller);
      });
      } catch (err) {
        if (!isMounted) return;
        console.error("Could not start Brick Blast", err);
        setLoadFailed(true);
      }
    }

    initPhaser();
    const stopObservingResize = observePhaserResize(
      containerRef.current,
      () => phaserGameRef.current
    );

    return () => {
      isMounted = false;
      stopObservingResize();
      if (phaserGameRef.current) {
        phaserGameRef.current.destroy(true);
        phaserGameRef.current = null;
      }
      sceneRef.current = null;
    };
  }, [
    inModeSelection,
    isOnlineLobby,
    selectedMode,
    botDifficulty,
    botPaddle,
    bootAttempt,
  ]);

  // Mode Selection Overlay
  if (inModeSelection) {
    return (
      <div className="relative flex flex-col items-center justify-center w-full min-h-[500px] p-3 sm:p-4 select-none">
        <GameModeSelector
          gameTitle="Brick Blast"
          modes={BRICK_BLAST_MODES}
          onSelectMode={handleSelectMode}
          onSelectConfiguredMode={handleSelectConfiguredMode}
          onScreenChange={(screen) =>
            onLifecycleChange?.(screen === "config" ? "configuration" : "pre-game")
          }
          footer={PLAYER_COLOR_FOOTER}
        />
      </div>
    );
  }

  // Online Match Lobby
  if (!inModeSelection && isOnlineLobby) {
    return (
      <OnlineMatchLobby
        gameTitle="Brick Blast"
        connectionState={online.connectionState}
        room={online.room}
        errorMessage={online.errorMessage}
        onCreateRoom={online.createRoom}
        onJoinRoom={online.joinRoom}
        onLeaveRoom={online.leaveRoom}
        onReturnToModes={handleReturnToModes}
      />
    );
  }

  const isOnline = selectedMode === "online";
  const isMatchOver = isOnline ? online.isGameOver : Boolean(gameOverResult);

  const winner = isOnline ? online.winner : gameOverResult?.winner;
  const forfeit = online.gameState?.resultReason === "disconnect_forfeit";
  let resultMessage = "Match Over";
  if (winner === "draw") {
    resultMessage = "Draw • Both missed";
  } else if (!isOnline && winner) {
    resultMessage = `${winnerName(winner)} won`;
  } else if (isOnline && online.isWinner) {
    resultMessage = forfeit ? "Opponent forfeited • You won!" : "You won!";
  } else if (isOnline && online.isLoser) {
    resultMessage = forfeit ? "Forfeited" : "Opponent won";
  }

  const resultAccent = winner === "orange" ? "#e0530a" : winner === "blue" ? "#2563eb" : null;

  const rematchText = isOnline
    ? online.hasRequestedRematch && !online.opponentRequestedRematch
      ? "Waiting for opponent..."
      : online.opponentRequestedRematch
      ? "Accept Rematch"
      : "Play Again"
    : "Play Again";

  return (
    <div className="flex flex-col items-center justify-between w-full h-full min-h-0 gap-1 sm:gap-1.5 select-none px-0.5 sm:px-2">
      {/* Compact Single-Line Top Pill HUD */}
      <div className="w-full max-w-[460px] h-9 shrink-0 flex items-center justify-between px-2.5 bg-white/90 backdrop-blur-md border border-[#e6e3dc] rounded-xl text-xs shadow-2xs gap-2">
        <div className="flex items-center gap-1.5 font-semibold text-[#1c1917] min-w-0">
          <span className="w-2.5 h-2.5 rounded-full bg-[#2563eb] shrink-0" />
          <span className="truncate">{selectedMode === "vs-bot" ? "Bot" : isOnline && online.myRole === "blue" ? "You" : "Blue"}</span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {isOnline && online.isMatchPaused && online.disconnectGraceSecondsRemaining !== null ? (
            <span className="text-amber-600 font-semibold animate-pulse text-[11px]">
              DC • {online.disconnectGraceSecondsRemaining}s
            </span>
          ) : (
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#78746d] bg-[#f7f6f2] px-2 py-0.5 rounded-full border border-[#e6e3dc]">
              Brick Blast
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div className="flex items-center gap-1.5 font-semibold text-[#1c1917]">
            <span className="truncate">{isOnline && online.myRole === "orange" ? "You" : selectedMode === "vs-bot" ? "You" : "Orange"}</span>
            <span className="w-2.5 h-2.5 rounded-full bg-[#e0530a] shrink-0" />
          </div>
          <TactileSurface
            as="button"
            type="button"
            onClick={() => {
              haptics.tap();
              soundManager.play("buttonClick");
              handleReturnToModes();
            }}
            className="px-2 py-0.5 rounded-lg bg-[#f7f6f2] hover:bg-[#eeece6] border border-[#e6e3dc] text-[11px] font-semibold text-[#1c1917] cursor-pointer"
            aria-label="Change Mode"
          >
            Modes
          </TactileSurface>
        </div>
      </div>

      {/* Pixel-Exact 2-Player Arena Stage (Zero Pillarboxes) */}
      <AspectRatioStage
        aspectRatio={GAME_WIDTH / GAME_HEIGHT}
        frameClassName="ttt-board-frame rounded-2xl overflow-hidden bg-[#faf9f6]"
        borderOverlayClassName="border border-[#e6e3dc]"
        onStageResize={() => {
          phaserGameRef.current?.scale.refresh();
        }}
      >
        <div
          ref={containerRef}
          className="w-full h-full touch-none"
          tabIndex={0}
          aria-label="Brick Blast 2-Player Game Arena"
        />

        {(!isSceneReady || (selectedMode === "online" && !isMatchStarted)) && (
          <GameLoadingScreen
            title="Brick Blast"
            subtitle={
              !isSceneReady
                ? "Building brick wall & dual paddles…"
                : "Waiting for opponent device to finish loading…"
            }
            syncStatus={
              selectedMode === "online" && isSceneReady
                ? { localReady: isSceneReady, remoteReady: isRemoteReady }
                : null
            }
            overlay
            onRetry={
              loadFailed
                ? () => {
                    setLoadFailed(false);
                    setBootAttempt((n) => n + 1);
                  }
                : undefined
            }
          />
        )}

        {isMatchOver && isPopupDismissed && (
          <div className="absolute bottom-3 inset-x-0 z-20 flex justify-center pointer-events-none">
            <TactileSurface
              as="button"
              type="button"
              onClick={() => {
                haptics.tap();
                soundManager.play("buttonClick");
                if (isOnline) {
                  online.requestRematch();
                } else {
                  handleRestart();
                }
              }}
              disabled={isOnline && online.hasRequestedRematch && !online.opponentRequestedRematch}
              className="pointer-events-auto tactile-btn px-4 py-1.5 rounded-full bg-white/95 border border-[#e6e3dc] shadow-md text-xs font-semibold text-[#1c1917] cursor-pointer disabled:opacity-50"
            >
              {rematchText}
            </TactileSurface>
          </div>
        )}

        {isMatchOver && !isPopupDismissed && (
          <GameResultPopup
            resultText={resultMessage}
            accentColor={resultAccent}
            playAgainText={rematchText}
            onClose={() => setIsPopupDismissed(true)}
            onPlayAgain={() => {
              if (isOnline) {
                soundManager.play("buttonClick");
                online.requestRematch();
              } else {
                handleRestart();
              }
            }}
            onHome={() => {
              if (isOnline) {
                online.leaveRoom();
              }
            }}
          />
        )}
      </AspectRatioStage>
    </div>
  );
}
