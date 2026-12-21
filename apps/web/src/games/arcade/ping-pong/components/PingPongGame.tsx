"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import type { GameHostProps, IGameController } from "@/games/common/types";
import { GameModeSelector, type GameModeOption } from "@/components/game-ui/GameModeSelector";
import { GameResultPopup } from "@/components/game-ui/GameResultPopup";
import { GameLoadingScreen } from "@/components/game-ui/GameLoadingScreen";
import { type PlatformPlayer } from "@/games/common/startingPlayer";
import { soundManager } from "@/platform/audio";
import { GAME_WIDTH, GAME_HEIGHT, WINNING_SCORE } from "../config/constants";
import { createResultSoundGuard, getResultSound } from "@/games/common/resultSound";
import { observePhaserResize } from "@/games/common/phaserResize";
import { schedulePhaserPrefetch } from "@/games/common/phaserPreload";
import { useOnlinePingPong } from "@/platform/multiplayer/useOnlinePingPong";
import { OnlineMatchLobby } from "@/components/game-ui/OnlineMatchLobby";
import { AspectRatioStage } from "@/components/game-host/AspectRatioStage";
import { TactileSurface } from "@/components/game-ui/tactile/TactileSurface";
import type { BallSyncPayload, PingPongScore } from "../game/types";
import { recordBotMatchResult } from "@/platform/storage/gameStatsStore";

const PING_PONG_MODES: GameModeOption[] = [
  { id: "1v1", label: "Local 1v1" },
  {
    id: "bot",
    label: "You vs Bot",
    config: {
      title: "Select Difficulty",
      subtitle: "Bot reaction speed and spin anticipation",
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
  <div className="flex items-center gap-3 text-xs text-[#6b665f]">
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

type PingPongGameMode = "1v1" | "vs-bot" | "online";

export default function PingPongGame({
  onGameOver,
  onScoreUpdate,
  onReady,
  onLifecycleChange,
  onTurnChange,
}: GameHostProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const phaserGameRef = useRef<Phaser.Game | null>(null);
  const sceneRef = useRef<import("../game/PingPongScene").PingPongScene | null>(null);
  const resultSoundGuardRef = useRef(createResultSoundGuard());
  const onlineResultSoundGuardRef = useRef(createResultSoundGuard());
  const botResultRecordedRef = useRef<boolean>(false);

  // Strict pre-game hidden state: Phaser is NEVER initialized until a mode is chosen
  const [inModeSelection, setInModeSelection] = useState<boolean>(true);
  const [selectedMode, setSelectedMode] = useState<PingPongGameMode>("1v1");
  const [botDifficulty, setBotDifficulty] = useState<"easy" | "medium" | "hard">("medium");
  const [isPopupDismissed, setIsPopupDismissed] = useState<boolean>(false);
  const [scores, setScores] = useState<{ host: number; guest: number }>({ host: 0, guest: 0 });
  const [rallyCount, setRallyCount] = useState<number>(0);
  const [isSceneReady, setIsSceneReady] = useState<boolean>(false);
  const [isRemoteReadyEvent, setIsRemoteReadyEvent] = useState<boolean>(false);
  const [isRemoteStartEvent, setIsRemoteStartEvent] = useState<boolean>(false);
  const [isMatchStarted, setIsMatchStarted] = useState<boolean>(false);
  const [loadFailed, setLoadFailed] = useState<boolean>(false);
  const [bootAttempt, setBootAttempt] = useState<number>(0);
  const [gameOverResult, setGameOverResult] = useState<{
    winner: PlatformPlayer;
    score: number;
  } | null>(null);

  // Online multiplayer integration
  const online = useOnlinePingPong();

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
    return schedulePhaserPrefetch(() => import("../game/PingPongScene"));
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
        setScores({ host: 0, guest: 0 });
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
        setScores({ host: 0, guest: 0 });
        online.connect();
      }
    },
    [onScoreUpdate, online]
  );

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
      setScores({ host: 0, guest: 0 });
      onScoreUpdate?.(0);
    },
    [onScoreUpdate]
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
    setScores({ host: 0, guest: 0 });
    setRallyCount(0);
    onLifecycleChange?.("pre-game");
    onTurnChange?.(null);
  }, [onLifecycleChange, onTurnChange, online, selectedMode]);

  // Restart & Modes refs
  const handleRestartRef = useRef<() => void>(() => {});
  const handleReturnToModesRef = useRef<() => void>(() => {});

  const handleRestart = useCallback(() => {
    if (selectedMode === "online") {
      online.requestRematch();
      return;
    }
    resultSoundGuardRef.current.reset();
    botResultRecordedRef.current = false;
    setIsPopupDismissed(false);
    setGameOverResult(null);
    setScores({ host: 0, guest: 0 });
    setRallyCount(0);
    sceneRef.current?.restartMatch(selectedMode, botDifficulty);
    onLifecycleChange?.("playing");
    onScoreUpdate?.(0);
  }, [botDifficulty, onLifecycleChange, onScoreUpdate, online, selectedMode]);

  useEffect(() => {
    handleRestartRef.current = handleRestart;
    handleReturnToModesRef.current = handleReturnToModes;
  });

  // Online rematch start
  const prevOnlineStatusRef = useRef<string | null>(null);
  useEffect(() => {
    if (selectedMode !== "online") return;
    const currentStatus = online.gameState?.status;
    const prevStatus = prevOnlineStatusRef.current;
    prevOnlineStatusRef.current = currentStatus ?? null;

    if (prevStatus === "won" && currentStatus === "in_progress") {
      setIsPopupDismissed(false);
      setGameOverResult(null);
      setScores({ host: 0, guest: 0 });
      setIsRemoteReadyEvent(false);
      setIsRemoteStartEvent(false);
      setIsMatchStarted(false);
      onlineResultSoundGuardRef.current.reset();
      sceneRef.current?.restartMatch(
        "online",
        undefined,
        {
          sendInput: online.sendInput,
          sendGameEvent: online.sendGameEvent,
          sendBallSync: online.sendBallSync,
          myRole: online.myRole ?? "orange",
          myPlayerId: online.myPlayerId ?? undefined,
          isHost: online.isHost,
        },
        online.gameState?.startingPlayer
      );
      online.sendReady();
      callbacksRef.current.onScoreUpdate?.(0);
    }
  }, [selectedMode, online.gameState?.status, online]);

  // Online result sounds & game over handling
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
        winner: winner === "orange" ? "Orange" : "Blue",
        score:
          online.myRole === "orange"
            ? online.gameState?.scores.orange ?? 0
            : online.gameState?.scores.blue ?? 0,
        details: {
          winnerColor: winner,
          mode: "online",
          game: "ping-pong",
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

  // Determine whether Phaser instance should be mounted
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
    // STRICT LIFECYCLE: Do not initialize Phaser if still picking mode or waiting in lobby
    if (inModeSelection || isOnlineLobby) return;

    let isMounted = true;
    let gameInstance: Phaser.Game | null = null;

    async function initPhaser() {
      if (!containerRef.current || !isMounted) return;

      try {
        const [{ default: Phaser }, { PingPongScene }] = await Promise.all([
          import("phaser"),
          import("../game/PingPongScene"),
        ]);
        if (!isMounted || !containerRef.current) return;

      const config: Phaser.Types.Core.GameConfig = {
        type: Phaser.AUTO,
        parent: containerRef.current,
        width: GAME_WIDTH,
        height: GAME_HEIGHT,
        backgroundColor: "#f4d07b",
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
        const isHost: boolean = onlineRef.current.isHost;

        const onScoreChange = (hostScore: number, guestScore: number) => {
          if (!isMounted) return;
          setScores({ host: hostScore, guest: guestScore });
          callbacksRef.current.onScoreUpdate?.(hostScore);
        };

        const onGameOverHandler = (result: { winner: PlatformPlayer; score: number }) => {
          if (!isMounted) return;

          if (selectedMode !== "online") {
            const humanPlayer: PlatformPlayer = "orange";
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
                "ping-pong",
                result.winner === humanPlayer ? "win" : "loss"
              );
            }

            setGameOverResult(result);
            callbacksRef.current.onGameOver({
              winner: result.winner === "orange" ? "Orange" : "Blue",
              score: result.score,
              details: {
                winnerColor: result.winner,
                mode: selectedMode,
                game: "ping-pong",
              },
            });
          }
        };

        // Bridge Phaser score & game over events to React DOM via Game Registry
        gameInstance.registry.set("onScoreChange", onScoreChange);
        gameInstance.registry.set("onGameOver", onGameOverHandler);

        const scene = gameInstance.scene.add("PingPongScene", PingPongScene, true, {
          mode: selectedMode,
          difficulty: botDifficulty,
          localPlayerRole,
          isHost,
          startingPlayer: onlineRef.current.gameState?.startingPlayer ?? "orange",
          autoStartOnline: Boolean(onlineRef.current.gameState?.matchStarted),
          onScoreChange,
          onGameOver: onGameOverHandler,
          online:
            selectedMode === "online"
              ? {
                  sendInput: (input: string, data?: unknown) => onlineRef.current.sendInput(input, data),
                  sendGameEvent: (event: string, data?: unknown) => onlineRef.current.sendGameEvent(event, data),
                  sendBallSync: (data: BallSyncPayload) => onlineRef.current.sendBallSync(data),
                  myRole: onlineRef.current.myRole ?? "orange",
                  myPlayerId: onlineRef.current.myPlayerId ?? undefined,
                  isHost,
                }
              : undefined,
          callbacks: {
            onScoreChange,
            onGameOver: onGameOverHandler,
            onScoreUpdate: (score: number) => {
              if (!isMounted) return;
              callbacksRef.current.onScoreUpdate?.(score);
            },
            onScoresChange: (nextScores: PingPongScore) => {
              if (!isMounted) return;
              setScores({
                host: nextScores.host ?? nextScores.orange,
                guest: nextScores.guest ?? nextScores.blue,
              });
            },
            onRallyChange: (nextRally: number) => {
              if (!isMounted) return;
              setRallyCount(nextRally);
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
        }) as import("../game/PingPongScene").PingPongScene;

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
        console.error("Could not start Ping Pong", err);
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
  }, [inModeSelection, isOnlineLobby, selectedMode, botDifficulty, bootAttempt]);

  // Clean unmount
  useEffect(() => {
    return () => {
      onlineRef.current.disconnect();
    };
  }, []);

  // 1. Mode Selection Screen (Phaser Canvas strictly NOT mounted)
  if (inModeSelection) {
    return (
      <div className="relative flex flex-col items-center justify-center w-full min-h-[500px] p-3 sm:p-4 select-none">
        <GameModeSelector
          gameTitle="Ping Pong"
          modes={PING_PONG_MODES}
          footer={PLAYER_COLOR_FOOTER}
          onSelectMode={handleSelectMode}
          onSelectConfiguredMode={handleSelectConfiguredMode}
          onScreenChange={(screen) =>
            onLifecycleChange?.(screen === "config" ? "configuration" : "pre-game")
          }
        />
      </div>
    );
  }

  // 2. Online Lobby Screen (Waiting for opponent)
  if (!inModeSelection && isOnlineLobby) {
    return (
      <div className="relative w-full h-full flex flex-col items-center justify-center p-4">
        <OnlineMatchLobby
          gameTitle="Ping Pong"
          subtitle="Top-down 2-player table tennis"
          connectionState={online.connectionState}
          room={online.room}
          errorMessage={online.errorMessage}
          onCreateRoom={() => online.createRoom()}
          onJoinRoom={(code) => online.joinRoom(code)}
          onLeaveRoom={() => online.leaveRoom()}
          onReturnToModes={handleReturnToModes}
        />
      </div>
    );
  }

  // 3. Active Game Screen
  const showResultPopup =
    selectedMode === "online" ? online.isGameOver : gameOverResult !== null;

  const currentWinner =
    selectedMode === "online" ? online.winner : gameOverResult?.winner ?? null;

  return (
    <div className="relative w-full h-full min-h-0 flex flex-col items-center justify-between gap-1 sm:gap-1.5 select-none p-0.5 sm:p-2">
      {/* ─── Compact Single-Row Score Strip ──────────────────────────── */}
      <header className="w-full max-w-[460px] h-9 shrink-0 flex items-center justify-between bg-white/90 backdrop-blur-md border border-[#e6e3dc] px-2.5 rounded-xl shadow-2xs gap-2">
        {/* Blue + Score */}
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="w-2.5 h-2.5 rounded-full bg-[#2563eb] shrink-0" />
          <span className="text-xs font-semibold text-[#1c1917] truncate">
            {selectedMode === "vs-bot" ? "Bot" : "Blue"}
          </span>
          <span className="text-xs font-black text-[#2563eb] tabular-nums">
            {scores.guest}
          </span>
        </div>

        {/* Center Target / Rally Badge */}
        <div className="flex items-center gap-1.5 shrink-0">
          {rallyCount >= 4 ? (
            <span
              key={rallyCount}
              className="chain-combo-pop text-[10px] font-black text-amber-800 bg-amber-100 px-2 py-0.5 rounded-full border border-amber-300 tracking-wide"
            >
              {rallyCount}× RALLY{rallyCount >= 8 ? "!" : ""}
            </span>
          ) : online.isMatchPaused ? (
            <span className="text-[10px] font-semibold text-amber-700 animate-pulse">
              DC • {online.disconnectGraceSecondsRemaining}s
            </span>
          ) : (
            <span className="text-[10px] font-bold text-[#78746d] uppercase tracking-wider bg-[#f7f6f2] px-2 py-0.5 rounded-full border border-[#e6e3dc]">
              First to {WINNING_SCORE}
            </span>
          )}
        </div>

        {/* Orange + Score + Modes Chip */}
        <div className="flex items-center gap-2 shrink-0">
          <div className="flex items-center gap-1.5">
            <span className="text-xs font-black text-[#e0530a] tabular-nums">
              {scores.host}
            </span>
            <span className="text-xs font-semibold text-[#1c1917]">Orange</span>
            <span className="w-2.5 h-2.5 rounded-full bg-[#e0530a] shrink-0" />
          </div>
          <TactileSurface
            as="button"
            type="button"
            onClick={() => {
              soundManager.play("buttonClick");
              handleReturnToModes();
            }}
            className="px-2 py-0.5 rounded-lg bg-[#f7f6f2] hover:bg-[#eeece6] border border-[#e6e3dc] text-[11px] font-semibold text-[#1c1917] cursor-pointer"
            aria-label="Change Mode"
          >
            Modes
          </TactileSurface>
        </div>
      </header>

      {/* ─── Pixel-Exact Phaser Game Stage (Zero Pillarboxes) ─────────── */}
      <AspectRatioStage
        aspectRatio={GAME_WIDTH / GAME_HEIGHT}
        frameClassName="ttt-board-frame rounded-2xl overflow-hidden bg-[#f4d07b]"
        borderOverlayClassName="border border-[#e6e3dc]"
        onStageResize={() => {
          phaserGameRef.current?.scale.refresh();
        }}
      >
        <div
          ref={containerRef}
          className="w-full h-full touch-none"
          tabIndex={0}
          aria-label="Ping Pong Game Arena"
        />

        {(!isSceneReady || (selectedMode === "online" && !isMatchStarted)) && (
          <GameLoadingScreen
            title="Ping Pong"
            subtitle={
              !isSceneReady
                ? "Preparing table & calibrating paddles…"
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
      </AspectRatioStage>

      {/* ─── Result Popup ───────────────────────────────────────────── */}
      {showResultPopup && !isPopupDismissed && (
        <GameResultPopup
          resultText={
            selectedMode === "online" && online.gameState?.resultReason === "disconnect_forfeit"
              ? online.isWinner
                ? "Opponent Forfeited"
                : "Match Forfeited"
              : currentWinner === "orange"
              ? "Orange Won!"
              : currentWinner === "blue"
              ? "Blue Won!"
              : "Match Finished"
          }
          accentColor={
            currentWinner === "orange"
              ? "#e0530a"
              : currentWinner === "blue"
              ? "#2563eb"
              : null
          }
          onPlayAgain={handleRestart}
          onClose={() => setIsPopupDismissed(true)}
          onHome={handleReturnToModes}
          playAgainText={
            selectedMode === "online"
              ? online.hasRequestedRematch
                ? "Waiting for opponent..."
                : online.opponentRequestedRematch
                ? "Accept Rematch"
                : "Request Rematch"
              : "Play Again"
          }
        />
      )}
    </div>
  );
}
