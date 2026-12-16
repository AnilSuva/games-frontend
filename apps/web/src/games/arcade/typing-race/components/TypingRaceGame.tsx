"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  GameModeSelector,
  type GameModeOption,
} from "@/components/game-ui/GameModeSelector";
import { GameResultPopup } from "@/components/game-ui/GameResultPopup";
import { OnlineMatchLobby } from "@/components/game-ui/OnlineMatchLobby";
import { TactileSurface } from "@/components/game-ui/tactile/TactileSurface";
import { soundManager } from "@/platform/audio";
import { haptics } from "@/platform/haptics/haptics";
import { useOnlineTypingRace } from "@/platform/multiplayer/useOnlineTypingRace";
import type { PlayerRaceStats } from "@/platform/multiplayer/types";
import type { GameHostProps } from "@/games/common/types";
import {
  recordBotMatchResult,
  recordTypingRaceScore,
} from "@/platform/storage/gameStatsStore";
import {
  TYPING_BOT_TARGET_WPM,
  calculateTypingMetrics,
  computeBotProgressRatio,
  getMatchingPrefixLength,
  selectTypingPassage,
  type TypingBotDifficulty,
  type TypingPassage as TypingPassageData,
} from "../logic/ghostBot";
import { RaceTrack } from "./RaceTrack";
import { RaceStats } from "./RaceStats";
import { TypingPassage } from "./TypingPassage";

const EMPTY_STATS: PlayerRaceStats = {
  correctChars: 0,
  totalTypedChars: 0,
  totalKeystrokes: 0,
  errorCount: 0,
  wpm: 0,
  accuracy: 100,
  progress: 0,
  isFinished: false,
};

type SelectedTypingMode = "pvp-bot" | "online-2p";

const TYPING_RACE_MODES: GameModeOption[] = [
  {
    id: "pvp-bot",
    label: "You vs Bot",
    config: {
      title: "Select Bot Pace",
      subtitle: "Easy (32 WPM) · Medium (56 WPM) · Hard (84 WPM)",
      values: ["easy", "medium", "hard"],
      defaultValue: "medium",
      startLabel: "Start Race",
    },
  },
  {
    id: "online-2p",
    label: "Online 2P",
  },
];

const PLAYER_COLOR_FOOTER = (
  <div className="flex items-center justify-center gap-3 text-xs text-[#6b665f]">
    <span className="flex items-center gap-1.5 font-medium">
      <span className="w-2 h-2 rounded-full bg-[#e0530a]" />
      You (Orange Lane)
    </span>
    <span>vs</span>
    <span className="flex items-center gap-1.5 font-medium">
      <span className="w-2 h-2 rounded-full bg-[#2563eb]" />
      Rival / Bot (Blue Lane)
    </span>
  </div>
);

export function TypingRaceGame({
  onGameOver,
  onReady,
  onLifecycleChange,
  onTurnChange,
}: Partial<GameHostProps> = {}) {
  const [inModeSelection, setInModeSelection] = useState(true);
  const [selectedMode, setSelectedMode] = useState<SelectedTypingMode>("pvp-bot");
  const [botDifficulty, setBotDifficulty] =
    useState<TypingBotDifficulty>("medium");

  // ─── Local Ghost-Bot Race State ────────────────────────────────────────────
  const [botPassage, setBotPassage] = useState<TypingPassageData>(() =>
    selectTypingPassage()
  );
  const [botRaceRunId, setBotRaceRunId] = useState(0);
  const [botTypedText, setBotTypedText] = useState("");
  const [botPlayerStats, setBotPlayerStats] =
    useState<PlayerRaceStats>(EMPTY_STATS);
  const [botOpponentStats, setBotOpponentStats] =
    useState<PlayerRaceStats>(EMPTY_STATS);
  const [botCountdownText, setBotCountdownText] = useState<string | null>(null);
  const [isBotRacing, setIsBotRacing] = useState(false);
  const [isBotPaused, setIsBotPaused] = useState(false);
  const [botWinner, setBotWinner] = useState<"orange" | "blue" | null>(null);
  const [isBotPopupDismissed, setIsBotPopupDismissed] = useState(false);

  const botCountdownTimerRef = useRef<ReturnType<typeof setInterval> | null>(
    null
  );
  const botGoClearTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const botRaceStartTimeRef = useRef<number>(0);
  const botPauseStartRef = useRef<number | null>(null);
  const botPausedAccumMsRef = useRef<number>(0);
  const botMatchedLenRef = useRef<number>(0);
  const botKeystrokesRef = useRef<number>(0);
  const botRecordedResultRef = useRef<boolean>(false);

  // ─── Online Race State ─────────────────────────────────────────────────────
  const online = useOnlineTypingRace();
  const [localTypedText, setLocalTypedText] = useState("");
  const [countdownText, setCountdownText] = useState<string | null>(null);
  const [isRacing, setIsRacing] = useState(false);

  const prevCountdownRef = useRef<string | null>(null);
  const playedEndSoundRef = useRef<string | null>(null);
  const hasSentReadyPassageIdRef = useRef<string | null>(null);
  const recordedRacePassageIdRef = useRef<string | null>(null);

  const callbacksRef = useRef({
    onGameOver,
    onReady,
    onLifecycleChange,
    onTurnChange,
  });
  useEffect(() => {
    callbacksRef.current = {
      onGameOver,
      onReady,
      onLifecycleChange,
      onTurnChange,
    };
  });

  const clearBotTimers = useCallback(() => {
    if (botCountdownTimerRef.current !== null) {
      clearInterval(botCountdownTimerRef.current);
      botCountdownTimerRef.current = null;
    }
    if (botGoClearTimerRef.current !== null) {
      clearTimeout(botGoClearTimerRef.current);
      botGoClearTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      clearBotTimers();
    };
  }, [clearBotTimers]);

  useEffect(() => {
    void soundManager.preloadResultSounds();
    onLifecycleChange?.("pre-game");
    onTurnChange?.(null);
    return () => {
      onTurnChange?.(null);
    };
  }, [onLifecycleChange, onTurnChange]);

  const targetBotWpm = TYPING_BOT_TARGET_WPM[botDifficulty];

  // Start / restart a Ghost-Bot sprint
  const startBotRace = useCallback(
    (difficulty: TypingBotDifficulty, excludePassageId?: string) => {
      clearBotTimers();
      const nextPassage = selectTypingPassage(excludePassageId);
      const nextTargetWpm = TYPING_BOT_TARGET_WPM[difficulty];

      botMatchedLenRef.current = 0;
      botKeystrokesRef.current = 0;
      botPausedAccumMsRef.current = 0;
      botPauseStartRef.current = null;
      botRaceStartTimeRef.current = 0;
      botRecordedResultRef.current = false;

      setSelectedMode("pvp-bot");
      setBotDifficulty(difficulty);
      setBotPassage(nextPassage);
      setBotRaceRunId((n) => n + 1);
      setBotTypedText("");
      setBotPlayerStats(EMPTY_STATS);
      setBotOpponentStats({ ...EMPTY_STATS, wpm: nextTargetWpm });
      setBotWinner(null);
      setIsBotPopupDismissed(false);
      setIsBotPaused(false);
      setIsBotRacing(false);
      setInModeSelection(false);
      setBotCountdownText("3");
      soundManager.play("dropBall");
      callbacksRef.current.onLifecycleChange?.("playing");
      callbacksRef.current.onTurnChange?.("X");

      let step = 3;
      botCountdownTimerRef.current = setInterval(() => {
        step -= 1;
        if (step === 2 || step === 1) {
          soundManager.play("dropBall");
          setBotCountdownText(String(step));
        } else if (step === 0) {
          soundManager.play("buttonClick");
          botRaceStartTimeRef.current = Date.now();
          setBotCountdownText("GO!");
          setIsBotRacing(true);
          if (botCountdownTimerRef.current !== null) {
            clearInterval(botCountdownTimerRef.current);
            botCountdownTimerRef.current = null;
          }
          botGoClearTimerRef.current = setTimeout(() => {
            setBotCountdownText(null);
            botGoClearTimerRef.current = null;
          }, 700);
        }
      }, 650);
    },
    [clearBotTimers]
  );

  // Finalize Ghost-Bot race cleanly once
  const finalizeBotRace = useCallback(
    (
      winnerRole: "orange" | "blue",
      finalPlayerStats: PlayerRaceStats,
      finalBotStats: PlayerRaceStats
    ) => {
      if (botRecordedResultRef.current) return;
      botRecordedResultRef.current = true;

      clearBotTimers();
      setIsBotRacing(false);
      setBotWinner(winnerRole);
      setBotPlayerStats(finalPlayerStats);
      setBotOpponentStats(finalBotStats);

      const didPlayerWin = winnerRole === "orange";
      if (didPlayerWin) {
        haptics.win();
        soundManager.play("victory");
        recordTypingRaceScore(finalPlayerStats.wpm, finalPlayerStats.accuracy);
      } else {
        haptics.error();
        soundManager.play("lose");
      }
      recordBotMatchResult("typing-race", didPlayerWin ? "win" : "loss");

      callbacksRef.current.onLifecycleChange?.("finished");
      callbacksRef.current.onTurnChange?.(null);
      callbacksRef.current.onGameOver?.({
        winner: didPlayerWin ? "Orange" : "Blue",
        score: finalPlayerStats.wpm,
        details: {
          mode: "pvp-bot",
          difficulty: botDifficulty,
          wpm: finalPlayerStats.wpm,
          accuracy: finalPlayerStats.accuracy,
        },
      });
    },
    [botDifficulty, clearBotTimers]
  );

  const finalizeBotRaceRef = useRef(finalizeBotRace);
  useEffect(() => {
    finalizeBotRaceRef.current = finalizeBotRace;
  }, [finalizeBotRace]);

  // 50ms Ghost-Bot pacing & live WPM tick
  useEffect(() => {
    if (
      inModeSelection ||
      selectedMode !== "pvp-bot" ||
      !isBotRacing ||
      isBotPaused ||
      botWinner !== null
    ) {
      return;
    }

    const intervalId = setInterval(() => {
      const elapsedMs = Math.max(
        1,
        Date.now() - botRaceStartTimeRef.current - botPausedAccumMsRef.current
      );
      const passageLen = botPassage.text.length;
      const botProgress = computeBotProgressRatio(
        elapsedMs,
        targetBotWpm,
        passageLen
      );
      const botChars = Math.round(botProgress * passageLen);
      const botLiveMetrics = calculateTypingMetrics(
        botChars,
        botChars,
        elapsedMs
      );
      const playerMetrics = calculateTypingMetrics(
        botMatchedLenRef.current,
        botKeystrokesRef.current,
        elapsedMs
      );
      const playerProgress =
        passageLen > 0 ? botMatchedLenRef.current / passageLen : 0;

      const nextPlayerStats: PlayerRaceStats = {
        correctChars: botMatchedLenRef.current,
        totalTypedChars: botMatchedLenRef.current,
        totalKeystrokes: botKeystrokesRef.current,
        errorCount: Math.max(
          0,
          botKeystrokesRef.current - botMatchedLenRef.current
        ),
        wpm: playerMetrics.wpm,
        accuracy: playerMetrics.accuracy,
        progress: playerProgress,
        isFinished: playerProgress >= 1,
      };

      const nextBotStats: PlayerRaceStats = {
        correctChars: botChars,
        totalTypedChars: botChars,
        totalKeystrokes: botChars,
        errorCount: 0,
        wpm: elapsedMs > 250 ? botLiveMetrics.wpm : targetBotWpm,
        accuracy: 100,
        progress: botProgress,
        isFinished: botProgress >= 1,
        finishTimeMs: botProgress >= 1 ? elapsedMs : undefined,
      };

      if (botProgress >= 1) {
        finalizeBotRaceRef.current("blue", nextPlayerStats, nextBotStats);
        return;
      }

      setBotPlayerStats(nextPlayerStats);
      setBotOpponentStats(nextBotStats);
    }, 50);

    return () => clearInterval(intervalId);
  }, [
    inModeSelection,
    selectedMode,
    isBotRacing,
    isBotPaused,
    botWinner,
    botPassage.text.length,
    targetBotWpm,
  ]);

  // Player keystroke handler in Ghost-Bot mode
  const handleBotTypedChange = useCallback(
    (newTypedText: string, totalKeystrokes: number) => {
      if (!isBotRacing || isBotPaused || botWinner !== null) return;

      const passageText = botPassage.text;
      const matchLen = getMatchingPrefixLength(newTypedText, passageText);
      const elapsedMs = Math.max(
        100,
        Date.now() - botRaceStartTimeRef.current - botPausedAccumMsRef.current
      );

      botMatchedLenRef.current = matchLen;
      botKeystrokesRef.current = totalKeystrokes;
      setBotTypedText(newTypedText);

      const metrics = calculateTypingMetrics(matchLen, totalKeystrokes, elapsedMs);
      const progress = passageText.length > 0 ? matchLen / passageText.length : 0;
      const finished = matchLen === passageText.length;

      const nextPlayerStats: PlayerRaceStats = {
        correctChars: matchLen,
        totalTypedChars: newTypedText.length,
        totalKeystrokes,
        errorCount: Math.max(0, totalKeystrokes - matchLen),
        wpm: metrics.wpm,
        accuracy: metrics.accuracy,
        progress,
        isFinished: finished,
        finishTimeMs: finished ? elapsedMs : undefined,
      };

      setBotPlayerStats(nextPlayerStats);

      if (finished) {
        const botProgress = computeBotProgressRatio(
          elapsedMs,
          targetBotWpm,
          passageText.length
        );
        const botChars = Math.round(botProgress * passageText.length);
        finalizeBotRace("orange", nextPlayerStats, {
          correctChars: botChars,
          totalTypedChars: botChars,
          totalKeystrokes: botChars,
          errorCount: 0,
          wpm: targetBotWpm,
          accuracy: 100,
          progress: botProgress,
          isFinished: false,
        });
      }
    },
    [
      isBotRacing,
      isBotPaused,
      botWinner,
      botPassage.text,
      targetBotWpm,
      finalizeBotRace,
    ]
  );

  // ─── Mode Selection & Return Handlers ──────────────────────────────────────
  const handleSelectOnlineMode = useCallback(() => {
    clearBotTimers();
    setSelectedMode("online-2p");
    setInModeSelection(false);
    callbacksRef.current.onLifecycleChange?.("configuration");
    callbacksRef.current.onTurnChange?.(null);
    online.connect();
  }, [clearBotTimers, online]);

  const handleReturnToModes = useCallback(() => {
    clearBotTimers();
    if (selectedMode === "online-2p") {
      online.leaveRoom();
      online.disconnect();
    }
    setIsBotRacing(false);
    setIsBotPaused(false);
    setBotWinner(null);
    setBotCountdownText(null);
    setInModeSelection(true);
    callbacksRef.current.onLifecycleChange?.("pre-game");
    callbacksRef.current.onTurnChange?.(null);
  }, [clearBotTimers, online, selectedMode]);

  const handleRestart = useCallback(() => {
    if (selectedMode === "online-2p") {
      online.requestRematch();
      return;
    }
    startBotRace(botDifficulty, botPassage.id);
  }, [selectedMode, online, startBotRace, botDifficulty, botPassage.id]);

  const handleRestartRef = useRef(handleRestart);
  const handleReturnToModesRef = useRef(handleReturnToModes);
  useEffect(() => {
    handleRestartRef.current = handleRestart;
    handleReturnToModesRef.current = handleReturnToModes;
  }, [handleRestart, handleReturnToModes]);

  // Register platform controller
  useEffect(() => {
    onReady?.({
      pause: () => {
        if (selectedMode === "pvp-bot") {
          botPauseStartRef.current = Date.now();
          setIsBotPaused(true);
        }
      },
      resume: () => {
        if (selectedMode === "pvp-bot") {
          if (botPauseStartRef.current !== null) {
            botPausedAccumMsRef.current +=
              Date.now() - botPauseStartRef.current;
            botPauseStartRef.current = null;
          }
          setIsBotPaused(false);
        }
      },
      restart: () => handleRestartRef.current(),
      returnToModes: () => handleReturnToModesRef.current(),
    });
  }, [onReady, selectedMode]);

  // ─── Online Race Effects ───────────────────────────────────────────────────
  const {
    room,
    connectionState,
    errorMessage,
    gameState,
    myRole,
    isWinner,
    isGameOver,
    winner,
    isMatchPaused,
    disconnectGraceSecondsRemaining,
    hasRequestedRematch,
    opponentRequestedRematch,
    createRoom,
    joinRoom,
    leaveRoom,
    sendReady,
    sendProgress,
    requestRematch,
  } = online;

  const orangeStats = gameState?.players?.orange ?? EMPTY_STATS;
  const blueStats = gameState?.players?.blue ?? EMPTY_STATS;
  const myStats = myRole === "orange" ? orangeStats : blueStats;
  const opponentStats = myRole === "orange" ? blueStats : orangeStats;

  const onlinePassageText = gameState?.passageText ?? "";

  const localMatching = useMemo(() => {
    if (!onlinePassageText) return 0;
    return getMatchingPrefixLength(localTypedText, onlinePassageText);
  }, [localTypedText, onlinePassageText]);

  const localProgress = onlinePassageText.length
    ? localMatching / onlinePassageText.length
    : 0;

  useEffect(() => {
    if (selectedMode !== "online-2p" || inModeSelection) return;
    if (
      room?.status === "in-progress" &&
      room.players.length >= 2 &&
      gameState?.passageId &&
      hasSentReadyPassageIdRef.current !== gameState.passageId
    ) {
      hasSentReadyPassageIdRef.current = gameState.passageId;
      playedEndSoundRef.current = null;
      recordedRacePassageIdRef.current = null;
      setLocalTypedText("");
      setIsRacing(false);
      sendReady();
      onLifecycleChange?.("playing");
    }
  }, [
    selectedMode,
    inModeSelection,
    room?.status,
    room?.players.length,
    gameState?.passageId,
    sendReady,
    onLifecycleChange,
  ]);

  useEffect(() => {
    if (
      selectedMode !== "online-2p" ||
      !gameState?.raceStartAt ||
      gameState.status !== "in_progress"
    ) {
      return;
    }

    const timer = setInterval(() => {
      const now = Date.now();
      const diffMs = gameState.raceStartAt! - now;

      let nextCountdown: string | null = null;
      let nextRacing = false;

      if (diffMs > 2000) {
        nextCountdown = "3";
      } else if (diffMs > 1000) {
        nextCountdown = "2";
      } else if (diffMs > 0) {
        nextCountdown = "1";
      } else if (diffMs > -900) {
        nextCountdown = "GO!";
        nextRacing = true;
      } else {
        nextCountdown = null;
        nextRacing = true;
      }

      if (nextCountdown !== prevCountdownRef.current) {
        if (
          nextCountdown === "3" ||
          nextCountdown === "2" ||
          nextCountdown === "1"
        ) {
          soundManager.play("dropBall");
        } else if (nextCountdown === "GO!") {
          soundManager.play("buttonClick");
        }
        prevCountdownRef.current = nextCountdown;
      }

      setCountdownText(nextCountdown);
      setIsRacing(nextRacing);
    }, 50);

    return () => clearInterval(timer);
  }, [selectedMode, gameState?.raceStartAt, gameState?.status]);

  useEffect(() => {
    if (
      selectedMode === "online-2p" &&
      isGameOver &&
      winner &&
      playedEndSoundRef.current !== winner
    ) {
      playedEndSoundRef.current = winner;
      if (isWinner) {
        haptics.win();
        soundManager.play("victory");
      } else {
        haptics.error();
        soundManager.play("lose");
      }
      onLifecycleChange?.("finished");
      onGameOver?.({
        winner: winner ?? null,
      });
    }
  }, [selectedMode, isGameOver, isWinner, winner, onGameOver, onLifecycleChange]);

  useEffect(() => {
    if (
      selectedMode === "online-2p" &&
      isGameOver &&
      gameState?.resultReason !== "disconnect_forfeit" &&
      myStats.isFinished &&
      myStats.wpm > 0 &&
      gameState?.passageId &&
      recordedRacePassageIdRef.current !== gameState.passageId
    ) {
      recordedRacePassageIdRef.current = gameState.passageId;
      recordTypingRaceScore(myStats.wpm, myStats.accuracy);
    }
  }, [
    selectedMode,
    isGameOver,
    gameState?.resultReason,
    gameState?.passageId,
    myStats.isFinished,
    myStats.wpm,
    myStats.accuracy,
  ]);

  const handleTypedChange = useCallback(
    (newTypedText: string, totalKeystrokes: number) => {
      setLocalTypedText(newTypedText);
      sendProgress(newTypedText, totalKeystrokes);
    },
    [sendProgress]
  );

  // ─── 1. Mode Selection View ────────────────────────────────────────────────
  if (inModeSelection) {
    return (
      <div className="relative flex flex-col items-center justify-center w-full min-h-[500px] p-3 sm:p-4 select-none">
        <GameModeSelector
          gameTitle="Typing Race"
          subtitle="Head-to-head dual-lane typing sprint"
          modes={TYPING_RACE_MODES}
          onSelectMode={(modeId) => {
            if (modeId === "online-2p") {
              handleSelectOnlineMode();
            }
          }}
          onSelectConfiguredMode={(_modeId, value) => {
            startBotRace((value as TypingBotDifficulty) || "medium");
          }}
          onScreenChange={(screen) =>
            onLifecycleChange?.(
              screen === "config" ? "configuration" : "pre-game"
            )
          }
          footer={PLAYER_COLOR_FOOTER}
        />
      </div>
    );
  }

  // ─── 2. Ghost-Bot Mode View ────────────────────────────────────────────────
  if (selectedMode === "pvp-bot") {
    const botPlayerProgress =
      botPassage.text.length > 0
        ? getMatchingPrefixLength(botTypedText, botPassage.text) /
          botPassage.text.length
        : 0;
    const difficultyLabel =
      botDifficulty.charAt(0).toUpperCase() + botDifficulty.slice(1);

    return (
      <div className="relative w-full max-w-5xl mx-auto flex flex-col gap-3 sm:gap-5 py-2 px-3 sm:px-6 select-none font-sans">
        {/* Top Bar */}
        <div className="w-full flex items-center justify-between p-3 rounded-2xl bg-slate-900/80 border border-slate-800 backdrop-blur-md">
          <div className="flex items-center gap-3">
            <h1 className="text-base sm:text-lg font-bold text-white flex items-center gap-2">
              <span>Typing Race</span>
              <span className="text-[11px] px-2 py-0.5 rounded-full bg-blue-500/20 border border-blue-500/40 text-blue-300 font-mono">
                Bot · {targetBotWpm} WPM
              </span>
            </h1>
          </div>

          <TactileSurface
            as="button"
            type="button"
            onClick={() => {
              haptics.tap();
              soundManager.play("buttonClick");
              handleReturnToModes();
            }}
            className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold border border-slate-700 transition-colors cursor-pointer"
          >
            Modes
          </TactileSurface>
        </div>

        {/* Dual-Lane Asphalt Race Track */}
        <RaceTrack
          orangeStats={botPlayerStats}
          blueStats={botOpponentStats}
          myRole="orange"
          winner={botWinner}
          isRacing={isBotRacing && !isBotPaused}
          localProgress={botPlayerProgress}
          opponentName={`Bot · ${targetBotWpm} WPM`}
        />

        {/* Live Metrics HUD */}
        <RaceStats
          myStats={botPlayerStats}
          opponentStats={botOpponentStats}
          myRole="orange"
          totalWords={botPassage.wordCount}
          opponentLabel={`Bot (${difficultyLabel})`}
        />

        {/* Interactive Passage */}
        <TypingPassage
          key={`${botPassage.id}-${botRaceRunId}`}
          passageText={botPassage.text}
          typedText={botTypedText}
          onTypedChange={handleBotTypedChange}
          isRacing={isBotRacing && botWinner === null}
          isPaused={isBotPaused}
          isCompleted={botWinner !== null}
          myRole="orange"
        />

        {/* Countdown Overlay */}
        {botCountdownText !== null && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-sm pointer-events-none">
            <div className="flex flex-col items-center justify-center">
              <div
                className={`font-black font-mono tracking-tighter drop-shadow-[0_0_40px_rgba(255,255,255,0.4)] ${
                  botCountdownText === "GO!"
                    ? "text-7xl sm:text-9xl text-emerald-400 animate-bounce"
                    : "text-8xl sm:text-[11rem] text-amber-400"
                }`}
              >
                {botCountdownText}
              </div>
              <p className="mt-2 text-slate-300 text-sm sm:text-lg font-medium tracking-widest uppercase">
                {botCountdownText === "GO!"
                  ? "Pedal to the metal!"
                  : `Racing ${difficultyLabel} Ghost Bot (${targetBotWpm} WPM)`}
              </p>
            </div>
          </div>
        )}

        {/* Result Popup */}
        {botWinner && !isBotPopupDismissed && (
          <GameResultPopup
            resultText={botWinner === "orange" ? "You Won!" : "Bot Won!"}
            accentColor={botWinner === "orange" ? "#e0530a" : "#2563eb"}
            playAgainText="Play Again"
            onPlayAgain={() => startBotRace(botDifficulty, botPassage.id)}
            onClose={() => setIsBotPopupDismissed(true)}
            onHome={handleReturnToModes}
            summary={
              <div className="grid grid-cols-3 gap-1.5 p-2 rounded-xl bg-[#faf9f6] border border-[#e6e3dc] text-center">
                <div>
                  <span className="block text-[10px] font-medium text-[#78716c] uppercase">
                    Your Speed
                  </span>
                  <span className="text-xs font-mono font-bold text-[#1c1917]">
                    {botPlayerStats.wpm} WPM
                  </span>
                </div>
                <div>
                  <span className="block text-[10px] font-medium text-[#78716c] uppercase">
                    Accuracy
                  </span>
                  <span className="text-xs font-mono font-bold text-[#16a34a]">
                    {botPlayerStats.accuracy}%
                  </span>
                </div>
                <div>
                  <span className="block text-[10px] font-medium text-[#78716c] uppercase">
                    Bot Pace
                  </span>
                  <span className="text-xs font-mono font-bold text-[#2563eb]">
                    {botOpponentStats.wpm} WPM
                  </span>
                </div>
              </div>
            }
          />
        )}

        {botWinner && isBotPopupDismissed && (
          <div className="flex justify-center">
            <TactileSurface
              as="button"
              type="button"
              onClick={() => {
                soundManager.play("buttonClick");
                startBotRace(botDifficulty, botPassage.id);
              }}
              className="tactile-btn px-4 py-1.5 rounded-full bg-white/95 border border-[#e6e3dc] shadow-md text-xs font-semibold text-[#1c1917] cursor-pointer"
            >
              Play Again
            </TactileSurface>
          </div>
        )}
      </div>
    );
  }

  // ─── 3. Online Mode View ───────────────────────────────────────────────────
  const isMatchReady = Boolean(
    room &&
      room.status === "in-progress" &&
      room.players.length >= 2 &&
      gameState
  );

  const isWaitingForOpponentReady =
    isMatchReady &&
    gameState &&
    gameState.readyPlayers.length < 2 &&
    !gameState.raceStartAt;

  const handleRematchClick = () => {
    soundManager.play("buttonClick");
    requestRematch();
  };

  const handleLeaveClick = () => {
    soundManager.play("buttonClick");
    leaveRoom();
  };

  if (!isMatchReady) {
    return (
      <OnlineMatchLobby
        gameTitle="Typing Race"
        subtitle="High-speed 2-player typing sprint to the checkered flag"
        connectionState={connectionState}
        room={room}
        errorMessage={errorMessage}
        onCreateRoom={createRoom}
        onJoinRoom={joinRoom}
        onLeaveRoom={leaveRoom}
        onReturnToModes={handleReturnToModes}
      />
    );
  }

  const roleAccent = myRole === "orange" ? "text-orange-400" : "text-blue-400";
  const rivalRole = myRole === "orange" ? "blue" : "orange";
  const rivalRoleAccent =
    rivalRole === "orange" ? "text-orange-400" : "text-blue-400";

  return (
    <div className="relative w-full max-w-5xl mx-auto flex flex-col gap-4 sm:gap-6 py-2 px-3 sm:px-6 select-none font-sans">
      {/* Header Bar */}
      <div className="w-full flex items-center justify-between p-3 rounded-2xl bg-slate-900/80 border border-slate-800 backdrop-blur-md">
        <div className="flex items-center gap-3">
          <Link
            href="/"
            onClick={handleLeaveClick}
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 transition-colors"
            title="Return to Catalog"
          >
            <svg
              className="w-5 h-5"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="m15 18-6-6 6-6" />
            </svg>
          </Link>
          <div>
            <h1 className="text-base sm:text-lg font-bold text-white flex items-center gap-2">
              <span>Typing Race</span>
              <span className="text-xs px-2 py-0.5 rounded-md bg-slate-800 text-slate-400 font-mono font-normal">
                #{room?.roomCode}
              </span>
            </h1>
            <p className="text-xs text-slate-400 flex items-center gap-2">
              <span>
                You:{" "}
                <strong className={`capitalize ${roleAccent}`}>{myRole}</strong>
              </span>
              <span>•</span>
              <span>
                Rival:{" "}
                <strong className={`capitalize ${rivalRoleAccent}`}>
                  {rivalRole}
                </strong>
              </span>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {isMatchPaused && (
            <div className="px-3 py-1 rounded-lg bg-rose-500/20 border border-rose-500/40 text-rose-300 text-xs font-semibold animate-pulse flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-rose-400" />
              Opponent DC ({disconnectGraceSecondsRemaining}s)
            </div>
          )}

          <TactileSurface
            as="button"
            type="button"
            onClick={() => {
              haptics.tap();
              handleLeaveClick();
            }}
            className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-rose-900/40 hover:text-rose-300 text-slate-400 text-xs font-medium border border-slate-700 transition-colors cursor-pointer"
          >
            Leave Room
          </TactileSurface>
        </div>
      </div>

      {/* Dual-Lane Asphalt Race Track */}
      <div className="w-full">
        <RaceTrack
          orangeStats={orangeStats}
          blueStats={blueStats}
          myRole={myRole}
          winner={winner}
          isRacing={isRacing}
          localProgress={localProgress}
        />
      </div>

      {/* Live HUD Performance Metrics */}
      <div className="w-full">
        <RaceStats
          myStats={myStats}
          opponentStats={opponentStats}
          myRole={myRole}
          totalWords={gameState?.wordCount ?? 45}
        />
      </div>

      {/* Interactive Typing Passage */}
      <div className="w-full">
        <TypingPassage
          key={gameState?.passageId ?? "passage"}
          passageText={gameState?.passageText ?? ""}
          typedText={localTypedText}
          onTypedChange={handleTypedChange}
          isRacing={isRacing && !isGameOver}
          isPaused={isMatchPaused}
          isCompleted={myStats.isFinished}
          myRole={myRole}
        />
      </div>

      {/* Synchronized Countdown Overlay */}
      {countdownText !== null && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-sm pointer-events-none transition-all">
          <div className="flex flex-col items-center justify-center animate-in zoom-in-75 duration-200">
            <div
              className={`font-black font-mono tracking-tighter drop-shadow-[0_0_40px_rgba(255,255,255,0.4)] ${
                countdownText === "GO!"
                  ? "text-7xl sm:text-9xl text-emerald-400 animate-bounce"
                  : "text-8xl sm:text-[11rem] text-amber-400"
              }`}
            >
              {countdownText}
            </div>
            <p className="mt-2 text-slate-300 text-sm sm:text-lg font-medium tracking-widest uppercase">
              {countdownText === "GO!"
                ? "Pedal to the metal!"
                : "Get ready to type!"}
            </p>
          </div>
        </div>
      )}

      {/* Waiting for Opponent Handshake Overlay */}
      {isWaitingForOpponentReady && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm pointer-events-none">
          <div className="flex flex-col items-center gap-3 p-6 rounded-2xl bg-slate-900 border border-slate-800 shadow-2xl">
            <div className="w-8 h-8 border-3 border-amber-400 border-t-transparent rounded-full animate-spin" />
            <h3 className="text-white font-bold text-lg">
              Synchronizing Racers...
            </h3>
            <p className="text-slate-400 text-xs text-center max-w-xs">
              Waiting for your rival to load the race track. Countdown will
              begin simultaneously on both devices.
            </p>
          </div>
        </div>
      )}

      {/* Disconnect Grace Period Alert Overlay */}
      {isMatchPaused && disconnectGraceSecondsRemaining !== null && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/80 backdrop-blur-md p-4">
          <div className="flex flex-col items-center gap-4 p-6 sm:p-8 rounded-2xl bg-slate-900 border border-rose-500/50 shadow-2xl text-center max-w-md">
            <div className="w-12 h-12 rounded-full bg-rose-500/20 flex items-center justify-center text-rose-400">
              <svg
                className="w-6 h-6 animate-pulse"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <circle cx="12" cy="12" r="10" />
                <line x1="12" y1="8" x2="12" y2="12" />
                <line x1="12" y1="16" x2="12.01" y2="16" />
              </svg>
            </div>
            <div>
              <h3 className="text-lg font-bold text-white">
                Rival Connection Lost
              </h3>
              <p className="text-slate-300 text-sm mt-1">
                Waiting for reconnection. The race is paused for both players.
              </p>
            </div>
            <div className="font-mono text-3xl font-extrabold text-amber-400">
              {disconnectGraceSecondsRemaining}s
            </div>
            <p className="text-xs text-slate-500">
              If your opponent does not return within the grace period, you will
              automatically win by forfeit.
            </p>
          </div>
        </div>
      )}

      {/* Online Match Result Modal Popup */}
      {isGameOver && winner && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-md p-4 animate-in fade-in duration-300">
          <div className="w-full max-w-md p-6 sm:p-8 rounded-3xl bg-slate-900 border border-slate-800 shadow-[0_0_50px_rgba(0,0,0,0.8)] flex flex-col items-center text-center">
            <div
              className={`w-16 h-16 rounded-2xl flex items-center justify-center mb-4 shadow-lg ${
                isWinner
                  ? "bg-amber-500/20 text-amber-400 border border-amber-500/50"
                  : "bg-slate-800 text-slate-400 border border-slate-700"
              }`}
            >
              {isWinner ? (
                <svg className="w-9 h-9" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M6 3h12v2H6V3zm14 4h-2.1c-.5-2.3-2.6-4-5.9-4-3.3 0-5.4 1.7-5.9 4H4c-1.1 0-2 .9-2 2v2c0 3.3 2.7 6 6 6h.2c1.2 1.8 3.2 3 5.8 3s4.6-1.2 5.8-3H20c3.3 0 6-2.7 6-6V9c0-1.1-.9-2-2-2z" />
                </svg>
              ) : (
                <svg
                  className="w-9 h-9"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <circle cx="12" cy="12" r="10" />
                  <path d="M16 16s-1.5-2-4-2-4 2-4 2" />
                  <line x1="9" y1="9" x2="9.01" y2="9" />
                  <line x1="15" y1="9" x2="15.01" y2="9" />
                </svg>
              )}
            </div>

            <h2 className="text-2xl sm:text-3xl font-extrabold text-white">
              {isWinner ? "Victory!" : "Runner-Up"}
            </h2>
            <p className="text-sm text-slate-400 mt-1 mb-6">
              {isWinner
                ? "You crossed the finish line first with superior speed and precision!"
                : `${winner.toUpperCase()} finished ahead. Brush up on your keystrokes and rematch!`}
            </p>

            <div className="w-full grid grid-cols-2 gap-3 mb-6 font-mono text-left">
              <div className="p-3 rounded-xl bg-slate-800/80 border border-slate-700">
                <span className="text-[10px] text-slate-400 uppercase tracking-wider block">
                  Your Time
                </span>
                <span className="text-xl font-bold text-amber-400">
                  {myStats.finishTimeMs
                    ? `${(myStats.finishTimeMs / 1000).toFixed(1)}s`
                    : "--"}
                </span>
              </div>
              <div className="p-3 rounded-xl bg-slate-800/80 border border-slate-700">
                <span className="text-[10px] text-slate-400 uppercase tracking-wider block">
                  Rival Time
                </span>
                <span className="text-xl font-bold text-slate-300">
                  {opponentStats.finishTimeMs
                    ? `${(opponentStats.finishTimeMs / 1000).toFixed(1)}s`
                    : opponentStats.isFinished
                    ? "Done"
                    : "Racing..."}
                </span>
              </div>
              <div className="p-3 rounded-xl bg-slate-800/80 border border-slate-700">
                <span className="text-[10px] text-slate-400 uppercase tracking-wider block">
                  Your Speed
                </span>
                <span className="text-xl font-bold text-emerald-400">
                  {myStats.wpm}{" "}
                  <span className="text-xs text-slate-400">WPM</span>
                </span>
              </div>
              <div className="p-3 rounded-xl bg-slate-800/80 border border-slate-700">
                <span className="text-[10px] text-slate-400 uppercase tracking-wider block">
                  Rival Speed
                </span>
                <span className="text-xl font-bold text-slate-300">
                  {opponentStats.wpm}{" "}
                  <span className="text-xs text-slate-400">WPM</span>
                </span>
              </div>
              <div className="p-3 rounded-xl bg-slate-800/80 border border-slate-700">
                <span className="text-[10px] text-slate-400 uppercase tracking-wider block">
                  Your Accuracy
                </span>
                <span className="text-xl font-bold text-cyan-400">
                  {myStats.accuracy}%
                </span>
              </div>
              <div className="p-3 rounded-xl bg-slate-800/80 border border-slate-700">
                <span className="text-[10px] text-slate-400 uppercase tracking-wider block">
                  Rival Accuracy
                </span>
                <span className="text-xl font-bold text-slate-300">
                  {opponentStats.accuracy}%
                </span>
              </div>
            </div>

            <div className="w-full flex flex-col gap-2.5">
              <TactileSurface
                as="button"
                type="button"
                onClick={() => {
                  haptics.tap();
                  handleRematchClick();
                }}
                disabled={hasRequestedRematch}
                className={`w-full py-3 px-4 rounded-xl font-bold text-sm transition-all duration-200 flex items-center justify-center gap-2 cursor-pointer ${
                  hasRequestedRematch
                    ? "bg-slate-800 text-slate-500 cursor-not-allowed border border-slate-700"
                    : "bg-emerald-500 hover:bg-emerald-400 text-slate-950 shadow-lg shadow-emerald-500/20 active:scale-98"
                }`}
              >
                <svg
                  className="w-4 h-4"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.5"
                >
                  <path d="M21.5 2v6h-6M2.5 22v-6h6M2 11.5a10 10 0 0 1 18.8-4.3M22 12.5a10 10 0 0 1-18.8 4.2" />
                </svg>
                <span>
                  {hasRequestedRematch
                    ? "Rematch Requested (Waiting for Rival)..."
                    : opponentRequestedRematch
                    ? "Rival Requested Rematch — Accept!"
                    : "Play Again (Rematch)"}
                </span>
              </TactileSurface>

              <TactileSurface
                as="button"
                type="button"
                onClick={() => {
                  haptics.tap();
                  handleLeaveClick();
                }}
                className="w-full py-2.5 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-medium text-sm transition-colors cursor-pointer"
              >
                Exit to Catalog
              </TactileSurface>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default TypingRaceGame;
