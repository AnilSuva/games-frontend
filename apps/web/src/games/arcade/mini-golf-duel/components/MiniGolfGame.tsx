"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import type { GameHostProps } from "@/games/common/types";
import { GameModeSelector, type GameModeOption } from "@/components/game-ui/GameModeSelector";
import { GameResultPopup } from "@/components/game-ui/GameResultPopup";
import { GolfLoading } from "./GolfLoading";
import { soundManager } from "@/platform/audio";
import { haptics } from "@/platform/haptics/haptics";
import { createResultSoundGuard, getResultSound } from "@/games/common/resultSound";
import { observePhaserResize } from "@/games/common/phaserResize";
import { schedulePhaserPrefetch } from "@/games/common/phaserPreload";
import { OnlineMatchLobby } from "@/components/game-ui/OnlineMatchLobby";
import { AspectRatioStage } from "@/components/game-host/AspectRatioStage";
import { useOnlineMiniGolf } from "@/platform/multiplayer/useOnlineMiniGolf";
import { GAME_HEIGHT, GAME_WIDTH, RENDER_SCALE, TOTAL_HOLES } from "../config/constants";
import {
  recordBotMatchResult,
  recordMiniGolfScore,
} from "@/platform/storage/gameStatsStore";
import {
  type AimStep,
  DEFAULT_POWER_RATIO,
  clampPowerRatio,
  computeDefaultHoleAngle,
  getPowerThresholdIndex,
  nudgeAngle,
} from "../logic/aimControls";
import { MiniGolfControlDock } from "./MiniGolfControlDock";
import type {
  BotDifficulty,
  MiniGolfGameMode,
  MiniGolfPlayer,
  MiniGolfScoreCard,
  MiniGolfTurnReadyInfo,
} from "../game/types";

const MINI_GOLF_MODES: GameModeOption[] = [
  { id: "1v1", label: "Local 1v1" },
  {
    id: "bot",
    label: "You vs Bot",
    config: {
      title: "Select Difficulty",
      subtitle: "Bot aiming precision, putting power, and bank shots",
      values: ["easy", "medium", "hard"],
      defaultValue: "medium",
      startLabel: "Tee Off",
    },
  },
  {
    id: "online",
    label: "Online",
  },
];

export default function MiniGolfGame({
  onGameOver,
  onScoreUpdate,
  onReady,
  onLifecycleChange,
  onTurnChange,
}: GameHostProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const phaserGameRef = useRef<Phaser.Game | null>(null);
  const sceneRef = useRef<import("../game/MiniGolfScene").MiniGolfScene | null>(null);
  const resultSoundGuardRef = useRef(createResultSoundGuard());
  const onlineResultSoundGuardRef = useRef(createResultSoundGuard());
  const localResultRecordedRef = useRef<boolean>(false);
  const onlineResultRecordedRef = useRef<boolean>(false);

  const [inModeSelection, setInModeSelection] = useState<boolean>(true);
  const [selectedMode, setSelectedMode] = useState<MiniGolfGameMode>("1v1");
  const [botDifficulty, setBotDifficulty] = useState<BotDifficulty>("medium");
  const [isPopupDismissed, setIsPopupDismissed] = useState<boolean>(false);

  const [readyKey, setReadyKey] = useState("");
  const [remoteReadyKey, setRemoteReadyKey] = useState("");
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [course, setCourse] = useState({ name: "", par: 0 });
  const [angle, setAngle] = useState(-Math.PI / 2);

  // Two-step control state (Step 1: aiming angle, Step 2: horizontal power bar)
  const [aimStep, setAimStep] = useState<AimStep>("aiming");
  const [powerRatio, setPowerRatio] = useState<number>(DEFAULT_POWER_RATIO);
  const [isShotInProgress, setIsShotInProgress] = useState<boolean>(false);
  const [submittedOnlineShot, setSubmittedOnlineShot] = useState<{
    turnKey: string;
    errorBaseline: string | null;
  } | null>(null);
  const [isPaused, setIsPaused] = useState<boolean>(false);

  const aimStepRef = useRef<AimStep>("aiming");
  const aimAngleRef = useRef<number>(-Math.PI / 2);
  const powerRatioRef = useRef<number>(DEFAULT_POWER_RATIO);

  // Local match state
  const [localCurrentHole, setLocalCurrentHole] = useState<number>(0);
  const [localCurrentTurn, setLocalCurrentTurn] = useState<MiniGolfPlayer | null>("orange");
  const [localScores, setLocalScores] = useState<MiniGolfScoreCard>({ orange: [], blue: [] });
  const [localLiveStrokes, setLocalLiveStrokes] = useState<{ orange: number; blue: number }>({
    orange: 0,
    blue: 0,
  });

  const [localGameOverResult, setLocalGameOverResult] = useState<{
    winner: MiniGolfPlayer | "draw";
    totalOrange: number;
    totalBlue: number;
    scores: MiniGolfScoreCard;
  } | null>(null);

  // Online Multiplayer Hook
  const online = useOnlineMiniGolf();
  const onlineRef = useRef(online);
  useEffect(() => {
    onlineRef.current = online;
  });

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

  useEffect(() => {
    onLifecycleChange?.("pre-game");
    onTurnChange?.(null);
  }, [onLifecycleChange, onTurnChange]);

  useEffect(() => {
    return schedulePhaserPrefetch(() => import("../game/MiniGolfScene"));
  }, []);

  const handleAudioPlay = useCallback(
    (
      sound:
        | "hit"
        | "swing"
        | "bounce"
        | "bumper"
        | "water"
        | "sink"
        | "lipout"
        | "holeComplete"
        | "scorecard"
        | "victory"
        | "defeat"
    ) => {
      switch (sound) {
        case "swing":
          soundManager.play("golfSwing");
          break;
        case "hit":
          soundManager.play("golfHit");
          break;
        case "bounce":
        case "lipout":
          soundManager.play("golfWall");
          break;
        case "bumper":
          soundManager.play("golfBumper");
          break;
        case "water":
          soundManager.play("golfWater");
          break;
        case "sink":
          soundManager.play("golfSink");
          break;
        case "holeComplete":
          soundManager.play("golfHoleComplete");
          break;
        case "scorecard":
          soundManager.play("golfScorecard");
          break;
        case "victory":
          soundManager.play("golfVictory");
          break;
        case "defeat":
          soundManager.play("golfDefeat");
          break;
      }
    },
    []
  );

  const handleReturnToModes = useCallback(() => {
    haptics.tap();
    localResultRecordedRef.current = false;
    onlineResultRecordedRef.current = false;
    if (selectedMode === "online") {
      onlineRef.current.leaveRoom();
    }
    setIsShotInProgress(false);
    setSubmittedOnlineShot(null);
    setIsPaused(false);
    setLocalLiveStrokes({ orange: 0, blue: 0 });
    aimStepRef.current = "aiming";
    powerRatioRef.current = DEFAULT_POWER_RATIO;
    setAimStep("aiming");
    setPowerRatio(DEFAULT_POWER_RATIO);
    setInModeSelection(true);
    setLocalGameOverResult(null);
    setReadyKey("");
    setRemoteReadyKey("");
    setIsPopupDismissed(false);
    callbacksRef.current.onLifecycleChange?.("pre-game");
    callbacksRef.current.onTurnChange?.(null);
  }, [selectedMode]);

  const handleReturnToModesRef = useRef(handleReturnToModes);
  useEffect(() => {
    handleReturnToModesRef.current = handleReturnToModes;
  }, [handleReturnToModes]);

  const onlinePlaying = online.connectionState === "in_game" || online.connectionState === "game_over";
  const showLobby = selectedMode === "online" && !onlinePlaying;
  const showPlay = !inModeSelection && !showLobby;
  const shouldBoot = showPlay && (selectedMode !== "online" || !!online.gameState);
  // Only a new draw or retry should rebuild the scene, never a shot or a score update.
  const matchKey = selectedMode === "online" ? JSON.stringify(online.gameState?.courseOrder) : selectedMode;
  const bootKey = `${attempt}:${matchKey}`;
  const sceneReady = shouldBoot && readyKey === bootKey;
  const onlineOpponentId =
    online.room?.players.find((p) => p.playerId !== online.myPlayerId)?.playerId ?? null;
  const hasOnlineHoleProgress = Boolean(
    online.gameState &&
      (online.gameState.holeScores.orange.length > 0 ||
        online.gameState.holeScores.blue.length > 0 ||
        online.gameState.holeState.orange.strokes > 0 ||
        online.gameState.holeState.blue.strokes > 0)
  );
  const isOnlineRemoteReady =
    selectedMode !== "online" ||
    remoteReadyKey === bootKey ||
    hasOnlineHoleProgress ||
    Boolean(onlineOpponentId && online.gameState?.readyPlayers?.includes(onlineOpponentId));
  const stageReady = sceneReady && isOnlineRemoteReady;

  useEffect(() => {
    if (!shouldBoot) return;

    let isMounted = true;
    let gameInstance: Phaser.Game | null = null;

    async function initPhaser() {
      if (!containerRef.current || !isMounted) return;

      const [{ default: Phaser }, { MiniGolfScene }] = await Promise.all([
        import("phaser"), import("../game/MiniGolfScene"),
      ]);
      if (!isMounted || !containerRef.current) return;

      const config: Phaser.Types.Core.GameConfig = {
        type: Phaser.AUTO,
        parent: containerRef.current,
        width: GAME_WIDTH * RENDER_SCALE,
        height: GAME_HEIGHT * RENDER_SCALE,
        antialias: true,
        antialiasGL: true,
        roundPixels: false,
        backgroundColor: "#186747",
        transparent: false,
        scale: {
          mode: Phaser.Scale.FIT,
          autoCenter: Phaser.Scale.CENTER_BOTH,
        },
        input: {
          activePointers: 2,
        },
      };

      gameInstance = new Phaser.Game(config);
      phaserGameRef.current = gameInstance;

      gameInstance.events.once("ready", () => {
        if (!isMounted || !gameInstance) return;

        const scene = new MiniGolfScene();
        gameInstance.scene.add("MiniGolfScene", scene, true, {
          mode: selectedMode,
          botDifficulty,
          localPlayerRole: onlineRef.current.myPlayerColor ?? "orange",
          courseOrder: onlineRef.current.gameState?.courseOrder,
          holeIndex: selectedMode === "online" ? onlineRef.current.gameState?.currentHoleIndex : 0,
          callbacks: {
            onCourseReady: () => {
              if (!isMounted) return;
              setReadyKey(bootKey);
              if (selectedMode === "online") {
                onlineRef.current.sendReady();
              }
            },
            onScoreUpdate: (newScores: MiniGolfScoreCard) => {
              if (!isMounted) return;
              setLocalScores({ ...newScores });
              const currentTotal = newScores.orange.reduce((a, b) => a + b, 0);
              callbacksRef.current.onScoreUpdate?.(currentTotal);
            },
            onHoleStrokesChange: (strokes: { orange: number; blue: number }) => {
              if (!isMounted) return;
              setLocalLiveStrokes({ ...strokes });
            },
            onTurnChange: (player: MiniGolfPlayer | null) => {
              if (!isMounted) return;
              setLocalCurrentTurn(player);
              callbacksRef.current.onTurnChange?.(
                player === "orange" ? "X" : player === "blue" ? "O" : null
              );
            },
            onTurnReady: (info: MiniGolfTurnReadyInfo) => {
              if (!isMounted) return;
              const defaultAngle = computeDefaultHoleAngle(
                info.ballPosition.x,
                info.ballPosition.y,
                info.holePosition.x,
                info.holePosition.y
              );
              aimStepRef.current = "aiming";
              aimAngleRef.current = defaultAngle;
              setAngle(defaultAngle);
              powerRatioRef.current = DEFAULT_POWER_RATIO;
              setAimStep("aiming");
              setPowerRatio(DEFAULT_POWER_RATIO);
            },
            onShotMotionChange: (moving: boolean) => {
              if (!isMounted) return;
              setIsShotInProgress(moving);
              if (moving) {
                setSubmittedOnlineShot(null);
              }
            },
            onAimAngleChange: (angleRad: number) => {
              if (!isMounted) return;
              aimAngleRef.current = angleRad;
              setAngle(angleRad);
            },
            onHoleChange: (holeIdx: number, hole: { name: string; par: number }) => {
              if (!isMounted) return;
              setLocalCurrentHole(holeIdx);
              setCourse({ name: hole.name, par: hole.par });
            },
            onGameOver: (result: {
              winner: MiniGolfPlayer | "draw";
              scores: MiniGolfScoreCard;
              totalOrange: number;
              totalBlue: number;
            }) => {
              if (!isMounted) return;
              setLocalGameOverResult(result);

              if (!localResultRecordedRef.current) {
                localResultRecordedRef.current = true;
                if (selectedMode === "vs-bot") {
                  const outcome =
                    result.winner === "draw"
                      ? "draw"
                      : result.winner === "orange"
                      ? "win"
                      : "loss";
                  recordBotMatchResult("mini-golf-duel", outcome);
                }
                if (
                  selectedMode === "vs-bot" &&
                  result.scores.orange.length === TOTAL_HOLES &&
                  result.totalOrange > 0
                ) {
                  recordMiniGolfScore(result.totalOrange, TOTAL_HOLES);
                }
              }

              const sound = resultSoundGuardRef.current.claim(
                getResultSound({
                  mode: selectedMode === "online" ? "1v1" : selectedMode,
                  winner: result.winner === "draw" ? null : result.winner,
                  humanPlayer: "orange",
                })
              );
              if (sound) {
                soundManager.play(sound === "victory" ? "golfVictory" : "golfDefeat");
              }

              callbacksRef.current.onGameOver({
                winner:
                  result.winner === "draw"
                    ? "draw"
                    : result.winner === "orange"
                    ? "Orange"
                    : "Blue",
                score: result.winner === "orange" ? result.totalOrange : result.totalBlue,
                details: {
                  game: "mini-golf-duel",
                  mode: selectedMode,
                  difficulty: botDifficulty,
                  scores: result.scores,
                },
              });
            },
            onShotIntent: (shot: { aim: { x: number; y: number }; power: number }) => {
              if (selectedMode === "online") {
                onlineRef.current.takeShot(shot.aim, shot.power);
              }
            },
            onAudioPlay: handleAudioPlay,
          },
        });

        sceneRef.current = scene;

        callbacksRef.current.onReady({
          pause: () => {
            setIsPaused(true);
            scene.setPausedState(true);
          },
          resume: () => {
            setIsPaused(false);
            scene.setPausedState(false);
          },
          restart: () => {
            setIsPaused(false);
            scene.setPausedState(false);
            setIsShotInProgress(false);
            setSubmittedOnlineShot(null);
            aimStepRef.current = "aiming";
            powerRatioRef.current = DEFAULT_POWER_RATIO;
            setAimStep("aiming");
            setPowerRatio(DEFAULT_POWER_RATIO);

            if (selectedMode === "online") {
              onlineResultRecordedRef.current = false;
              onlineRef.current.requestRematch();
            } else {
              localResultRecordedRef.current = false;
              scene.restartMatch();
              setLocalScores({ orange: [], blue: [] });
              setLocalLiveStrokes({ orange: 0, blue: 0 });
              setLocalGameOverResult(null);
              setIsPopupDismissed(false);
            }
          },
          returnToModes: () => handleReturnToModesRef.current(),
        });

        callbacksRef.current.onLifecycleChange?.("playing");
      });
    }

    void initPhaser().catch(error => {
      if (!isMounted) return;
      console.error("Could not start Mini Golf Duel", error);
      setLoadFailed(true);
    });
    const stopObservingResize = observePhaserResize(
      containerRef.current,
      () => phaserGameRef.current
    );

    return () => {
      isMounted = false;
      stopObservingResize();
      if (gameInstance) {
        gameInstance.destroy(true);
        phaserGameRef.current = null;
        sceneRef.current = null;
      }
    };
  }, [shouldBoot, bootKey, selectedMode, botDifficulty, handleAudioPlay]);

  // Synchronize remote authoritative shots & device ready notifications in online mode
  useEffect(() => {
    if (selectedMode !== "online") return;

    online.setOnRemoteReady((playerId) => {
      if (playerId !== onlineRef.current.myPlayerId) {
        setRemoteReadyKey(bootKey);
      }
    });

    online.setOnRemoteShot((shotData) => {
      sceneRef.current?.playAuthoritativeShot(
        shotData.playerRole,
        shotData.trajectory,
        shotData.events,
        shotData.finalPosition,
        shotData.sunk,
        shotData.waterHazard,
        undefined,
        shotData.initialTimeMs
      );
    });

    return () => {
      online.setOnRemoteReady(null);
    };
  }, [selectedMode, online, bootKey]);

  // Synchronize scene with authoritative server state
  useEffect(() => {
    if (selectedMode !== "online" || !online.gameState) return;

    const gs = online.gameState;
    const activeRoleState = gs.holeState[gs.currentPlayer];
    const turnSignature = `${gs.currentHoleIndex}:${gs.currentPlayer}:${activeRoleState.strokes}:${gs.status}`;

    sceneRef.current?.setLocalPlayerRole(online.myPlayerColor);
    sceneRef.current?.syncAuthoritativeState(
      gs.currentHoleIndex,
      gs.currentPlayer,
      gs.holeState.orange.ballPosition,
      gs.holeState.blue.ballPosition,
      gs.holeState.orange.finished,
      gs.holeState.blue.finished,
      turnSignature,
      gs.holeElapsedMs,
      online.gameStateReceivedAtMs
    );
  }, [sceneReady, selectedMode, online.gameState, online.myPlayerColor, online.gameStateReceivedAtMs]);

  // Keep Phaser scene paused state in sync with React pause state
  useEffect(() => {
    if (inModeSelection) return;
    const effectivePaused =
      isPaused || (selectedMode === "online" && online.isMatchPaused);
    sceneRef.current?.setPausedState(effectivePaused);
  }, [sceneReady, inModeSelection, isPaused, selectedMode, online.isMatchPaused]);

  // Handle online game over events and sounds
  useEffect(() => {
    if (selectedMode !== "online" || !online.gameState) return;

    const gs = online.gameState;
    if (gs.status === "in_progress") {
      onlineResultRecordedRef.current = false;
      return;
    }

    if (gs.status === "won" || gs.status === "draw") {
      if (!onlineResultRecordedRef.current) {
        onlineResultRecordedRef.current = true;
        const myColor = online.myPlayerColor;
        if (
          myColor &&
          gs.resultReason !== "disconnect_forfeit" &&
          gs.holeScores[myColor].length === TOTAL_HOLES
        ) {
          const myTotal = gs.holeScores[myColor].reduce((a, b) => a + b, 0);
          if (myTotal > 0) {
            recordMiniGolfScore(myTotal, TOTAL_HOLES);
          }
        }
      }

      const orangeTotal = gs.holeScores.orange.reduce((a, b) => a + b, 0);
      const blueTotal = gs.holeScores.blue.reduce((a, b) => a + b, 0);

      const sound = onlineResultSoundGuardRef.current.claim(
        getResultSound({
          mode: "1v1",
          winner:
            gs.winner === "draw"
              ? null
              : gs.winner === online.myPlayerColor
              ? "orange"
              : "blue",
          humanPlayer: "orange",
        })
      );
      if (sound) {
        soundManager.play(sound === "victory" ? "golfVictory" : "golfDefeat");
      }

      callbacksRef.current.onGameOver({
        winner:
          gs.winner === "draw"
            ? "draw"
            : gs.winner === "orange"
            ? "Orange"
            : "Blue",
        score: gs.winner === "orange" ? orangeTotal : blueTotal,
        details: {
          game: "mini-golf-duel",
          mode: "online",
          scores: gs.holeScores,
        },
      });
    }
  }, [selectedMode, online.gameState, online.myPlayerColor]);

  const handleModeSelect = (modeId: string, configValue?: string) => {
    setReadyKey("");
    setLoadFailed(false);
    localResultRecordedRef.current = false;
    onlineResultRecordedRef.current = false;
    setIsShotInProgress(false);
    setSubmittedOnlineShot(null);
    setIsPaused(false);
    aimStepRef.current = "aiming";
    powerRatioRef.current = DEFAULT_POWER_RATIO;
    setAimStep("aiming");
    setPowerRatio(DEFAULT_POWER_RATIO);

    if (modeId === "1v1") {
      setSelectedMode("1v1");
      setInModeSelection(false);
    } else if (modeId === "bot") {
      setSelectedMode("vs-bot");
      setBotDifficulty((configValue as BotDifficulty) || "medium");
      setInModeSelection(false);
    } else if (modeId === "online") {
      setSelectedMode("online");
      setInModeSelection(false);
    }
  };

  const handleRematch = () => {
    localResultRecordedRef.current = false;
    onlineResultRecordedRef.current = false;
    setIsPopupDismissed(false);
    setLocalGameOverResult(null);
    setIsShotInProgress(false);
    setSubmittedOnlineShot(null);
    setIsPaused(false);
    aimStepRef.current = "aiming";
    powerRatioRef.current = DEFAULT_POWER_RATIO;
    setAimStep("aiming");
    setPowerRatio(DEFAULT_POWER_RATIO);

    if (selectedMode === "online") {
      online.requestRematch();
    } else {
      setLocalScores({ orange: [], blue: [] });
      sceneRef.current?.restartMatch();
    }
  };

  const updateAimAngleState = useCallback((nextAngle: number) => {
    aimAngleRef.current = nextAngle;
    setAngle(nextAngle);
    sceneRef.current?.setAimAngle(nextAngle);
  }, []);

  const nudgeCurrentAngle = useCallback(
    (deltaDeg: number) => {
      const nextAngle = nudgeAngle(aimAngleRef.current, deltaDeg);
      updateAimAngleState(nextAngle);
    },
    [updateAimAngleState]
  );

  const lockCurrentAim = useCallback(() => {
    aimStepRef.current = "power";
    setAimStep("power");
    sceneRef.current?.setAimStep("power");
  }, []);

  const unlockCurrentAim = useCallback(() => {
    aimStepRef.current = "aiming";
    setAimStep("aiming");
    sceneRef.current?.setAimStep("aiming");
  }, []);

  const updatePowerState = useCallback((nextRatio: number) => {
    const clamped = clampPowerRatio(nextRatio);
    powerRatioRef.current = clamped;
    setPowerRatio(clamped);
    sceneRef.current?.setPowerRatio(clamped);
  }, []);

  const stepCurrentPower = useCallback(
    (delta: number) => {
      const prevThreshold = getPowerThresholdIndex(powerRatioRef.current);
      const nextRatio = clampPowerRatio(powerRatioRef.current + delta);
      const nextThreshold = getPowerThresholdIndex(nextRatio);
      if (nextThreshold !== prevThreshold) {
        haptics.tap();
      }
      updatePowerState(nextRatio);
    },
    [updatePowerState]
  );

  const fireCurrentShot = useCallback(() => {
    const fired = sceneRef.current?.fireCurrentShot(
      aimAngleRef.current,
      powerRatioRef.current
    );
    const gs = onlineRef.current.gameState;
    if (fired && selectedMode === "online" && gs) {
      const activeRoleState = gs.holeState[gs.currentPlayer];
      setSubmittedOnlineShot({
        turnKey: `${gs.currentHoleIndex}:${gs.currentPlayer}:${activeRoleState.strokes}:${gs.status}`,
        errorBaseline: onlineRef.current.errorMessage ?? null,
      });
    }
  }, [selectedMode]);

  const isOnlineActive = selectedMode === "online" && Boolean(online.gameState);

  const currentOnlineTurnKey = isOnlineActive
    ? `${online.gameState!.currentHoleIndex}:${online.gameState!.currentPlayer}:${online.gameState!.holeState[online.gameState!.currentPlayer].strokes}:${online.gameState!.status}`
    : null;

  const isSubmittingOnlineShot = Boolean(
    selectedMode === "online" &&
      submittedOnlineShot &&
      submittedOnlineShot.turnKey === currentOnlineTurnKey &&
      (online.errorMessage ?? null) === submittedOnlineShot.errorBaseline &&
      !isShotInProgress
  );

  const currentHole = localCurrentHole;
  const holeCount = isOnlineActive ? online.gameState!.courseOrder?.length ?? 3 : TOTAL_HOLES;

  const currentTurn = isOnlineActive
    ? online.gameState!.currentPlayer
    : localCurrentTurn;

  const scores = isOnlineActive
    ? online.gameState!.holeScores
    : localScores;

  const liveStrokes = isOnlineActive
    ? {
        orange: online.gameState!.holeState.orange.strokes,
        blue: online.gameState!.holeState.blue.strokes,
      }
    : localLiveStrokes;

  const gameOverResult =
    isOnlineActive &&
    (online.gameState!.status === "won" || online.gameState!.status === "draw")
      ? {
          winner: online.gameState!.winner ?? ("draw" as const),
          totalOrange: online.gameState!.holeScores.orange.reduce((a, b) => a + b, 0),
          totalBlue: online.gameState!.holeScores.blue.reduce((a, b) => a + b, 0),
          scores: online.gameState!.holeScores,
        }
      : localGameOverResult;

  const effectiveTurnAccent =
    inModeSelection ||
    gameOverResult !== null ||
    (selectedMode === "online" && online.connectionState !== "in_game")
      ? null
      : currentTurn === "orange"
      ? "X"
      : currentTurn === "blue"
      ? "O"
      : null;

  useEffect(() => {
    callbacksRef.current.onTurnChange?.(effectiveTurnAccent);
  }, [effectiveTurnAccent]);

  useEffect(() => {
    return () => {
      callbacksRef.current.onTurnChange?.(null);
    };
  }, []);

  const canLocalPlayerControl = Boolean(
    stageReady &&
      !isPaused &&
      gameOverResult === null &&
      !isShotInProgress &&
      !isSubmittingOnlineShot &&
      currentTurn !== null &&
      (selectedMode === "1v1" ||
        (selectedMode === "vs-bot" && currentTurn === "orange") ||
        (selectedMode === "online" &&
          online.connectionState === "in_game" &&
          !online.isMatchPaused &&
          online.isMyTurn))
  );

  const dockStatusText = isPaused || (selectedMode === "online" && online.isMatchPaused)
    ? "Game paused"
    : scores.orange.length > currentHole ? "Hole complete!"
    : isShotInProgress || isSubmittingOnlineShot
    ? "Ball rolling..."
    : selectedMode === "vs-bot" && currentTurn === "blue"
    ? "Bot is aiming..."
    : selectedMode === "online" && !online.isMyTurn
    ? "Waiting for opponent..."
    : "Ready...";

  // Desktop keyboard support for aiming (A/D or Arrows, Shift precision) & power bar
  useEffect(() => {
    if (!canLocalPlayerControl) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return;
      }

      if (aimStepRef.current === "aiming") {
        if (event.key === "ArrowLeft" || event.key === "a" || event.key === "A") {
          event.preventDefault();
          nudgeCurrentAngle(event.shiftKey ? -0.5 : -2);
        } else if (event.key === "ArrowRight" || event.key === "d" || event.key === "D") {
          event.preventDefault();
          nudgeCurrentAngle(event.shiftKey ? 0.5 : 2);
        } else if (event.key === "Enter" || event.key === " ") {
          if (event.repeat || target instanceof HTMLButtonElement) return;
          event.preventDefault();
          soundManager.play("buttonClick");
          haptics.tap();
          lockCurrentAim();
        }
      } else {
        if (event.key === "ArrowLeft" || event.key === "a" || event.key === "A") {
          event.preventDefault();
          stepCurrentPower(event.shiftKey ? -0.01 : -0.05);
        } else if (event.key === "ArrowRight" || event.key === "d" || event.key === "D") {
          event.preventDefault();
          stepCurrentPower(event.shiftKey ? 0.01 : 0.05);
        } else if (event.key === "Escape") {
          event.preventDefault();
          soundManager.play("buttonClick");
          haptics.tap();
          unlockCurrentAim();
        } else if (event.key === "Enter" || event.key === " ") {
          if (event.repeat || target instanceof HTMLButtonElement) return;
          event.preventDefault();
          if (powerRatioRef.current >= 0.85) {
            haptics.impact();
          } else {
            haptics.place();
          }
          fireCurrentShot();
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    canLocalPlayerControl,
    fireCurrentShot,
    lockCurrentAim,
    nudgeCurrentAngle,
    stepCurrentPower,
    unlockCurrentAim,
  ]);

  const completedHoleCount = scores.orange.length;
  const orangeTotalStrokes =
    scores.orange.reduce((a, b) => a + b, 0) +
    (completedHoleCount > currentHole ? 0 : liveStrokes.orange);
  const blueTotalStrokes =
    scores.blue.reduce((a, b) => a + b, 0) +
    (completedHoleCount > currentHole ? 0 : liveStrokes.blue);

  const playerNames = {
    orange: selectedMode === "vs-bot" || (isOnlineActive && online.myPlayerColor === "orange") ? "You" : "Orange",
    blue: selectedMode === "vs-bot" ? "Bot" : isOnlineActive && online.myPlayerColor === "blue" ? "You" : "Blue",
  };

  if (inModeSelection) {
    return (
      <div className="absolute inset-0 flex flex-col items-center overflow-y-auto p-3 sm:p-4 select-none">
        <GameModeSelector
          className="my-auto shrink-0"
          gameTitle="Mini Golf Duel"
          modes={MINI_GOLF_MODES}
          onSelectMode={handleModeSelect}
          onSelectConfiguredMode={handleModeSelect}
          onScreenChange={(screen) =>
            onLifecycleChange?.(screen === "config" ? "configuration" : "pre-game")
          }
          footer={
            <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-2 text-xs text-[#6b665f]">
              <p className="w-full text-center font-semibold text-[#1c1917]">
                Fewest strokes across 9 random holes wins.
              </p>
              <span className="flex items-center gap-1.5 font-medium">
                <span className="h-2 w-2 rounded-full bg-[#e0530a]" />
                Orange (Player 1)
              </span>
              <span>vs</span>
              <span className="flex items-center gap-1.5 font-medium">
                <span className="h-2 w-2 rounded-full bg-[#2563eb]" />
                Blue (Player 2)
              </span>
            </div>
          }
        />
      </div>
    );
  }

  if (showLobby) {
    return (
      <OnlineMatchLobby
        gameTitle="Mini Golf Duel"
        connectionState={online.connectionState}
        room={online.room}
        errorMessage={online.errorMessage}
        onCreateRoom={() => online.createRoom()}
        onJoinRoom={(code) => online.joinRoom(code)}
        onLeaveRoom={handleReturnToModes}
        onReturnToModes={handleReturnToModes}
      />
    );
  }

  return (
    <div className="mini-golf-game">
      <div className="mini-golf-valley" aria-hidden="true" />
      <div className="mini-golf-match">
        <div className="mini-golf-board" inert={!stageReady}>
          <AspectRatioStage
            aspectRatio={GAME_WIDTH / GAME_HEIGHT}
            frameClassName="mini-golf-frame"
            onStageResize={() => phaserGameRef.current?.scale.refresh()}
          >
            <div ref={containerRef} className="w-full h-full touch-none" />
          </AspectRatioStage>
        </div>
        <div className="mini-golf-panel" inert={!stageReady}>
          <div className="mini-golf-hud">
            <div className="mini-golf-heading">
              <div key={currentHole} className="mini-golf-course">
                <span>Hole {currentHole + 1} / {holeCount} <i /> Par {course.par}</span>
                <h2>{course.name}</h2>
              </div>
              <button type="button" onClick={handleReturnToModes} aria-label="Change Mode">Modes</button>
            </div>
            <div className="mini-golf-progress" aria-hidden="true">
              {Array.from({ length: holeCount }, (_, i) => (
                <i key={i} data-state={i < completedHoleCount ? "done" : i === currentHole ? "now" : ""} />
              ))}
            </div>
            <div className="mini-golf-scores">
              {(["orange", "blue"] as const).map(player => (
                <div key={player} data-color={player} data-active={currentTurn === player && !gameOverResult}
                  aria-label={`${playerNames[player]} · ${liveStrokes[player]} strokes this hole`}>
                  <i />
                  <span>{playerNames[player]}<small>{liveStrokes[player]} this hole</small></span>
                  <strong>{player === "orange" ? orangeTotalStrokes : blueTotalStrokes}</strong>
                </div>
              ))}
            </div>
          </div>
          <div className="mini-golf-card">
            <h3>Scorecard</h3>
            <div style={{ gridTemplateColumns: `repeat(${holeCount},1fr)` }}>
              {Array.from({ length: holeCount }, (_, i) => (
                <div key={i} data-current={currentHole === i}>
                  <small>{i + 1}</small>
                  {(["orange", "blue"] as const).map(player => (
                    <b key={player} data-color={player}>
                      {scores[player][i] ?? (i === currentHole ? liveStrokes[player] : "–")}
                    </b>
                  ))}
                </div>
              ))}
            </div>
          </div>
          {gameOverResult && isPopupDismissed ? (
            <button className="mini-golf-replay" onClick={handleRematch}>Rematch</button>
          ) : (
            <MiniGolfControlDock
              canControl={canLocalPlayerControl}
              aimStep={aimStep}
              angle={angle}
              powerRatio={powerRatio}
              activeTurn={currentTurn}
              statusText={selectedMode === "online" && online.isMatchPaused
                ? `Reconnecting · ${online.remainingGraceSeconds}s left` : dockStatusText}
              disabled={isPaused}
              onNudgeAngle={nudgeCurrentAngle}
              onLockAim={lockCurrentAim}
              onUnlockAim={unlockCurrentAim}
              onPowerChange={updatePowerState}
              onShoot={fireCurrentShot}
            />
          )}
        </div>
        {!stageReady && (
          <GolfLoading
            statusText={
              sceneReady && !isOnlineRemoteReady
                ? "Waiting for opponent to load course…"
                : "Loading course…"
            }
            onRetry={loadFailed ? () => {
              setLoadFailed(false);
              setAttempt(n => n + 1);
            } : undefined}
          />
        )}
      </div>

      {gameOverResult && !isShotInProgress && !isPopupDismissed && (
        <GameResultPopup
          resultText={
            gameOverResult.winner === "draw"
              ? "Match Drawn!"
              : selectedMode === "online"
              ? online.isWinner
                ? "Tournament Champion!"
                : "Defeat"
              : `${gameOverResult.winner === "orange" ? "Orange" : "Blue"} Wins the Duel!`
          }
          accentColor={
            gameOverResult.winner === "orange"
              ? "#e0530a"
              : gameOverResult.winner === "blue"
              ? "#2563eb"
              : null
          }
          summary={<strong className="mini-golf-result">
            {playerNames.orange} {gameOverResult.totalOrange} · {playerNames.blue} {gameOverResult.totalBlue}
          </strong>}
          playAgainText="Rematch"
          onPlayAgain={handleRematch}
          onClose={() => setIsPopupDismissed(true)}
        />
      )}
    </div>
  );
}
