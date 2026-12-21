"use client";

import { useEffect, useRef, useState, useCallback, useSyncExternalStore } from "react";
import type { GameHostProps, IGameController } from "@/games/common/types";
import { GameModeSelector, type GameModeOption } from "@/components/game-ui/GameModeSelector";
import { GameResultPopup } from "@/components/game-ui/GameResultPopup";
import { GameLoadingScreen } from "@/components/game-ui/GameLoadingScreen";
import { soundManager } from "@/platform/audio";
import { AspectRatioStage } from "@/components/game-host/AspectRatioStage";
import { GAME_WIDTH, GAME_HEIGHT, RENDER_SCALE, WINNING_SCORE } from "../config/constants";
import { TactileSurface } from "@/components/game-ui/tactile/TactileSurface";
import { haptics } from "@/platform/haptics/haptics";
import { schedulePhaserPrefetch } from "@/games/common/phaserPreload";
import type {
  KnifeLevelInfo,
  KnifeThrowerInventory,
  KnifeThrowerScore,
  PlayerRole,
} from "../game/types";
import { recordBotMatchResult } from "@/platform/storage/gameStatsStore";

const subscribeSound = (listener: () => void) => soundManager.subscribe(listener);
const getSoundEnabledSnapshot = () => !soundManager.isMuted();
const getSoundEnabledServerSnapshot = () => true;

function MiniKnifeIcon({ active, color }: { active: boolean; color: "orange" | "blue" }) {
  const guardColor = color === "orange" ? "#e0530a" : "#2563eb";
  const tipDown = color === "blue";

  return (
    <svg
      className={`w-2 h-3.5 shrink-0 transition-all duration-200 ease-[cubic-bezier(0.34,1.56,0.64,1)] ${
        active ? "opacity-100 scale-100" : "opacity-20 scale-75"
      } ${tipDown ? "rotate-180" : ""}`}
      viewBox="0 0 12 22"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M6 1L9 5.5V14H3V5.5L6 1Z"
        fill={active ? "#f1f5f9" : "#d6d3d1"}
        stroke="#1c1917"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
      <rect
        x="1.5"
        y="13.5"
        width="9"
        height="2.6"
        rx="1.2"
        fill={active ? guardColor : "#a8a29e"}
        stroke="#1c1917"
        strokeWidth="1.1"
      />
      <rect
        x="4.2"
        y="16"
        width="3.6"
        height="5"
        rx="1"
        fill={active ? "#334155" : "#d6d3d1"}
        stroke="#1c1917"
        strokeWidth="1.1"
      />
    </svg>
  );
}

const KNIFE_THROWER_MODES: GameModeOption[] = [
  {
    id: "1v1",
    label: "Local 1v1",
  },
  {
    id: "bot",
    label: "You vs Bot",
    config: {
      title: "Select Difficulty",
      subtitle: "Bot reaction speed and precision",
      values: ["easy", "medium", "hard"],
      defaultValue: "medium",
      startLabel: "Start Duel",
    },
  },
];

const PLAYER_COLOR_FOOTER = (
  <div className="flex items-center justify-center gap-3 text-xs text-[#6b665f]">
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

type KnifeThrowerMode = "1v1" | "bot";
type DifficultyTier = "easy" | "medium" | "hard";

export default function KnifeThrowerGame({
  onGameOver,
  onScoreUpdate,
  onReady,
  onLifecycleChange,
}: GameHostProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const phaserGameRef = useRef<Phaser.Game | null>(null);
  const sceneRef = useRef<import("../game/KnifeThrowerScene").KnifeThrowerScene | null>(null);
  const botResultRecordedRef = useRef<boolean>(false);

  // Strict pre-game hidden state: Phaser is NEVER initialized until a mode is chosen
  const [inModeSelection, setInModeSelection] = useState<boolean>(true);
  const [selectedMode, setSelectedMode] = useState<KnifeThrowerMode>("1v1");
  const [difficulty, setDifficulty] = useState<DifficultyTier>("medium");
  const [isPopupDismissed, setIsPopupDismissed] = useState<boolean>(false);
  const [isSceneReady, setIsSceneReady] = useState<boolean>(false);
  const [loadFailed, setLoadFailed] = useState<boolean>(false);
  const [bootAttempt, setBootAttempt] = useState<number>(0);

  // Live HUD state
  const [scores, setScores] = useState<KnifeThrowerScore>({ orange: 0, blue: 0 });
  const prevScoresRef = useRef<KnifeThrowerScore>({ orange: 0, blue: 0 });
  const [scorePop, setScorePop] = useState<{ orange: number; blue: number }>({
    orange: 0,
    blue: 0,
  });
  const [inventories, setInventories] = useState<KnifeThrowerInventory>({ orange: 7, blue: 7 });
  const [maxKnives, setMaxKnives] = useState<number>(7);
  const [currentSet, setCurrentSet] = useState<number>(0);
  const [levelInfo, setLevelInfo] = useState<KnifeLevelInfo | null>(null);
  const [levelPopSeq, setLevelPopSeq] = useState<number>(0);
  const [hasThrown, setHasThrown] = useState<boolean>(false);
  const [gameOverResult, setGameOverResult] = useState<{
    winner: PlayerRole;
    score: KnifeThrowerScore;
  } | null>(null);

  const soundEnabled = useSyncExternalStore(
    subscribeSound,
    getSoundEnabledSnapshot,
    getSoundEnabledServerSnapshot
  );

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
  }, [onLifecycleChange]);

  useEffect(() => {
    return schedulePhaserPrefetch(() => import("../game/KnifeThrowerScene"));
  }, []);

  // Mode Selection Handlers
  const handleSelectMode = useCallback((modeId: string) => {
    soundManager.play("buttonClick");
    botResultRecordedRef.current = false;
    setSelectedMode(modeId as KnifeThrowerMode);
    setDifficulty("medium");
    setIsSceneReady(false);
    setLoadFailed(false);
    setInModeSelection(false);
  }, []);

  const handleSelectConfiguredMode = useCallback(
    (modeId: string, configValue: string) => {
      soundManager.play("buttonClick");
      botResultRecordedRef.current = false;
      setSelectedMode(modeId as KnifeThrowerMode);
      setDifficulty(configValue as DifficultyTier);
      setIsSceneReady(false);
      setLoadFailed(false);
      setInModeSelection(false);
    },
    []
  );

  const handleBackToModeSelect = useCallback(() => {
    soundManager.play("buttonClick");
    botResultRecordedRef.current = false;
    if (phaserGameRef.current) {
      phaserGameRef.current.destroy(true);
      phaserGameRef.current = null;
    }
    sceneRef.current = null;
    setInModeSelection(true);
    setIsSceneReady(false);
    setLoadFailed(false);
    setIsPopupDismissed(false);
    setGameOverResult(null);
    prevScoresRef.current = { orange: 0, blue: 0 };
    setScores({ orange: 0, blue: 0 });
    setScorePop({ orange: 0, blue: 0 });
    setMaxKnives(7);
    setCurrentSet(0);
    setLevelInfo(null);
    setLevelPopSeq(0);
    setHasThrown(false);
    callbacksRef.current.onLifecycleChange?.("pre-game");
  }, []);

  // Restart Handler
  const handleRestart = useCallback(() => {
    soundManager.play("buttonClick");
    botResultRecordedRef.current = false;
    setIsPopupDismissed(false);
    setGameOverResult(null);
    prevScoresRef.current = { orange: 0, blue: 0 };
    setScores({ orange: 0, blue: 0 });
    setScorePop({ orange: 0, blue: 0 });
    setMaxKnives(7);
    setCurrentSet(0);
    setLevelInfo(null);
    setLevelPopSeq(0);
    setHasThrown(false);
    sceneRef.current?.restartGame(selectedMode, difficulty);
    callbacksRef.current.onLifecycleChange?.("playing");
    callbacksRef.current.onScoreUpdate?.(0);
  }, [difficulty, selectedMode]);

  const handleRestartRef = useRef(handleRestart);
  const handleBackToModeSelectRef = useRef(handleBackToModeSelect);
  useEffect(() => {
    handleRestartRef.current = handleRestart;
    handleBackToModeSelectRef.current = handleBackToModeSelect;
  });

  // Phaser Initialization when mode selection completes
  useEffect(() => {
    if (inModeSelection) return;

    let isMounted = true;
    let gameInstance: Phaser.Game | null = null;

    async function initPhaser() {
      if (!containerRef.current || !isMounted) return;

      try {
        const [{ default: Phaser }, { KnifeThrowerScene }] = await Promise.all([
          import("phaser"),
          import("../game/KnifeThrowerScene"),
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
          render: {
            antialias: true,
            antialiasGL: true,
            mipmapFilter: "LINEAR_MIPMAP_LINEAR",
          },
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

          const onScoreChangeHandler = (newScores: KnifeThrowerScore) => {
            if (!isMounted) return;
            const prev = prevScoresRef.current;
            if (newScores.orange > prev.orange) {
              setScorePop((p) => ({ ...p, orange: p.orange + 1 }));
            }
            if (newScores.blue > prev.blue) {
              setScorePop((p) => ({ ...p, blue: p.blue + 1 }));
            }
            prevScoresRef.current = { ...newScores };
            setScores({ ...newScores });
            callbacksRef.current.onScoreUpdate?.(newScores.orange);
          };

          const onInventoryChangeHandler = (
            newInventories: KnifeThrowerInventory,
            max?: number
          ) => {
            if (!isMounted) return;
            setInventories({ ...newInventories });
            if (typeof max === "number" && max > 0) {
              setMaxKnives(max);
            } else {
              setHasThrown(true);
            }
          };

          const onSetChangeHandler = (setIndex: number, info?: KnifeLevelInfo) => {
            if (!isMounted) return;
            setCurrentSet(setIndex);
            if (info) {
              setLevelInfo(info);
              setLevelPopSeq((n) => n + 1);
            }
          };

          const onGameOverHandler = (result: {
            winner: PlayerRole;
            score: KnifeThrowerScore;
          }) => {
            if (!isMounted) return;
            if (selectedMode === "bot" && !botResultRecordedRef.current) {
              botResultRecordedRef.current = true;
              recordBotMatchResult(
                "knife-thrower",
                result.winner === "orange" ? "win" : "loss"
              );
            }
            setGameOverResult(result);
            callbacksRef.current.onGameOver({
              winner: result.winner === "orange" ? "Orange" : "Blue",
              score: result.winner === "orange" ? result.score.orange : result.score.blue,
              details: {
                game: "knife-thrower",
                mode: selectedMode,
                difficulty,
                scores: result.score,
              },
            });
          };

          const scene = gameInstance.scene.add(
            "KnifeThrowerScene",
            KnifeThrowerScene,
            true,
            {
              mode: selectedMode,
              difficulty,
              callbacks: {
                onScoreChange: onScoreChangeHandler,
                onKnifeInventoryChange: onInventoryChangeHandler,
                onSetChange: onSetChangeHandler,
                onGameOver: onGameOverHandler,
                onLifecycleChange: (status: "playing" | "finished") => {
                  callbacksRef.current.onLifecycleChange?.(status);
                },
                onSceneReady: () => {
                  if (!isMounted) return;
                  setIsSceneReady(true);
                },
              },
            }
          ) as import("../game/KnifeThrowerScene").KnifeThrowerScene;

          sceneRef.current = scene;

          const controller: IGameController = {
            restart: () => handleRestartRef.current(),
            returnToModes: () => handleBackToModeSelectRef.current(),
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
        console.error("Could not start Knife Thrower", err);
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
        phaserGameRef.current = null;
      }
      sceneRef.current = null;
    };
  }, [inModeSelection, selectedMode, difficulty, bootAttempt]);

  const tierDotClass =
    levelInfo?.tier === "hard"
      ? "bg-rose-500"
      : levelInfo?.tier === "medium"
      ? "bg-amber-500"
      : "bg-emerald-500";

  const bluePopClass =
    scorePop.blue === 0 ? "" : scorePop.blue % 2 === 1 ? "kt-pop-a" : "kt-pop-b";
  const orangePopClass =
    scorePop.orange === 0 ? "" : scorePop.orange % 2 === 1 ? "kt-pop-a" : "kt-pop-b";
  const levelPopClass =
    levelPopSeq === 0 ? "" : levelPopSeq % 2 === 1 ? "kt-pop-a" : "kt-pop-b";

  return (
    <div className="relative w-full h-full flex flex-col items-center justify-center select-none overflow-hidden bg-[#f4f1ea] p-0.5 sm:p-2">
      {/* Subtle Studio Ambient Dual-Player Glows */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
        <div className="absolute -top-24 left-1/2 -translate-x-1/2 w-[460px] h-[240px] rounded-full bg-blue-500/[0.08] blur-[90px]" />
        <div className="absolute -bottom-24 left-1/2 -translate-x-1/2 w-[460px] h-[240px] rounded-full bg-orange-500/[0.08] blur-[90px]" />
      </div>

      {/* 1. Mode Selection Screen */}
      {inModeSelection && (
        <GameModeSelector
          gameTitle="Knife Thrower"
          modes={KNIFE_THROWER_MODES}
          onSelectMode={handleSelectMode}
          onSelectConfiguredMode={handleSelectConfiguredMode}
          onScreenChange={(screen) =>
            callbacksRef.current.onLifecycleChange?.(
              screen === "config" ? "configuration" : "pre-game"
            )
          }
          footer={PLAYER_COLOR_FOOTER}
        />
      )}

      {/* 2. Active Game HUD & High-DPI Canvas Stage */}
      {!inModeSelection && (
        <AspectRatioStage
          aspectRatio={GAME_WIDTH / GAME_HEIGHT}
          frameClassName="ttt-board-frame rounded-2xl overflow-hidden bg-[#faf9f6] shadow-[0_14px_40px_rgba(28,25,23,0.12)]"
          borderOverlayClassName="border border-[#e2ddd2] ring-1 ring-black/[0.04]"
          onStageResize={() => {
            phaserGameRef.current?.scale.refresh();
          }}
        >
          {/* Top Player HUD (Blue / Top) */}
          <div className="absolute top-2 left-2.5 right-2.5 z-20 flex items-center justify-between gap-1 pointer-events-none">
            {/* Blue Inventory & Player Pill */}
            <div className="flex items-center gap-1.5 px-2 py-1 rounded-full bg-white/92 border border-[#e2ddd2] shadow-xs backdrop-blur-md">
              <span className="flex items-center gap-1 text-[10px] font-bold text-[#2563eb] uppercase tracking-wide">
                <span className="w-2 h-2 rounded-full bg-[#2563eb] shadow-[0_0_6px_rgba(37,99,235,0.45)]" />
                {selectedMode === "bot" ? "Bot" : "P2"}
              </span>
              <div className="h-3 w-px bg-[#e6e3dc]" />
              <div className="flex items-center gap-0.5">
                {Array.from({ length: maxKnives }).map((_, i) => (
                  <MiniKnifeIcon key={i} active={i < inventories.blue} color="blue" />
                ))}
              </div>
            </div>

            {/* Center: Level Progression Badge */}
            <div
              className={`flex items-center gap-1 px-2 py-1 rounded-full bg-white/92 border border-[#e2ddd2] shadow-xs backdrop-blur-md text-[10px] font-semibold text-[#44403c] tracking-tight min-w-0 max-w-[110px] sm:max-w-[168px] truncate ${levelPopClass}`}
              title={levelInfo ? `Level ${levelInfo.id}: ${levelInfo.name}` : undefined}
            >
              {levelInfo && (
                <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${tierDotClass}`} />
              )}
              <span className="truncate">
                {levelInfo
                  ? `Lv ${levelInfo.id} · ${levelInfo.name}`
                  : selectedMode === "bot"
                  ? `Lv ${currentSet + 1} · ${difficulty.toUpperCase()}`
                  : `Lv ${currentSet + 1}`}
              </span>
            </div>

            {/* Blue Score Pips + Sound & Mode Buttons */}
            <div className="flex items-center gap-1">
              <div
                className={`flex items-center gap-1.5 px-2 py-1 rounded-full bg-white/92 border border-[#bfdbfe] shadow-xs backdrop-blur-md ${bluePopClass}`}
              >
                <div className="hidden xs:flex items-center gap-0.5" aria-hidden="true">
                  {Array.from({ length: WINNING_SCORE }).map((_, idx) => (
                    <span
                      key={idx}
                      className={`w-1.5 h-1.5 rounded-full transition-all duration-200 ${
                        idx < scores.blue
                          ? "bg-[#2563eb] scale-110 shadow-[0_0_6px_rgba(37,99,235,0.65)]"
                          : "bg-[#e7e5e4]"
                      }`}
                    />
                  ))}
                </div>
                <span className="text-[11px] font-extrabold text-[#1d4ed8] font-mono leading-none tabular-nums">
                  {scores.blue}
                </span>
              </div>

              <TactileSurface
                as="button"
                type="button"
                onClick={() => {
                  soundManager.toggleMute();
                }}
                className="tactile-btn pointer-events-auto w-6 h-6 sm:w-7 sm:h-7 grid place-items-center rounded-full bg-white/92 hover:bg-white active:bg-[#f5f5f4] border border-[#e2ddd2] text-[#57534e] hover:text-[#1c1917] cursor-pointer"
                aria-label={soundEnabled ? "Mute audio" : "Unmute audio"}
                title={soundEnabled ? "Mute audio" : "Unmute audio"}
              >
                {soundEnabled ? (
                  <svg className="w-3 h-3 sm:w-3.5 sm:h-3.5 relative z-10" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M11 5L6 9H2v6h4l5 4V5zM15.54 8.46a5 5 0 010 7.07" />
                  </svg>
                ) : (
                  <svg className="w-3 h-3 sm:w-3.5 sm:h-3.5 relative z-10 text-[#a8a29e]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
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
                className="tactile-btn pointer-events-auto px-2 sm:px-2.5 py-1 rounded-full bg-white/92 hover:bg-white active:bg-[#f5f5f4] border border-[#e2ddd2] text-[10px] font-semibold text-[#57534e] hover:text-[#1c1917] cursor-pointer"
                aria-label="Change Mode"
              >
                <span className="relative z-10">Mode</span>
              </TactileSurface>
            </div>
          </div>

          {/* Bottom Player HUD (Orange / Bottom) */}
          <div className="absolute bottom-2 left-2.5 right-2.5 z-20 flex items-center justify-between gap-1 pointer-events-none">
            {/* Orange Inventory & Player Pill */}
            <div className="flex items-center gap-1.5 px-2 py-1 rounded-full bg-white/92 border border-[#e2ddd2] shadow-xs backdrop-blur-md">
              <span className="flex items-center gap-1 text-[10px] font-bold text-[#e0530a] uppercase tracking-wide">
                <span className="w-2 h-2 rounded-full bg-[#e0530a] shadow-[0_0_6px_rgba(224,83,10,0.45)]" />
                {selectedMode === "bot" ? "You" : "P1"}
              </span>
              <div className="h-3 w-px bg-[#e6e3dc]" />
              <div className="flex items-center gap-0.5">
                {Array.from({ length: maxKnives }).map((_, i) => (
                  <MiniKnifeIcon key={i} active={i < inventories.orange} color="orange" />
                ))}
              </div>
            </div>

            {/* Subtle Throw Hint (fades out once match begins throwing) */}
            <div
              className={`px-2.5 py-1 rounded-full bg-white/88 border border-[#e2ddd2] shadow-xs backdrop-blur-md text-[10px] font-medium text-[#78746d] transition-opacity duration-300 ${
                hasThrown ? "opacity-0" : "opacity-100"
              }`}
            >
              {selectedMode === "1v1" ? "Tap Half · Space / Enter" : "Tap / Space to Throw"}
            </div>

            {/* Target Goal & Orange Score Pips */}
            <div className="flex items-center gap-1.5">
              <div className="hidden xs:flex items-center px-2 py-1 rounded-full bg-white/85 border border-[#e2ddd2] text-[10px] font-semibold text-[#78746d]">
                First to {WINNING_SCORE}
              </div>

              <div
                className={`flex items-center gap-1.5 px-2 py-1 rounded-full bg-white/92 border border-[#fed7aa] shadow-xs backdrop-blur-md ${orangePopClass}`}
              >
                <div className="hidden xs:flex items-center gap-0.5" aria-hidden="true">
                  {Array.from({ length: WINNING_SCORE }).map((_, idx) => (
                    <span
                      key={idx}
                      className={`w-1.5 h-1.5 rounded-full transition-all duration-200 ${
                        idx < scores.orange
                          ? "bg-[#e0530a] scale-110 shadow-[0_0_6px_rgba(224,83,10,0.65)]"
                          : "bg-[#e7e5e4]"
                      }`}
                    />
                  ))}
                </div>
                <span className="text-[11px] font-extrabold text-[#c2410c] font-mono leading-none tabular-nums">
                  {scores.orange}
                </span>
              </div>
            </div>
          </div>

          {/* Phaser Canvas Container */}
          <div
            ref={containerRef}
            className="w-full h-full touch-none select-none"
            tabIndex={0}
            aria-label="Knife Thrower Game Arena"
          />

          {/* Loading Overlay until Phaser + Oak Target Textures Paint */}
          {!isSceneReady && (
            <GameLoadingScreen
              title="Knife Thrower"
              subtitle="Carving oak target & sharpening blades…"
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

          {/* Game Over Result Popup */}
          {gameOverResult && !isPopupDismissed && (
            <GameResultPopup
              resultText={
                selectedMode === "bot"
                  ? gameOverResult.winner === "orange"
                    ? "You Won!"
                    : "Bot Won!"
                  : `${gameOverResult.winner === "orange" ? "Orange" : "Blue"} Won!`
              }
              accentColor={gameOverResult.winner === "orange" ? "#e0530a" : "#2563eb"}
              summary={
                <div className="grid grid-cols-3 gap-1.5 px-2 py-2 bg-[#faf9f6] border border-[#e6e3dc] rounded-xl text-center">
                  <div>
                    <p className="text-[9px] uppercase tracking-wider text-[#6b665f] font-semibold">
                      Score
                    </p>
                    <p className="text-xs font-mono font-bold text-[#1c1917] mt-0.5">
                      <span className="text-[#e0530a]">{gameOverResult.score.orange}</span>
                      <span className="text-[#9c978e] mx-0.5">-</span>
                      <span className="text-[#2563eb]">{gameOverResult.score.blue}</span>
                    </p>
                  </div>
                  <div className="border-x border-[#e6e3dc]">
                    <p className="text-[9px] uppercase tracking-wider text-[#6b665f] font-semibold">
                      Level
                    </p>
                    <p className="text-xs font-mono font-bold text-[#1c1917] mt-0.5 truncate">
                      {levelInfo ? `Lv ${levelInfo.id}` : `Lv ${currentSet + 1}`}
                    </p>
                  </div>
                  <div>
                    <p className="text-[9px] uppercase tracking-wider text-[#6b665f] font-semibold">
                      Rounds
                    </p>
                    <p className="text-xs font-mono font-bold text-[#1c1917] mt-0.5">
                      {currentSet + 1}
                    </p>
                  </div>
                </div>
              }
              onPlayAgain={handleRestart}
              onClose={() => setIsPopupDismissed(true)}
              onHome={handleBackToModeSelect}
              playAgainText="Play Again"
            />
          )}
        </AspectRatioStage>
      )}
    </div>
  );
}
