"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { GameHostProps, IGameController } from "@/games/common/types";
import { GameModeSelector, type GameModeOption } from "@/components/game-ui/GameModeSelector";
import { GameResultPopup } from "@/components/game-ui/GameResultPopup";
import { GameLoadingScreen } from "@/components/game-ui/GameLoadingScreen";
import { OnlineMatchLobby } from "@/components/game-ui/OnlineMatchLobby";
import { AspectRatioStage } from "@/components/game-host/AspectRatioStage";
import { TactileSurface } from "@/components/game-ui/tactile/TactileSurface";
import { soundManager } from "@/platform/audio";
import { haptics } from "@/platform/haptics/haptics";
import { createResultSoundGuard } from "@/games/common/resultSound";
import { useOnlineDodgeArena } from "@/platform/multiplayer/useOnlineDodgeArena";
import { schedulePhaserPrefetch } from "@/games/common/phaserPreload";
import { GAME_HEIGHT, GAME_WIDTH, WAVE_CONFIGURATIONS } from "../config/balance";
import type { DodgeArenaScene } from "../game/DodgeArenaScene";
import { dodgeAudio } from "../game/audio";
import type { BotDifficulty, DodgePlayerColor, GameMode } from "../logic/types";
import { recordBotMatchResult } from "@/platform/storage/gameStatsStore";

const subscribeSound = (listener: () => void) => soundManager.subscribe(listener);
const getSoundEnabledSnapshot = () => !soundManager.isMuted();
const getSoundEnabledServerSnapshot = () => true;

function getWaveTierMeta(wave: number): { label: string; badgeClass: string; textClass: string } {
  const cfg = WAVE_CONFIGURATIONS.find((w) => w.waveNumber === wave) ?? WAVE_CONFIGURATIONS[0];
  const label = cfg.name.includes(" - ") ? cfg.name.split(" - ")[1] : cfg.name;
  if (wave >= 5) {
    return {
      label,
      badgeClass: "border-red-500/70 bg-red-950/60 shadow-[0_0_12px_rgba(239,68,68,0.28)]",
      textClass: "text-red-400",
    };
  }
  if (wave === 4) {
    return {
      label,
      badgeClass: "border-orange-500/60 bg-orange-950/45 shadow-[0_0_10px_rgba(249,115,22,0.22)]",
      textClass: "text-orange-400",
    };
  }
  if (wave === 3) {
    return {
      label,
      badgeClass: "border-amber-500/55 bg-amber-950/40",
      textClass: "text-amber-300",
    };
  }
  if (wave === 2) {
    return {
      label,
      badgeClass: "border-sky-500/45 bg-slate-950/75",
      textClass: "text-sky-300",
    };
  }
  return {
    label,
    badgeClass: "border-slate-700/80 bg-slate-950/75",
    textClass: "text-amber-400",
  };
}

const DODGE_ARENA_MODES: GameModeOption[] = [
  { id: "1v1", label: "Local 1v1" },
  {
    id: "bot",
    label: "You vs Bot",
    config: {
      title: "Select Difficulty",
      subtitle: "Bot reaction speed and evasion intelligence",
      values: ["easy", "medium", "hard"],
      defaultValue: "medium",
      startLabel: "Enter Arena",
    },
  },
  { id: "online", label: "Multiplayer" },
];

const PLAYER_COLOR_FOOTER = (
  <div className="flex items-center gap-4 text-xs text-[#6b665f]">
    <span className="flex items-center gap-1.5 font-medium">
      <span className="w-2.5 h-2.5 rounded-full bg-[#f97316]" />
      Orange (P1)
    </span>
    <span className="text-[#9c978e]">•</span>
    <span className="flex items-center gap-1.5 font-medium">
      <span className="w-2.5 h-2.5 rounded-full bg-[#3b82f6]" />
      Blue (P2)
    </span>
  </div>
);

function HeartIcon({ filled, color }: { filled: boolean; color: "orange" | "blue" }) {
  const fillColor = color === "orange" ? "#f97316" : "#3b82f6";
  const glow =
    color === "orange"
      ? "drop-shadow(0 0 6px rgba(249,115,22,0.85))"
      : "drop-shadow(0 0 6px rgba(59,130,246,0.85))";

  return (
    <svg
      className={`w-3.5 h-3.5 sm:w-4 sm:h-4 transition-all duration-300 ${
        filled ? "scale-105" : "opacity-25 scale-90"
      }`}
      style={{ filter: filled ? glow : "none" }}
      viewBox="0 0 24 24"
      fill={filled ? fillColor : "none"}
      stroke={filled ? fillColor : "#475569"}
      strokeWidth={filled ? 1.5 : 2}
    >
      <path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z" />
    </svg>
  );
}

export default function DodgeArenaGame({
  onGameOver,
  onScoreUpdate,
  onReady,
  onLifecycleChange,
  onTurnChange,
}: GameHostProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const phaserGameRef = useRef<Phaser.Game | null>(null);
  const sceneRef = useRef<DodgeArenaScene | null>(null);

  // Pre-game state
  const [inModeSelection, setInModeSelection] = useState<boolean>(true);
  const [selectedMode, setSelectedMode] = useState<GameMode>("1v1");
  const [difficulty, setDifficulty] = useState<BotDifficulty>("medium");
  const [isPopupDismissed, setIsPopupDismissed] = useState<boolean>(false);

  // Match HUD state
  const [lives, setLives] = useState<{ orange: number; blue: number }>({ orange: 3, blue: 3 });
  const prevLivesRef = useRef<{ orange: number; blue: number }>({ orange: 3, blue: 3 });
  const [hitPulse, setHitPulse] = useState<{ orange: number; blue: number }>({ orange: 0, blue: 0 });
  const [currentWave, setCurrentWave] = useState<number>(1);
  const [wavePulse, setWavePulse] = useState<boolean>(false);
  const [matchSeconds, setMatchSeconds] = useState<number>(0);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [isMatchStarted, setIsMatchStarted] = useState<boolean>(false);
  const [gameOverResult, setGameOverResult] = useState<DodgePlayerColor | "draw" | null>(null);

  const soundEnabled = useSyncExternalStore(
    subscribeSound,
    getSoundEnabledSnapshot,
    getSoundEnabledServerSnapshot
  );

  // Online Ready Handshake
  const [isPhaserReady, setIsPhaserReady] = useState<boolean>(false);
  const [isRemoteReadyEvent, setIsRemoteReadyEvent] = useState<boolean>(false);
  const [loadFailed, setLoadFailed] = useState<boolean>(false);
  const [bootAttempt, setBootAttempt] = useState<number>(0);

  const online = useOnlineDodgeArena();
  const onlineRef = useRef(online);
  useEffect(() => {
    onlineRef.current = online;
  });

  const isMatchStartedRef = useRef(isMatchStarted);
  useEffect(() => {
    isMatchStartedRef.current = isMatchStarted;
  }, [isMatchStarted]);

  const countdownRef = useRef(countdown);
  useEffect(() => {
    countdownRef.current = countdown;
  }, [countdown]);

  const callbacksRef = useRef({ onGameOver, onScoreUpdate, onReady, onLifecycleChange });
  useEffect(() => {
    callbacksRef.current = { onGameOver, onScoreUpdate, onReady, onLifecycleChange };
  });

  const onlineResultSoundGuardRef = useRef(createResultSoundGuard());
  const botResultRecordedRef = useRef<boolean>(false);
  const countdownIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const matchClockIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const wavePulseTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearTimers = useCallback(() => {
    if (countdownIntervalRef.current) {
      clearInterval(countdownIntervalRef.current);
      countdownIntervalRef.current = null;
    }
    if (matchClockIntervalRef.current) {
      clearInterval(matchClockIntervalRef.current);
      matchClockIntervalRef.current = null;
    }
    if (wavePulseTimeoutRef.current) {
      clearTimeout(wavePulseTimeoutRef.current);
      wavePulseTimeoutRef.current = null;
    }
  }, []);

  useEffect(() => {
    onTurnChange?.(null);
    return () => {
      onTurnChange?.(null);
      clearTimers();
    };
  }, [clearTimers, onTurnChange]);

  useEffect(() => {
    return schedulePhaserPrefetch(() => import("../game/DodgeArenaScene"));
  }, []);

  // Snappy countdown runner (750ms per tick)
  const startCountdown = useCallback((onFinish: () => void) => {
    let count = 3;
    countdownRef.current = count;
    setCountdown(count);
    dodgeAudio.playCountdown(false);

    if (countdownIntervalRef.current) {
      clearInterval(countdownIntervalRef.current);
      countdownIntervalRef.current = null;
    }

    countdownIntervalRef.current = setInterval(() => {
      count -= 1;
      if (count > 0) {
        countdownRef.current = count;
        setCountdown(count);
        dodgeAudio.playCountdown(false);
      } else if (count === 0) {
        countdownRef.current = 0;
        setCountdown(0); // "GO!"
        dodgeAudio.playCountdown(true);
      } else {
        if (countdownIntervalRef.current) {
          clearInterval(countdownIntervalRef.current);
          countdownIntervalRef.current = null;
        }
        countdownRef.current = null;
        isMatchStartedRef.current = true;
        setCountdown(null);
        setIsMatchStarted(true);
        onFinish();
      }
    }, 750);
  }, []);

  // Skip instructions / countdown on user tap once Phaser arena is ready
  const handleStartImmediately = useCallback(() => {
    if (!isPhaserReady || isMatchStarted || selectedMode === "online") return;
    clearTimers();
    setCountdown(null);
    setIsMatchStarted(true);
    sceneRef.current?.startMatch();
  }, [clearTimers, isMatchStarted, isPhaserReady, selectedMode]);

  const effectiveGameOverResult: DodgePlayerColor | "draw" | null =
    selectedMode === "online"
      ? gameOverResult ?? (online.isGameOver ? online.gameState?.winner ?? null : null)
      : gameOverResult;

  // Start match clock timer
  useEffect(() => {
    if (!isMatchStarted || effectiveGameOverResult !== null) {
      if (matchClockIntervalRef.current) {
        clearInterval(matchClockIntervalRef.current);
        matchClockIntervalRef.current = null;
      }
      return;
    }

    matchClockIntervalRef.current = setInterval(() => {
      setMatchSeconds((sec) => sec + 1);
    }, 1000);

    return () => {
      if (matchClockIntervalRef.current) {
        clearInterval(matchClockIntervalRef.current);
        matchClockIntervalRef.current = null;
      }
    };
  }, [isMatchStarted, effectiveGameOverResult]);

  // Mode Selection Handlers
  const handleSelectMode = useCallback(
    (modeId: string) => {
      soundManager.play("buttonClick");
      botResultRecordedRef.current = false;
      if (modeId === "online") {
        onlineResultSoundGuardRef.current.reset();
        setSelectedMode("online");
        setInModeSelection(false);
        setIsPopupDismissed(false);
        setGameOverResult(null);
        prevLivesRef.current = { orange: 3, blue: 3 };
        setLives({ orange: 3, blue: 3 });
        setHitPulse({ orange: 0, blue: 0 });
        setCurrentWave(1);
        setMatchSeconds(0);
        setIsPhaserReady(false);
        setIsRemoteReadyEvent(false);
        countdownRef.current = null;
        isMatchStartedRef.current = false;
        setCountdown(null);
        setIsMatchStarted(false);
        setLoadFailed(false);
        online.connect();
      } else {
        setSelectedMode(modeId as GameMode);
        setDifficulty("medium");
        setInModeSelection(false);
        setIsPopupDismissed(false);
        setGameOverResult(null);
        prevLivesRef.current = { orange: 3, blue: 3 };
        setLives({ orange: 3, blue: 3 });
        setHitPulse({ orange: 0, blue: 0 });
        setCurrentWave(1);
        setMatchSeconds(0);
        setIsPhaserReady(false);
        setIsRemoteReadyEvent(false);
        countdownRef.current = null;
        isMatchStartedRef.current = false;
        setCountdown(null);
        setIsMatchStarted(false);
        setLoadFailed(false);
      }
    },
    [online]
  );

  const handleSelectConfiguredMode = useCallback((modeId: string, configValue: string) => {
    soundManager.play("buttonClick");
    botResultRecordedRef.current = false;
    setSelectedMode(modeId as GameMode);
    setDifficulty(configValue as BotDifficulty);
    setInModeSelection(false);
    setIsPopupDismissed(false);
    setGameOverResult(null);
    prevLivesRef.current = { orange: 3, blue: 3 };
    setLives({ orange: 3, blue: 3 });
    setHitPulse({ orange: 0, blue: 0 });
    setCurrentWave(1);
    setMatchSeconds(0);
    setIsPhaserReady(false);
    setIsRemoteReadyEvent(false);
    countdownRef.current = null;
    isMatchStartedRef.current = false;
    setCountdown(null);
    setIsMatchStarted(false);
    setLoadFailed(false);
  }, []);

  const handleBackToModeSelect = useCallback(() => {
    soundManager.play("buttonClick");
    onlineResultSoundGuardRef.current.reset();
    botResultRecordedRef.current = false;
    clearTimers();
    if (selectedMode === "online") {
      online.leaveRoom();
    }
    if (phaserGameRef.current) {
      phaserGameRef.current.destroy(true);
      phaserGameRef.current = null;
    }
    sceneRef.current = null;
    setSelectedMode("1v1");
    setInModeSelection(true);
    setIsPopupDismissed(false);
    setGameOverResult(null);
    prevLivesRef.current = { orange: 3, blue: 3 };
    setLives({ orange: 3, blue: 3 });
    setHitPulse({ orange: 0, blue: 0 });
    setCurrentWave(1);
    setMatchSeconds(0);
    setIsPhaserReady(false);
    setIsRemoteReadyEvent(false);
    countdownRef.current = null;
    isMatchStartedRef.current = false;
    setCountdown(null);
    setIsMatchStarted(false);
    callbacksRef.current.onLifecycleChange?.("pre-game");
  }, [clearTimers, online, selectedMode]);

  // Restart Handler
  const handleRestart = useCallback(() => {
    soundManager.play("buttonClick");
    if (selectedMode === "online") {
      online.requestRematch();
      return;
    }
    botResultRecordedRef.current = false;
    setIsPopupDismissed(false);
    setGameOverResult(null);
    prevLivesRef.current = { orange: 3, blue: 3 };
    setLives({ orange: 3, blue: 3 });
    setHitPulse({ orange: 0, blue: 0 });
    setCurrentWave(1);
    setMatchSeconds(0);
    countdownRef.current = null;
    isMatchStartedRef.current = false;
    setIsMatchStarted(false);
    clearTimers();
    sceneRef.current?.restartGame(selectedMode, difficulty, undefined, false);
    startCountdown(() => {
      sceneRef.current?.startMatch();
      callbacksRef.current.onLifecycleChange?.("playing");
    });
  }, [clearTimers, difficulty, online, selectedMode, startCountdown]);

  // Expose IGameController
  useEffect(() => {
    const controller: IGameController = {
      restart: handleRestart,
      returnToModes: handleBackToModeSelect,
      pause: () => {
        sceneRef.current?.pauseGame();
      },
      resume: () => {
        sceneRef.current?.resumeGame();
      },
      destroy: () => {
        if (phaserGameRef.current) {
          phaserGameRef.current.destroy(true);
          phaserGameRef.current = null;
        }
        sceneRef.current = null;
      },
    };
    callbacksRef.current.onReady(controller);
  }, [handleRestart, handleBackToModeSelect]);

  // Phaser Initialization Lifecycle
  const isInOnlineMatch =
    selectedMode === "online" &&
    (online.connectionState === "in_game" ||
      online.connectionState === "game_over" ||
      online.connectionState === "reconnecting") &&
    Boolean(online.gameState);

  const isOnlineLobby = !inModeSelection && selectedMode === "online" && !isInOnlineMatch;

  useEffect(() => {
    if (inModeSelection || isOnlineLobby) return;

    let isMounted = true;
    let gameInstance: Phaser.Game | null = null;

    async function initPhaser() {
      if (!containerRef.current || !isMounted) return;

      try {
        const [{ default: Phaser }, { DodgeArenaScene }] = await Promise.all([
          import("phaser"),
          import("../game/DodgeArenaScene"),
        ]);
        if (!isMounted || !containerRef.current) return;

      const config: Phaser.Types.Core.GameConfig = {
        type: Phaser.AUTO,
        parent: containerRef.current,
        width: GAME_WIDTH,
        height: GAME_HEIGHT,
        antialias: true,
        antialiasGL: true,
        roundPixels: false,
        backgroundColor: "#0f172a",
        scale: {
          mode: Phaser.Scale.FIT,
          autoCenter: Phaser.Scale.CENTER_BOTH,
          width: GAME_WIDTH,
          height: GAME_HEIGHT,
        },
        input: {
          activePointers: 3,
        },
      };

      gameInstance = new Phaser.Game(config);
      phaserGameRef.current = gameInstance;

      gameInstance.events.once("ready", () => {
        if (!isMounted || !gameInstance) return;

        const myRole = onlineRef.current.myRole ?? "orange";
        const isHost = onlineRef.current.isHost;

        const sceneData = {
          mode: selectedMode,
          difficulty,
          localPlayerRole: myRole,
          isHost,
          seed: onlineRef.current.gameState?.seed,
          autoStart: selectedMode === "online" ? isMatchStartedRef.current : false,
          online: {
            sendInput: (dx: number, dy: number, seq: number, x?: number, y?: number) => {
              onlineRef.current.sendInput("move", {
                directionX: dx,
                directionY: dy,
                sequence: seq,
                x,
                y,
              });
            },
            sendGameEvent: (event: string, data?: unknown) => {
              onlineRef.current.sendGameEvent(event, data);
            },
            myRole,
            isHost,
          },
          callbacks: {
            onLivesUpdate: (updatedLives: { orange: number; blue: number }) => {
              const prev = prevLivesRef.current;
              if (updatedLives.orange < prev.orange) {
                setHitPulse((p) => ({ ...p, orange: p.orange + 1 }));
              }
              if (updatedLives.blue < prev.blue) {
                setHitPulse((p) => ({ ...p, blue: p.blue + 1 }));
              }
              prevLivesRef.current = updatedLives;
              setLives(updatedLives);
            },
            onWaveUpdate: (wave: number) => {
              setCurrentWave(wave);
              if (wave > 1) {
                setWavePulse(true);
                if (wavePulseTimeoutRef.current) {
                  clearTimeout(wavePulseTimeoutRef.current);
                }
                wavePulseTimeoutRef.current = setTimeout(() => {
                  setWavePulse(false);
                }, 650);
              } else {
                setWavePulse(false);
              }
            },
            onGameOver: (winner: DodgePlayerColor | "draw") => {
              if (selectedMode === "bot" && !botResultRecordedRef.current) {
                botResultRecordedRef.current = true;
                const outcome =
                  winner === "draw"
                    ? "draw"
                    : winner === "orange"
                    ? "win"
                    : "loss";
                recordBotMatchResult("dodge-arena", outcome);
              }
              setGameOverResult(winner);
              if (selectedMode === "online" && onlineRef.current.isHost) {
                onlineRef.current.sendGameEvent("game_over", { winner });
              }
              callbacksRef.current.onGameOver({
                winner: winner === "draw" ? "draw" : winner === "orange" ? "Orange" : "Blue",
                score: 0,
                details: { winner, mode: selectedMode },
              });
              callbacksRef.current.onLifecycleChange?.("finished");
            },
            onSceneReady: () => {
              if (!isMounted) return;
              setIsPhaserReady(true);
              callbacksRef.current.onLifecycleChange?.("playing");
              if (selectedMode === "online") {
                if (isMatchStartedRef.current) {
                  sceneRef.current?.startMatch();
                } else {
                  onlineRef.current.sendReady();
                }
              }
            },
          },
        };

        const scene = gameInstance.scene.add(
          "DodgeArenaScene",
          DodgeArenaScene,
          true,
          sceneData
        ) as DodgeArenaScene;
        sceneRef.current = scene;
      });
      } catch (err) {
        if (!isMounted) return;
        console.error("Could not start Dodge Arena", err);
        setLoadFailed(true);
      }
    }

    void initPhaser();

    const resizeObserver = new ResizeObserver(() => {
      if (phaserGameRef.current) {
        phaserGameRef.current.scale.refresh();
      }
    });
    if (containerRef.current) {
      resizeObserver.observe(containerRef.current);
    }

    return () => {
      isMounted = false;
      resizeObserver.disconnect();
      if (gameInstance) {
        gameInstance.destroy(true);
      }
      phaserGameRef.current = null;
      sceneRef.current = null;
    };
  }, [inModeSelection, isOnlineLobby, selectedMode, difficulty, bootAttempt]);

  // Non-online countdown trigger once Phaser is ready
  useEffect(() => {
    if (selectedMode === "online" || !isPhaserReady || isMatchStarted || countdown !== null) {
      return;
    }
    startCountdown(() => {
      sceneRef.current?.startMatch();
    });
  }, [selectedMode, isPhaserReady, isMatchStarted, countdown, startCountdown]);

  // Listen for opponent ready and remote input
  useEffect(() => {
    if (selectedMode !== "online") return;

    const currentOnline = onlineRef.current;

    currentOnline.setOnRemoteInput((data) => {
      const dx = data.data?.directionX ?? data.data?.dx ?? 0;
      const dy = data.data?.directionY ?? data.data?.dy ?? 0;
      sceneRef.current?.applyRemoteInput(data.playerRole, {
        dx,
        dy,
        x: data.data?.x,
        y: data.data?.y,
      });
    });

    currentOnline.setOnRemoteEvent((data) => {
      if (data.event === "player_ready") {
        setIsRemoteReadyEvent(true);
      } else if (data.event === "countdown_start") {
        if (!isMatchStartedRef.current && countdownRef.current === null) {
          startCountdown(() => {
            sceneRef.current?.startMatch();
          });
        }
      } else if (data.event === "game_over") {
        const d = data.data as { winner?: DodgePlayerColor | "draw" } | undefined;
        if (d?.winner) {
          setGameOverResult(d.winner);
          sceneRef.current?.pauseGame();
        }
      }
    });

    return () => {
      currentOnline.setOnRemoteInput(null);
      currentOnline.setOnRemoteEvent(null);
    };
  }, [selectedMode, startCountdown]);

  // Host triggers synchronized online countdown; Guest also falls back to authoritative countdownStarted state
  const opponentPlayerId =
    online.room?.players.find((p) => p.playerId !== online.myPlayerId)?.playerId ?? null;
  const isRemoteReady = Boolean(
    isRemoteReadyEvent ||
      (opponentPlayerId && online.gameState?.readyPlayers?.includes(opponentPlayerId))
  );

  useEffect(() => {
    if (selectedMode !== "online") return;
    if (!isPhaserReady) return;
    if (countdown !== null || isMatchStarted) return;

    if (online.isHost && isRemoteReady) {
      onlineRef.current.sendGameEvent("countdown_start");
      startCountdown(() => {
        sceneRef.current?.startMatch();
      });
    } else if (!online.isHost && online.gameState?.countdownStarted) {
      startCountdown(() => {
        sceneRef.current?.startMatch();
      });
    }
  }, [
    selectedMode,
    isPhaserReady,
    isRemoteReady,
    countdown,
    isMatchStarted,
    online.isHost,
    online.gameState?.countdownStarted,
    startCountdown,
  ]);

  // Rematch trigger in online mode
  const prevOnlineStatusRef = useRef<string | null>(null);
  useEffect(() => {
    if (selectedMode !== "online") return;
    const currentStatus = online.gameState?.status;
    const prevStatus = prevOnlineStatusRef.current;
    prevOnlineStatusRef.current = currentStatus ?? null;

    if (
      (prevStatus === "won" || prevStatus === "draw" || prevStatus === "abandoned") &&
      currentStatus === "in_progress"
    ) {
      setIsPopupDismissed(false);
      setGameOverResult(null);
      prevLivesRef.current = { orange: 3, blue: 3 };
      setLives({ orange: 3, blue: 3 });
      setHitPulse({ orange: 0, blue: 0 });
      setCurrentWave(1);
      setMatchSeconds(0);
      clearTimers();
      isMatchStartedRef.current = false;
      countdownRef.current = null;
      setIsMatchStarted(false);
      setCountdown(null);
      setIsRemoteReadyEvent(false);

      sceneRef.current?.restartGame("online", undefined, online.gameState?.seed);
      onlineRef.current.sendReady();
      callbacksRef.current.onLifecycleChange?.("playing");
    }
  }, [clearTimers, online.gameState?.status, online.gameState?.seed, selectedMode]);

  // Online pause/resume on disconnect grace
  useEffect(() => {
    if (selectedMode !== "online") return;
    if (online.isMatchPaused) {
      sceneRef.current?.pauseGame();
    } else {
      sceneRef.current?.resumeGame();
    }
  }, [selectedMode, online.isMatchPaused]);

  // Format Timer mm:ss
  const formatTime = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
  };

  const bluePlayerLabel = (() => {
    if (selectedMode === "bot") return "Bot";
    if (selectedMode === "online") {
      return online.myRole === "blue" ? "You (Blue)" : "Opponent";
    }
    return "Blue";
  })();

  const orangePlayerLabel = (() => {
    if (selectedMode === "bot") return "You";
    if (selectedMode === "online") {
      return online.myRole === "orange" ? "You (Orange)" : "Opponent";
    }
    return "Orange";
  })();

  const waveMeta = getWaveTierMeta(currentWave);
  const modePillLabel =
    selectedMode === "bot"
      ? `You vs Bot · ${difficulty}`
      : selectedMode === "online"
      ? "Online Duel"
      : "Local 1v1";

  const blueHitClass =
    hitPulse.blue === 0 ? "" : hitPulse.blue % 2 === 1 ? "dodge-hud-hit-a" : "dodge-hud-hit-b";
  const orangeHitClass =
    hitPulse.orange === 0 ? "" : hitPulse.orange % 2 === 1 ? "dodge-hud-hit-a" : "dodge-hud-hit-b";

  return (
    <div
      className={`relative w-full h-full min-h-0 flex flex-col items-center select-none overflow-hidden bg-[#070a14] touch-none ${
        inModeSelection || isOnlineLobby
          ? "justify-center p-4 sm:p-6"
          : "justify-between p-1 sm:p-2 gap-1 sm:gap-1.5"
      }`}
    >
      {/* Ambient Dual-Player Radial Arena Glows */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
        <div className="absolute -top-28 left-1/2 -translate-x-1/2 w-[520px] h-[280px] rounded-full bg-blue-600/12 blur-[100px]" />
        <div className="absolute -bottom-28 left-1/2 -translate-x-1/2 w-[520px] h-[280px] rounded-full bg-orange-600/12 blur-[100px]" />
        {currentWave >= 4 && !inModeSelection && !isOnlineLobby && (
          <div className="absolute inset-0 bg-red-600/[0.04] transition-opacity duration-700" />
        )}
      </div>

      {/* 1. Mode Selection Screen */}
      {inModeSelection && (
        <div className="relative w-full flex items-center justify-center p-3 sm:p-4 z-20">
          <GameModeSelector
            gameTitle="Dodge Arena"
            modes={DODGE_ARENA_MODES}
            onSelectMode={handleSelectMode}
            onSelectConfiguredMode={handleSelectConfiguredMode}
            footer={PLAYER_COLOR_FOOTER}
          />
        </div>
      )}

      {/* 2. Online Lobby Screen */}
      {!inModeSelection && isOnlineLobby && (
        <div className="relative w-full max-w-sm sm:max-w-md md:max-w-lg mx-auto px-4 py-6 z-20">
          <OnlineMatchLobby
            gameTitle="Dodge Arena"
            connectionState={online.connectionState}
            room={online.room}
            errorMessage={online.errorMessage}
            onCreateRoom={online.createRoom}
            onJoinRoom={online.joinRoom}
            onLeaveRoom={online.leaveRoom}
            onReturnToModes={handleBackToModeSelect}
          />
        </div>
      )}

      {/* 3. In-Game Single-Row Tactical HUD + Pixel-Exact Stage */}
      {!inModeSelection && !isOnlineLobby && (
        <>
          <div className="relative w-full max-w-[520px] h-10 shrink-0 flex items-center justify-between gap-1 sm:gap-1.5 px-1.5 sm:px-2 bg-slate-900/90 backdrop-blur-md border border-slate-700/80 rounded-xl shadow-[0_6px_20px_rgba(0,0,0,0.45)] z-20">
            {/* Blue Lives Pill */}
            <div
              className={`flex items-center gap-1 sm:gap-1.5 min-w-0 px-1.5 py-0.5 rounded-lg bg-slate-950/60 border border-blue-500/25 ${blueHitClass}`}
            >
              <span
                className={`w-2 h-2 rounded-full shrink-0 transition-all ${
                  lives.blue > 0
                    ? "bg-[#3b82f6] shadow-[0_0_8px_rgba(59,130,246,0.9)]"
                    : "bg-slate-600 opacity-50"
                }`}
              />
              <span className="text-[11px] font-bold text-blue-300 truncate max-w-[56px] sm:max-w-none">
                {bluePlayerLabel}
              </span>
              <div className="flex items-center gap-0.5 shrink-0">
                {[1, 2, 3].map((num) => (
                  <HeartIcon key={num} filled={lives.blue >= num} color="blue" />
                ))}
              </div>
            </div>

            {/* Center Wave + Match Clock Capsule */}
            <div
              className={`flex items-center gap-1.5 px-2 sm:px-2.5 py-0.5 rounded-lg border transition-colors duration-300 shrink-0 ${waveMeta.badgeClass} ${
                wavePulse ? "dodge-wave-pop" : ""
              }`}
            >
              <span className={`text-[10px] font-black tracking-wider uppercase font-mono ${waveMeta.textClass}`}>
                W{currentWave}
              </span>
              <span className="hidden sm:inline text-[9px] font-semibold uppercase tracking-wider text-slate-400">
                {waveMeta.label}
              </span>
              <span className="h-2.5 w-px bg-slate-700/80" />
              <span className="text-[11px] font-mono font-bold text-slate-100 tabular-nums">
                {formatTime(matchSeconds)}
              </span>
            </div>

            {/* Orange Lives Pill + Quick Actions */}
            <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
              <div
                className={`flex items-center gap-1 sm:gap-1.5 px-1.5 py-0.5 rounded-lg bg-slate-950/60 border border-orange-500/25 ${orangeHitClass}`}
              >
                <div className="flex items-center gap-0.5 shrink-0">
                  {[3, 2, 1].map((num) => (
                    <HeartIcon key={num} filled={lives.orange >= num} color="orange" />
                  ))}
                </div>
                <span className="text-[11px] font-bold text-orange-300 truncate max-w-[56px] sm:max-w-none">
                  {orangePlayerLabel}
                </span>
                <span
                  className={`w-2 h-2 rounded-full shrink-0 transition-all ${
                    lives.orange > 0
                      ? "bg-[#f97316] shadow-[0_0_8px_rgba(249,115,22,0.9)]"
                      : "bg-slate-600 opacity-50"
                  }`}
                />
              </div>

              <TactileSurface
                as="button"
                type="button"
                onClick={() => {
                  soundManager.toggleMute();
                }}
                className="w-7 h-7 grid place-items-center rounded-lg bg-slate-800/90 hover:bg-slate-700 border border-slate-600/80 text-slate-300 hover:text-white cursor-pointer shrink-0 transition-colors"
                aria-label={soundEnabled ? "Mute audio" : "Unmute audio"}
                title={soundEnabled ? "Mute audio" : "Unmute audio"}
              >
                {soundEnabled ? (
                  <svg className="w-3.5 h-3.5 relative z-10" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M11 5L6 9H2v6h4l5 4V5zM15.54 8.46a5 5 0 010 7.07M18.36 5.64a9 9 0 010 12.72" />
                  </svg>
                ) : (
                  <svg className="w-3.5 h-3.5 relative z-10 text-slate-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M11 5L6 9H2v6h4l5 4V5zM22 9l-6 6M16 9l6 6" />
                  </svg>
                )}
              </TactileSurface>

              <TactileSurface
                as="button"
                type="button"
                onClick={() => {
                  haptics.tap();
                  handleBackToModeSelect();
                }}
                className="px-2 py-1 rounded-lg bg-slate-800/90 hover:bg-slate-700 border border-slate-600/80 text-[10px] font-semibold text-slate-200 cursor-pointer shrink-0 transition-colors"
                aria-label="Change Mode"
              >
                Modes
              </TactileSurface>
            </div>
          </div>

          <AspectRatioStage
            aspectRatio={GAME_WIDTH / GAME_HEIGHT}
            frameClassName="rounded-2xl overflow-hidden bg-[#0f172a] shadow-[0_0_38px_rgba(0,0,0,0.88)]"
            borderOverlayClassName="border border-slate-700/80 ring-1 ring-white/10"
            onStageResize={() => {
              phaserGameRef.current?.scale.refresh();
            }}
          >
            {/* Disconnect Grace Period Overlay */}
            {online.isMatchPaused && online.disconnectGraceSecondsRemaining !== null && (
              <div className="absolute top-3 inset-x-4 mx-auto z-40 bg-amber-950/95 border border-amber-500/80 rounded-xl px-4 py-2 text-center text-amber-200 shadow-xl max-w-xs animate-pulse">
                <p className="text-xs font-semibold">Opponent disconnected</p>
                <p className="text-[11px] text-amber-300/80">
                  Waiting to reconnect: {online.disconnectGraceSecondsRemaining}s
                </p>
              </div>
            )}

            {/* Pre-Match Briefing & Animated Countdown Overlay */}
            {!isMatchStarted && (
              <div
                className="absolute inset-0 z-35 flex flex-col items-center justify-center p-3 sm:p-4 bg-slate-950/65 backdrop-blur-[3px] transition-opacity duration-300 cursor-pointer"
                onClick={handleStartImmediately}
              >
                <div
                  className="dodge-card-enter relative w-full max-w-[312px] rounded-2xl bg-slate-900/95 border border-slate-700/90 p-3.5 sm:p-4 shadow-[0_20px_50px_rgba(0,0,0,0.75)] text-center flex flex-col items-center pointer-events-auto overflow-hidden"
                  onClick={(e) => e.stopPropagation()}
                >
                  {/* Subtle top glow accent */}
                  <div
                    className="pointer-events-none absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-amber-500/12 to-transparent"
                    aria-hidden="true"
                  />

                  <div className="relative z-10 flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/35 text-[10px] font-bold text-amber-300 tracking-wider uppercase mb-2">
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse" />
                    <span>{modePillLabel}</span>
                  </div>

                  <h2 className="relative z-10 text-base sm:text-lg font-black text-white tracking-wide uppercase">
                    Dodge Arena
                  </h2>

                  <p className="relative z-10 text-[11px] sm:text-xs text-slate-300 mt-0.5 mb-2.5 font-medium leading-snug">
                    Read the telegraphs, outmaneuver hazards, and preserve your 3 hearts.
                  </p>

                  {/* Compact Hazard Visual Legend */}
                  <div className="relative z-10 w-full grid grid-cols-3 gap-1.5 mb-2.5">
                    <div className="flex flex-col items-center gap-1 rounded-xl bg-slate-800/75 border border-slate-700/60 px-1.5 py-2">
                      <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none">
                        <circle cx="12" cy="12" r="8.5" stroke="#ef4444" strokeWidth="1.8" strokeDasharray="4 2.5" />
                        <circle cx="12" cy="12" r="4" stroke="#f59e0b" strokeWidth="1.5" />
                        <circle cx="12" cy="12" r="1.8" fill="#fbbf24" />
                      </svg>
                      <span className="text-[10px] font-bold text-slate-200 leading-none">Strike</span>
                      <span className="text-[9px] text-slate-400 leading-none">Blast zone</span>
                    </div>

                    <div className="flex flex-col items-center gap-1 rounded-xl bg-slate-800/75 border border-slate-700/60 px-1.5 py-2">
                      <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none">
                        <line x1="2" y1="12" x2="8" y2="12" stroke="#ef4444" strokeWidth="3" strokeLinecap="round" />
                        <rect x="9" y="5" width="6" height="14" rx="1.5" fill="#10b981" fillOpacity="0.25" stroke="#34d399" strokeWidth="1.2" />
                        <line x1="16" y1="12" x2="22" y2="12" stroke="#ef4444" strokeWidth="3" strokeLinecap="round" />
                      </svg>
                      <span className="text-[10px] font-bold text-slate-200 leading-none">Laser</span>
                      <span className="text-[9px] text-emerald-400 leading-none">Green safe gap</span>
                    </div>

                    <div className="flex flex-col items-center gap-1 rounded-xl bg-slate-800/75 border border-slate-700/60 px-1.5 py-2">
                      <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none">
                        <circle cx="12" cy="12" r="6" fill="#d97706" stroke="#fef08a" strokeWidth="1.5" />
                        <circle cx="12" cy="12" r="2.2" fill="#ffffff" />
                        <path d="M5 17l3-3M16 8l3-3" stroke="#f59e0b" strokeWidth="1.4" strokeLinecap="round" />
                      </svg>
                      <span className="text-[10px] font-bold text-slate-200 leading-none">Orb</span>
                      <span className="text-[9px] text-slate-400 leading-none">Ricochets</span>
                    </div>
                  </div>

                  {/* Controls Summary Card */}
                  <div className="relative z-10 w-full bg-slate-800/70 border border-slate-700/60 rounded-xl p-2.5 text-left mb-3 flex flex-col gap-1.5">
                    <div className="flex items-center gap-2">
                      <span className="w-6 h-6 rounded-lg bg-slate-900/90 border border-slate-700 flex items-center justify-center text-slate-300 shrink-0">
                        <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                          <rect x="3" y="6" width="18" height="12" rx="2" />
                          <path strokeLinecap="round" d="M7 10h2M11 10h2M15 10h2M8 14h8" />
                        </svg>
                      </span>
                      <div className="min-w-0">
                        <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider leading-none">
                          Desktop
                        </p>
                        <p className="text-[11px] text-slate-200 font-medium mt-0.5 leading-tight">
                          WASD / Arrow Keys / Click &amp; Hold
                        </p>
                      </div>
                    </div>

                    <div className="h-px bg-slate-700/50" />

                    <div className="flex items-center gap-2">
                      <span className="w-6 h-6 rounded-lg bg-slate-900/90 border border-slate-700 flex items-center justify-center text-slate-300 shrink-0">
                        <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                          <circle cx="12" cy="12" r="7" />
                          <circle cx="12" cy="12" r="2.5" fill="currentColor" />
                        </svg>
                      </span>
                      <div className="min-w-0">
                        <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider leading-none">
                          Touch
                        </p>
                        <p className="text-[11px] text-slate-200 font-medium mt-0.5 leading-tight">
                          Touch &amp; Drag Virtual Stick
                        </p>
                      </div>
                    </div>

                    {selectedMode === "1v1" && (
                      <>
                        <div className="h-px bg-slate-700/50" />
                        <p className="text-[10px] font-semibold text-center text-slate-300">
                          <span className="text-orange-400">Orange</span> (WASD / Bottom) ·{" "}
                          <span className="text-blue-400">Blue</span> (Arrows / Top)
                        </p>
                      </>
                    )}
                  </div>

                  {/* Animated Countdown & CTA */}
                  <div className="relative z-10 w-full flex flex-col items-center gap-2">
                    {selectedMode === "online" && countdown === null ? (
                      <div className="flex flex-col items-center gap-1.5 py-1">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-amber-300 font-mono">
                          {!isPhaserReady ? "Initializing Arena..." : "Syncing Players"}
                        </span>
                        <div className="flex items-center gap-2.5 text-[10px] font-mono">
                          <span className={isPhaserReady ? "text-emerald-400" : "text-slate-400"}>
                            You: {isPhaserReady ? "Ready ✓" : "Loading"}
                          </span>
                          <span className="text-slate-600">•</span>
                          <span className={isRemoteReady ? "text-emerald-400" : "text-amber-300"}>
                            Rival: {isRemoteReady ? "Ready ✓" : "Syncing..."}
                          </span>
                        </div>
                      </div>
                    ) : countdown !== null ? (
                      <div className="relative flex items-center justify-center gap-2.5 py-0.5">
                        <span className="text-[11px] text-slate-400 font-mono uppercase tracking-wider">
                          Launching in
                        </span>
                        <div className="relative w-10 h-10 flex items-center justify-center">
                          <span
                            key={`ring-${countdown}`}
                            className="dodge-countdown-ring absolute inset-0 rounded-full border-2 border-amber-400/70"
                            aria-hidden="true"
                          />
                          <span
                            key={`num-${countdown}`}
                            className="dodge-countdown-pop text-2xl font-black text-amber-400 font-mono drop-shadow-[0_0_12px_rgba(251,191,36,0.75)]"
                          >
                            {countdown === 0 ? "GO!" : countdown}
                          </span>
                        </div>
                      </div>
                    ) : (
                      <span className="text-xs text-slate-400 font-mono animate-pulse">
                        Priming Arena...
                      </span>
                    )}

                    {selectedMode !== "online" && (
                      <TactileSurface
                        as="button"
                        type="button"
                        disabled={!isPhaserReady}
                        rippleColor="rgba(255, 255, 255, 0.25)"
                        onClick={() => {
                          haptics.tap();
                          handleStartImmediately();
                        }}
                        className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-400 hover:to-amber-400 disabled:opacity-60 disabled:cursor-wait active:scale-[0.99] text-slate-950 font-extrabold text-xs uppercase tracking-wider shadow-[0_6px_18px_rgba(249,115,22,0.35)] cursor-pointer transition-all"
                      >
                        <span className="relative z-10">
                          {isPhaserReady ? "Start Immediately" : "Loading Arena…"}
                        </span>
                      </TactileSurface>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Dedicated Loading Screen until Phaser Assets Finish Downloading on Live */}
            {!isPhaserReady && (
              <GameLoadingScreen
                title="Dodge Arena"
                subtitle={
                  selectedMode === "online"
                    ? "Downloading arena engine & syncing devices…"
                    : "Downloading arena engine & hazards…"
                }
                variant="dark"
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

            {/* Phaser Canvas Container */}
            <div
              ref={containerRef}
              className="w-full h-full touch-none select-none"
              tabIndex={0}
              aria-label="Dodge Arena Canvas"
            />

            {/* Result Popup */}
            {effectiveGameOverResult !== null && !isPopupDismissed && (
              <GameResultPopup
                resultText={
                  effectiveGameOverResult === "draw"
                    ? "Draw Game"
                    : selectedMode === "bot"
                    ? effectiveGameOverResult === "orange"
                      ? "You Won!"
                      : "Bot Won!"
                    : selectedMode === "online"
                    ? effectiveGameOverResult === online.myRole
                      ? "You Won!"
                      : "Opponent Won!"
                    : effectiveGameOverResult === "orange"
                    ? "Orange Won!"
                    : "Blue Won!"
                }
                accentColor={
                  effectiveGameOverResult === "draw"
                    ? null
                    : effectiveGameOverResult === "orange"
                    ? "#f97316"
                    : "#3b82f6"
                }
                summary={
                  <div className="grid grid-cols-3 gap-1.5 px-2 py-2 bg-[#faf9f6] border border-[#e6e3dc] rounded-xl text-center">
                    <div>
                      <p className="text-[9px] uppercase tracking-wider text-[#6b665f] font-semibold">
                        Survived
                      </p>
                      <p className="text-xs font-mono font-bold text-[#1c1917] tabular-nums mt-0.5">
                        {formatTime(matchSeconds)}
                      </p>
                    </div>
                    <div className="border-x border-[#e6e3dc]">
                      <p className="text-[9px] uppercase tracking-wider text-[#6b665f] font-semibold">
                        Wave
                      </p>
                      <p className="text-xs font-mono font-bold text-[#1c1917] mt-0.5">
                        W{currentWave}
                      </p>
                    </div>
                    <div>
                      <p className="text-[9px] uppercase tracking-wider text-[#6b665f] font-semibold">
                        Hearts
                      </p>
                      <p className="text-xs font-mono font-bold text-[#1c1917] mt-0.5">
                        <span className="text-[#e0530a]">{lives.orange}</span>
                        <span className="text-[#9c978e] mx-0.5">-</span>
                        <span className="text-[#2563eb]">{lives.blue}</span>
                      </p>
                    </div>
                  </div>
                }
                playAgainText={
                  selectedMode === "online"
                    ? online.hasRequestedRematch
                      ? "Waiting for Opponent..."
                      : online.opponentRequestedRematch
                      ? "Accept Rematch"
                      : "Play Again"
                    : "Play Again"
                }
                onPlayAgain={handleRestart}
                onClose={() => setIsPopupDismissed(true)}
                onHome={handleBackToModeSelect}
              />
            )}
          </AspectRatioStage>
        </>
      )}
    </div>
  );
}
