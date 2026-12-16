"use client";

import { useEffect, useReducer, useCallback, useRef, useState } from "react";
import type { GameHostProps, IGameController } from "@/games/common/types";
import { GameModeSelector, type GameModeOption } from "@/components/game-ui/GameModeSelector";
import { GameResultPopup } from "@/components/game-ui/GameResultPopup";
import { OnlineMatchLobby } from "@/components/game-ui/OnlineMatchLobby";
import { createInitialState, checkersReducer } from "../logic/reducer";
import {
  EMPTY,
  type CheckersState,
  type Piece,
  type PlatformPlayer,
} from "../logic/types";
import {
  getPiecePlayer,
  getValidMoves,
  getValidMovesForSquare,
  isKing,
  toIndex,
} from "../logic/moves";
import { requestBotMove, type BotDifficulty } from "../bot/botService";
import { consumeStartingPlayer } from "@/games/common/startingPlayer";
import { soundManager } from "@/platform/audio";
import {
  createResultSoundGuard,
  getResultSound,
  type ResultSound,
} from "@/games/common/resultSound";
import { useOnlineCheckers } from "@/platform/multiplayer/useOnlineCheckers";
import { useBoardShockwave } from "@/components/game-ui/tactile/useBoardShockwave";
import { TactileSurface } from "@/components/game-ui/tactile/TactileSurface";
import { haptics } from "@/platform/haptics/haptics";

interface AnimatingMove {
  from: number;
  to: number;
  id: number;
}

interface SessionConfig {
  mode: "1v1" | "vs-bot" | "online";
  difficulty: BotDifficulty;
}

const CHECKERS_MODES: GameModeOption[] = [
  { id: "1v1", label: "Local 1v1" },
  {
    id: "bot",
    label: "You vs Bot",
    config: {
      title: "Select Difficulty",
      subtitle: "Bot search depth and heuristics",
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
      <span className="w-2 h-2 rounded-full bg-[#e0530a]" />
      Orange (Starts)
    </span>
    <span>vs</span>
    <span className="flex items-center gap-1.5 font-medium">
      <span className="w-2 h-2 rounded-full bg-[#2563eb]" />
      Blue
    </span>
  </div>
);

function CrownIcon({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="M5 16L3 5l5.5 5L12 4l3.5 6L21 5l-2 11H5zm14 3c0 .6-.4 1-1 1H6c-.6 0-1-.4-1-1v-1h14v1z" />
    </svg>
  );
}

export default function CheckersGame({
  onGameOver,
  onScoreUpdate,
  onReady,
  onLifecycleChange,
  onTurnChange,
}: GameHostProps) {
  const [inModeSelection, setInModeSelection] = useState<boolean>(true);
  const [sessionConfig, setSessionConfig] = useState<SessionConfig>({
    mode: "1v1",
    difficulty: "medium",
  });

  const [showResultPopup, setShowResultPopup] = useState<boolean>(false);
  const [isPopupDismissed, setIsPopupDismissed] = useState<boolean>(false);

  const [state, dispatch] = useReducer(checkersReducer, undefined, createInitialState);
  const [selectedSquare, setSelectedSquare] = useState<number | null>(null);

  const botAbortControllerRef = useRef<AbortController | null>(null);
  const resultSoundGuardRef = useRef(createResultSoundGuard());
  const onlineResultSoundGuardRef = useRef(createResultSoundGuard());

  // Online multiplayer integration
  const online = useOnlineCheckers();
  const lastProcessedMoveCountRef = useRef<number>(0);

  // Moving piece animation state
  const [animatingMove, setAnimatingMove] = useState<AnimatingMove | null>(null);
  const [promotedSquare, setPromotedSquare] = useState<number | null>(null);
  const [capturedPhantom, setCapturedPhantom] = useState<{
    idx: number;
    player: PlatformPlayer;
    wasKing: boolean;
    id: number;
  } | null>(null);
  const animTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const promoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const captureTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const moveCounterRef = useRef<number>(0);

  const {
    triggerWave,
    clearShockwave,
    getCellEffects,
    boardKickClass,
    boardKickStyle,
  } = useBoardShockwave(8, 8);

  const triggerSlideAnimation = useCallback((from: number, to: number, moveId?: number) => {
    if (animTimerRef.current) {
      clearTimeout(animTimerRef.current);
    }
    const id = moveId ?? ++moveCounterRef.current;
    setAnimatingMove({ from, to, id });
    try {
      soundManager.play("checkersSlide");
    } catch {
      // Audio error ignored
    }
    animTimerRef.current = setTimeout(() => {
      setAnimatingMove(null);
    }, 280);
  }, []);

  const cancelBotRequest = useCallback(() => {
    botAbortControllerRef.current?.abort();
    resultSoundGuardRef.current.reset();
  }, []);

  useEffect(() => {
    void soundManager.preloadResultSounds();
  }, []);

  useEffect(() => {
    return () => {
      if (animTimerRef.current) clearTimeout(animTimerRef.current);
      if (promoTimerRef.current) clearTimeout(promoTimerRef.current);
      if (captureTimerRef.current) clearTimeout(captureTimerRef.current);
    };
  }, []);

  // Initial lifecycle synchronization
  useEffect(() => {
    onLifecycleChange?.("pre-game");
  }, [onLifecycleChange]);

  const isOnlineMode = sessionConfig.mode === "online";

  // Derive active game state depending on mode
  const currentBoard: readonly Piece[] = isOnlineMode
    ? (online.gameState?.board as readonly Piece[] | undefined) ?? state.board
    : state.board;

  const currentPlayer: PlatformPlayer = isOnlineMode
    ? online.gameState?.currentPlayer ?? "orange"
    : state.currentPlayer;

  const currentStatus = isOnlineMode
    ? online.gameState?.status ?? "waiting"
    : state.status;

  const currentWinner = isOnlineMode
    ? online.gameState?.winner ?? null
    : state.winner;

  const currentActivePiece = isOnlineMode
    ? online.gameState?.activePiece ?? null
    : state.activePiece;

  const currentOrangeCaptures = isOnlineMode
    ? online.gameState?.orangeCaptures ?? 0
    : state.orangeCaptures;

  const currentBlueCaptures = isOnlineMode
    ? online.gameState?.blueCaptures ?? 0
    : state.blueCaptures;

  const currentLastMove = isOnlineMode
    ? online.gameState?.lastMove ?? null
    : state.lastMove;

  // Perspective inversion: Blue player plays from bottom perspective in online mode
  const isFlippedPerspective = isOnlineMode && online.myRole === "blue";

  // Synchronize active player turn with shell ambient turn aura
  useEffect(() => {
    if (inModeSelection || currentStatus !== "in_progress") {
      onTurnChange?.(null);
      return;
    }
    if (isOnlineMode && (!online.gameState || online.connectionState !== "in_game")) {
      onTurnChange?.(null);
      return;
    }
    onTurnChange?.(currentPlayer === "orange" ? "X" : "O");
  }, [
    inModeSelection,
    currentStatus,
    isOnlineMode,
    online.gameState,
    online.connectionState,
    currentPlayer,
    onTurnChange,
  ]);

  // Observe board diffs across Local, Bot, and Online modes for kinetic recoil, captures & crowns
  const prevObservedBoardRef = useRef<readonly Piece[]>(currentBoard);
  const prevObservedStatusRef = useRef<string>(currentStatus);
  const isMountedCheckersRef = useRef(true);

  useEffect(() => {
    isMountedCheckersRef.current = true;
    return () => {
      isMountedCheckersRef.current = false;
    };
  }, []);

  useEffect(() => {
    const prev = prevObservedBoardRef.current;
    const prevStatus = prevObservedStatusRef.current;
    prevObservedBoardRef.current = currentBoard;
    prevObservedStatusRef.current = currentStatus;

    let addedIdx: number | null = null;
    let addedCount = 0;
    const removedIndices: number[] = [];

    for (let i = 0; i < currentBoard.length; i += 1) {
      if (prev[i] === EMPTY && currentBoard[i] !== EMPTY) {
        addedIdx = i;
        addedCount += 1;
      } else if (prev[i] !== EMPTY && currentBoard[i] === EMPTY) {
        removedIndices.push(i);
      }
    }

    const wonNow = prevStatus !== "won" && currentStatus === "won";

    // Full board reset
    if (addedCount > 1 || removedIndices.length > 2) {
      const rafId = window.requestAnimationFrame(() => {
        if (!isMountedCheckersRef.current) return;
        clearShockwave();
        setCapturedPhantom(null);
        setPromotedSquare(null);
      });
      return () => window.cancelAnimationFrame(rafId);
    }

    if (addedCount === 1 && addedIdx !== null) {
      const movedPiece = currentBoard[addedIdx];
      const mover = getPiecePlayer(movedPiece);
      const r = Math.floor(addedIdx / 8);
      const c = addedIdx % 8;
      const visualR = isFlippedPerspective ? 7 - r : r;
      const visualC = isFlippedPerspective ? 7 - c : c;

      // Identify captured opponent piece (removed piece belonging to other player)
      let capturedIdx: number | null = null;
      let capturedPiece: Piece = EMPTY;
      let fromWasKing = false;

      for (const remIdx of removedIndices) {
        const remPiece = prev[remIdx];
        if (getPiecePlayer(remPiece) === mover) {
          fromWasKing = isKing(remPiece);
        } else {
          capturedIdx = remIdx;
          capturedPiece = remPiece;
        }
      }

      const justPromoted = isKing(movedPiece) && !fromWasKing;
      const wasCapture = capturedIdx !== null;

      window.requestAnimationFrame(() => {
        if (!isMountedCheckersRef.current) return;

        triggerWave({
          origins: [{ row: visualR, col: visualC }],
          kickScale: wasCapture ? 1.35 : 0.9,
        });

        if (wasCapture && capturedIdx !== null) {
          const capPlayer = getPiecePlayer(capturedPiece) ?? (mover === "orange" ? "blue" : "orange");
          setCapturedPhantom({
            idx: capturedIdx,
            player: capPlayer,
            wasKing: isKing(capturedPiece),
            id: Date.now(),
          });
          if (captureTimerRef.current) clearTimeout(captureTimerRef.current);
          captureTimerRef.current = setTimeout(() => {
            if (isMountedCheckersRef.current) setCapturedPhantom(null);
          }, 260);
        }

        if (justPromoted) {
          setPromotedSquare(addedIdx);
          if (promoTimerRef.current) clearTimeout(promoTimerRef.current);
          promoTimerRef.current = setTimeout(() => {
            if (isMountedCheckersRef.current) setPromotedSquare(null);
          }, 680);
        }

        if (wonNow) {
          haptics.win();
        } else if (wasCapture || justPromoted) {
          haptics.impact();
        } else {
          haptics.place();
        }
      });
    } else if (wonNow) {
      window.requestAnimationFrame(() => {
        haptics.win();
      });
    }
  }, [currentBoard, currentStatus, isFlippedPerspective, triggerWave, clearShockwave]);

  // Active state wrapper to pass to move generator
  const activeState: CheckersState = {
    board: currentBoard,
    currentPlayer,
    status: currentStatus === "in_progress" ? "in_progress" : currentStatus === "won" ? "won" : "draw",
    winner: currentWinner,
    activePiece: currentActivePiece,
    orangeCaptures: currentOrangeCaptures,
    blueCaptures: currentBlueCaptures,
    moveCount: isOnlineMode ? (online.gameState?.moveCount ?? 0) : state.moveCount,
    lastMove: currentLastMove,
  };

  const validMoves = getValidMoves(activeState);
  const hasForcedJumps = validMoves.length > 0 && validMoves[0].isJump;

  // Valid moves available specifically for selected square
  const validDestinations = selectedSquare !== null
    ? getValidMovesForSquare(activeState, selectedSquare)
    : [];

  const validDestinationIndices = new Set(validDestinations.map((m) => m.to));

  // Determine if local player is allowed to interact
  const isInteractionLocked = Boolean(
    inModeSelection ||
    currentStatus !== "in_progress" ||
    (sessionConfig.mode === "vs-bot" && currentPlayer === "blue") ||
    (isOnlineMode && (!online.isMyTurn || online.isMatchPaused))
  );

  // Handle local and bot move execution
  const executeLocalMove = useCallback(
    (from: number, to: number) => {
      triggerSlideAnimation(from, to);
      dispatch({ type: "MOVE", from, to });
      setSelectedSquare(null);
    },
    [triggerSlideAnimation]
  );

  // Handle square clicks
  const handleSquareClick = (index: number) => {
    if (isInteractionLocked) return;

    const piece = currentBoard[index];
    const isMyPiece = piece !== EMPTY && getPiecePlayer(piece) === currentPlayer;

    // 1. If clicking a highlighted destination for currently selected piece -> execute move!
    if (selectedSquare !== null && validDestinationIndices.has(index)) {
      if (isOnlineMode) {
        triggerSlideAnimation(selectedSquare, index);
        online.sendMove(selectedSquare, index);
        setSelectedSquare(null);
      } else {
        executeLocalMove(selectedSquare, index);
      }
      return;
    }

    // 2. If in multi-jump sequence, cannot select any piece other than activePiece
    if (currentActivePiece !== null) {
      if (index === currentActivePiece) {
        setSelectedSquare(index);
      }
      return;
    }

    // 3. If clicking a piece belonging to current player that has legal moves
    if (isMyPiece) {
      const movesForThisPiece = getValidMovesForSquare(activeState, index);
      if (movesForThisPiece.length > 0) {
        setSelectedSquare(index);
        return;
      }
    }

    // 4. Clicked outside valid targets or non-movable piece
    setSelectedSquare(null);
  };

  // Bot automation loop for vs-bot mode
  useEffect(() => {
    if (
      sessionConfig.mode !== "vs-bot" ||
      inModeSelection ||
      state.status !== "in_progress" ||
      state.currentPlayer !== "blue"
    ) {
      return;
    }

    const abortController = new AbortController();
    botAbortControllerRef.current = abortController;

    void requestBotMove(state, "blue", {
      difficulty: sessionConfig.difficulty,
      delayMs: 380,
      signal: abortController.signal,
    })
      .then((botMove) => {
        if (abortController.signal.aborted || !botMove) return;
        executeLocalMove(botMove.from, botMove.to);
      })
      .catch(() => {
        // Aborted naturally
      });

    return () => {
      abortController.abort();
    };
  }, [
    sessionConfig.mode,
    sessionConfig.difficulty,
    inModeSelection,
    state,
    executeLocalMove,
  ]);

  // Online move observer: plays checkersSlide and animates piece when opponent moves
  useEffect(() => {
    if (!isOnlineMode || !online.gameState) {
      lastProcessedMoveCountRef.current = 0;
      return;
    }
    const currentMoveCount = online.gameState.moveCount;
    if (currentMoveCount > lastProcessedMoveCountRef.current) {
      const isInitial = lastProcessedMoveCountRef.current === 0;
      lastProcessedMoveCountRef.current = currentMoveCount;
      if (!isInitial && online.gameState.lastMove) {
        const { from, to } = online.gameState.lastMove;
        triggerSlideAnimation(from, to, currentMoveCount);
      }
    }
  }, [isOnlineMode, online.gameState, triggerSlideAnimation]);

  // Online result sound trigger
  useEffect(() => {
    if (!isOnlineMode || !online.gameState) return;
    const { status, winner } = online.gameState;

    if (status === "won" || status === "draw") {
      const soundType: ResultSound | null =
        status === "won"
          ? online.myRole === winner
            ? "victory"
            : "lose"
          : null;
      const claimed = onlineResultSoundGuardRef.current.claim(soundType);
      if (claimed === "victory") soundManager.playVictory();
      if (claimed === "lose") soundManager.playLose();
    } else {
      onlineResultSoundGuardRef.current.reset();
    }
  }, [isOnlineMode, online.gameState, online.myRole]);

  // Local result sound trigger
  useEffect(() => {
    if (isOnlineMode) return;

    if (state.status === "won" || state.status === "draw") {
      const soundType = getResultSound({
        mode: sessionConfig.mode === "vs-bot" ? "vs-bot" : "1v1",
        winner: state.winner,
        humanPlayer: "orange",
      });
      const claimed = resultSoundGuardRef.current.claim(soundType);
      if (claimed === "victory") soundManager.playVictory();
      if (claimed === "lose") soundManager.playLose();
    } else {
      resultSoundGuardRef.current.reset();
    }
  }, [isOnlineMode, state.status, state.winner, sessionConfig.mode]);

  // Handle local match game over popup
  useEffect(() => {
    if (isOnlineMode) return;

    if (state.status === "won" || state.status === "draw") {
      const timer = setTimeout(() => {
        setShowResultPopup(true);
        setIsPopupDismissed(false);
      }, 700);
      onLifecycleChange?.("finished");
      onGameOver?.({
        winner: state.winner ?? "draw",
        score: state.winner === "orange" ? state.orangeCaptures * 100 : state.blueCaptures * 100,
        details: {
          moveCount: state.moveCount,
          orangeCaptures: state.orangeCaptures,
          blueCaptures: state.blueCaptures,
        },
      });
      return () => clearTimeout(timer);
    }
  }, [
    isOnlineMode,
    state.status,
    state.winner,
    state.moveCount,
    state.orangeCaptures,
    state.blueCaptures,
    onGameOver,
    onLifecycleChange,
  ]);

  // Handle online match game over popup
  useEffect(() => {
    if (!isOnlineMode || !online.gameState) return;
    const { status, winner, orangeCaptures, blueCaptures, moveCount } = online.gameState;

    if (status === "won" || status === "draw") {
      const timer = setTimeout(() => {
        setShowResultPopup(true);
        setIsPopupDismissed(false);
      }, 700);
      onLifecycleChange?.("finished");
      onGameOver?.({
        winner: winner ?? "draw",
        score: winner === "orange" ? orangeCaptures * 100 : blueCaptures * 100,
        details: { moveCount, orangeCaptures, blueCaptures },
      });
      return () => clearTimeout(timer);
    }
  }, [isOnlineMode, online.gameState, onGameOver, onLifecycleChange]);

  // Reset or start new match
  const startFreshMatch = useCallback(
    (startingRole?: PlatformPlayer) => {
      cancelBotRequest();
      clearShockwave();
      setCapturedPhantom(null);
      setPromotedSquare(null);
      const starter = startingRole ?? consumeStartingPlayer("checkers");
      dispatch({ type: "RESET", startingPlayer: starter });
      setSelectedSquare(null);
      setShowResultPopup(false);
      setIsPopupDismissed(false);
      onLifecycleChange?.("playing");
      onScoreUpdate?.(0);
    },
    [cancelBotRequest, clearShockwave, onLifecycleChange, onScoreUpdate]
  );

  // Mode Selection Handlers
  const handleSelectSimpleMode = useCallback(
    (modeId: string) => {
      cancelBotRequest();

      if (modeId === "1v1") {
        online.disconnect();
        setSessionConfig({ mode: "1v1", difficulty: "medium" });
        setInModeSelection(false);
        startFreshMatch();
        return;
      }

      if (modeId === "online") {
        setSessionConfig({ mode: "online", difficulty: "medium" });
        setInModeSelection(false);
        setShowResultPopup(false);
        setIsPopupDismissed(false);
        onLifecycleChange?.("playing");
        onScoreUpdate?.(0);
        online.connect();
        return;
      }
    },
    [cancelBotRequest, online, startFreshMatch, onLifecycleChange, onScoreUpdate]
  );

  const handleSelectConfiguredMode = useCallback(
    (_modeId: string, configValue: string) => {
      cancelBotRequest();
      online.disconnect();
      setSessionConfig({
        mode: "vs-bot",
        difficulty: configValue as BotDifficulty,
      });
      setInModeSelection(false);
      startFreshMatch();
    },
    [cancelBotRequest, online, startFreshMatch]
  );

  const handleReturnToModes = useCallback(() => {
    cancelBotRequest();
    clearShockwave();
    setCapturedPhantom(null);
    setPromotedSquare(null);
    online.leaveRoom();
    setSessionConfig({ mode: "1v1", difficulty: "medium" });
    setInModeSelection(true);
    setShowResultPopup(false);
    setIsPopupDismissed(false);
    onLifecycleChange?.("pre-game");
    onTurnChange?.(null);
  }, [cancelBotRequest, clearShockwave, online, onLifecycleChange, onTurnChange]);

  // Connect platform pause/restart controller
  const startFreshMatchRef = useRef(startFreshMatch);
  useEffect(() => {
    startFreshMatchRef.current = startFreshMatch;
  });

  useEffect(() => {
    const controller: IGameController = {
      restart: () => startFreshMatchRef.current(),
    };
    onReady(controller);
  }, [onReady]);

  // Clean up on cartridge unmount
  const onlineRef = useRef(online);
  useEffect(() => {
    onlineRef.current = online;
  });

  useEffect(() => {
    return () => {
      cancelBotRequest();
      onlineRef.current.disconnect();
    };
  }, [cancelBotRequest]);

  // Mode selection screen: board and HUD remain unrendered until mode is chosen
  if (inModeSelection) {
    return (
      <div className="relative flex flex-col items-center justify-center w-full min-h-[500px] p-3 sm:p-4 select-none">
        <GameModeSelector
          gameTitle="Checkers"
          modes={CHECKERS_MODES}
          footer={PLAYER_COLOR_FOOTER}
          onSelectMode={handleSelectSimpleMode}
          onSelectConfiguredMode={handleSelectConfiguredMode}
          onScreenChange={(screen) =>
            onLifecycleChange?.(screen === "config" ? "configuration" : "pre-game")
          }
        />
      </div>
    );
  }

  // Online match lobby screen when not yet in-game
  if (
    !inModeSelection &&
    isOnlineMode &&
    (!online.gameState ||
      (online.connectionState !== "in_game" &&
        online.connectionState !== "game_over"))
  ) {
    return (
      <div className="relative w-full h-full flex flex-col items-center justify-center p-4">
        <OnlineMatchLobby
          gameTitle="Checkers"
          subtitle="Play classic 8x8 Checkers with a friend"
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

  return (
    <div className="ck-game-root relative w-full h-full flex flex-col items-center justify-between max-w-xl mx-auto p-3 sm:p-4 select-none">
      {/* ─── Header Status & Captures Banner ──────────────────────────── */}
      <header className="w-full flex items-center justify-between gap-2 mb-2.5">
        {/* Blue Side Status Pill */}
        <div
          className={`flex items-center gap-2 px-3 py-1.5 rounded-xl border transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
            currentStatus === "in_progress" && currentPlayer === "blue"
              ? "bg-[#eff6ff] border-[#93c5fd] scale-[1.03] shadow-xs opacity-100"
              : "bg-white/85 border-[#e6e3dc] scale-[0.98] opacity-75"
          }`}
        >
          <span className="w-3 h-3 rounded-full bg-[#2563eb] shrink-0" />
          <div className="flex flex-col">
            <span className="text-xs font-semibold text-[#1c1917] leading-none">
              Blue {sessionConfig.mode === "vs-bot" ? "(Bot)" : ""}
            </span>
            <span className="text-[10px] text-[#6b665f] mt-0.5 tabular-nums">
              Captured: {currentBlueCaptures}
            </span>
          </div>
          {currentStatus === "in_progress" && currentPlayer === "blue" && (
            <span className="relative flex h-2 w-2 shrink-0" aria-hidden="true">
              <span className="animate-ping motion-reduce:animate-none absolute inline-flex h-full w-full rounded-full bg-[#2563eb] opacity-75" />
              <span className="relative inline-flex rounded-full h-2 w-2 bg-[#2563eb]" />
            </span>
          )}
        </div>

        {/* Center Match Status */}
        <div className="flex flex-col items-center">
          {hasForcedJumps && currentStatus === "in_progress" && (
            <span className="text-[10px] font-bold text-amber-700 bg-amber-50 px-2 py-0.5 rounded-full border border-amber-200 uppercase tracking-wide animate-pulse">
              Jump Required
            </span>
          )}
          {currentActivePiece !== null && (
            <span className="text-[10px] font-semibold text-blue-700 bg-blue-50 px-2 py-0.5 rounded-full border border-blue-200 mt-0.5">
              Multi-Jump Active
            </span>
          )}
          {currentStatus === "in_progress" && !hasForcedJumps && currentActivePiece === null && (
            <span className="text-[11px] font-medium text-[#6b665f]">
              {currentPlayer === "orange" ? "Orange Turn" : "Blue Turn"}
            </span>
          )}
          {/* Online 1-Minute Move Timer */}
          {isOnlineMode && currentStatus === "in_progress" && !online.isMatchPaused && online.turnSecondsRemaining !== null && (
            <div
              className={`flex items-center gap-1 text-[11px] font-mono font-bold px-2 py-0.5 rounded-full border mt-0.5 shadow-2xs transition-colors ${
                online.turnSecondsRemaining <= 10
                  ? "bg-red-50 text-red-600 border-red-200 animate-pulse"
                  : "bg-stone-50 text-stone-700 border-stone-200"
              }`}
            >
              <span className="text-[10px]">⏱</span>
              <span>
                {Math.floor(online.turnSecondsRemaining / 60)}:
                {String(online.turnSecondsRemaining % 60).padStart(2, "0")}
              </span>
            </div>
          )}
        </div>

        {/* Orange Side Status Pill */}
        <div
          className={`flex items-center gap-2 text-right px-3 py-1.5 rounded-xl border transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
            currentStatus === "in_progress" && currentPlayer === "orange"
              ? "bg-[#fff7ed] border-[#fdba74] scale-[1.03] shadow-xs opacity-100"
              : "bg-white/85 border-[#e6e3dc] scale-[0.98] opacity-75"
          }`}
        >
          {currentStatus === "in_progress" && currentPlayer === "orange" && (
            <span className="relative flex h-2 w-2 shrink-0" aria-hidden="true">
              <span className="animate-ping motion-reduce:animate-none absolute inline-flex h-full w-full rounded-full bg-[#e0530a] opacity-75" />
              <span className="relative inline-flex rounded-full h-2 w-2 bg-[#e0530a]" />
            </span>
          )}
          <div className="flex flex-col items-end">
            <span className="text-xs font-semibold text-[#1c1917] leading-none">
              Orange
            </span>
            <span className="text-[10px] text-[#6b665f] mt-0.5 tabular-nums">
              Captured: {currentOrangeCaptures}
            </span>
          </div>
          <span className="w-3 h-3 rounded-full bg-[#e0530a] shrink-0" />
        </div>
      </header>

      {/* ─── Disconnect Grace Warning Banner (Online Mode) ─────────────── */}
      {isOnlineMode && online.isMatchPaused && (
        <div className="w-full bg-amber-500/10 border border-amber-500/20 text-amber-800 px-3 py-2 rounded-xl text-xs text-center font-medium mb-2 animate-pulse">
          Opponent disconnected. Forfeiting in {online.disconnectGraceSecondsRemaining}s...
        </div>
      )}

      {/* ─── Move Slide Animation Keyframes ───────────────────────────── */}
      <style>{`
        @keyframes checkersSlide {
          0% {
            transform: translate(var(--slide-x), var(--slide-y)) scale(1.08);
          }
          100% {
            transform: translate(0, 0) scale(1);
          }
        }
        .animate-checkers-slide {
          animation: checkersSlide 260ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
          will-change: transform;
        }
      `}</style>

      {/* ─── 8x8 Board Container ────────────────────────────────────────── */}
      <main className="w-full flex-1 min-h-0 flex items-center justify-center p-1 sm:p-2">
        <div
          className={`ck-board-frame ttt-board-frame relative aspect-square bg-white/95 p-2.5 sm:p-3 rounded-2xl sm:rounded-3xl border border-[#e6e3dc] overflow-hidden ${boardKickClass}`}
          style={boardKickStyle}
        >
          <div className="relative z-[5] grid grid-cols-8 grid-rows-8 w-full h-full rounded-xl overflow-hidden border border-[#d6cec0]">
            {Array.from({ length: 64 }, (_, renderIndex) => {
              // Handle perspective flipping for Blue in online mode
              const rawRow = Math.floor(renderIndex / 8);
              const rawCol = renderIndex % 8;

              const r = isFlippedPerspective ? 7 - rawRow : rawRow;
              const c = isFlippedPerspective ? 7 - rawCol : rawCol;
              const squareIndex = toIndex(r, c);

              const isDarkSquare = (r + c) % 2 === 1;
              const piece = currentBoard[squareIndex];
              const piecePlayer = getPiecePlayer(piece);
              const isPieceKing = isKing(piece);

              const isSelected = selectedSquare === squareIndex;
              const isTarget = validDestinationIndices.has(squareIndex);
              const isTargetJump = isTarget && validDestinations.find((m) => m.to === squareIndex)?.isJump;
              const isLastMoveSource = currentLastMove?.from === squareIndex;
              const isLastMoveDest = currentLastMove?.to === squareIndex;
              const isNewlyPromoted = promotedSquare === squareIndex;
              const isPhantomHere = capturedPhantom?.idx === squareIndex;

              const fx = getCellEffects(rawRow, rawCol);

              const isMovablePiece =
                !isInteractionLocked &&
                piece !== EMPTY &&
                piecePlayer === currentPlayer &&
                (currentActivePiece === null || currentActivePiece === squareIndex) &&
                getValidMovesForSquare(activeState, squareIndex).length > 0;

              const isCurrentlySliding = animatingMove !== null && animatingMove.to === squareIndex;
              let slideStyle: React.CSSProperties | undefined;
              if (isCurrentlySliding && animatingMove) {
                const fromR = Math.floor(animatingMove.from / 8);
                const fromC = animatingMove.from % 8;
                const toR = Math.floor(animatingMove.to / 8);
                const toC = animatingMove.to % 8;

                const fromRenderedRow = isFlippedPerspective ? 7 - fromR : fromR;
                const fromRenderedCol = isFlippedPerspective ? 7 - fromC : fromC;
                const toRenderedRow = isFlippedPerspective ? 7 - toR : toR;
                const toRenderedCol = isFlippedPerspective ? 7 - toC : toC;

                const deltaXPercent = (fromRenderedCol - toRenderedCol) * 100;
                const deltaYPercent = (fromRenderedRow - toRenderedRow) * 100;

                slideStyle = {
                  ["--slide-x" as string]: `${deltaXPercent}%`,
                  ["--slide-y" as string]: `${deltaYPercent}%`,
                };
              }

              return (
                <button
                  key={renderIndex}
                  type="button"
                  onClick={() => handleSquareClick(squareIndex)}
                  disabled={isInteractionLocked && !isTarget}
                  aria-label={`Square row ${r + 1} column ${c + 1}`}
                  className={`relative flex items-center justify-center transition-colors ${fx.motionClass} ${
                    isDarkSquare
                      ? isSelected
                        ? "bg-[#7c583c]"
                        : isLastMoveSource || isLastMoveDest
                        ? "bg-[#6d4e37]"
                        : "bg-[#5c402c]"
                      : "bg-[#f3eee4]"
                  } ${isTarget || isMovablePiece ? "cursor-pointer" : "cursor-default"}`}
                  style={fx.motionStyle}
                >
                  {/* King promotion borderless golden radial shimmer */}
                  {isNewlyPromoted && (
                    <span
                      className="checkers-crown-shimmer pointer-events-none absolute inset-0 z-20"
                      style={{
                        background:
                          "radial-gradient(circle, rgba(251, 191, 36, 0.72) 0%, rgba(251, 191, 36, 0.18) 52%, transparent 78%)",
                      }}
                      aria-hidden="true"
                    />
                  )}

                  {/* Square Move Destination Indicator */}
                  {isTarget && (
                    <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-10">
                      <div
                        className={`rounded-full transition-transform animate-pulse ${
                          isTargetJump
                            ? "w-5 h-5 sm:w-6 sm:h-6 bg-amber-400/90 ring-4 ring-amber-300/60 shadow-lg"
                            : "w-3.5 h-3.5 sm:w-4 sm:h-4 bg-emerald-400/80 ring-2 ring-emerald-300/40"
                        }`}
                      />
                    </div>
                  )}

                  {/* Dissolving Captured Piece Phantom */}
                  {isPhantomHere && capturedPhantom && (
                    <div
                      key={`captured-${capturedPhantom.id}`}
                      className={`checkers-capture-dissolve pointer-events-none absolute w-[80%] h-[80%] rounded-full flex items-center justify-center z-20 ${
                        capturedPhantom.player === "orange"
                          ? "bg-gradient-to-b from-[#ff6b2b] to-[#c23e00] border-2 border-[#ff8c57]"
                          : "bg-gradient-to-b from-[#3b82f6] to-[#1d4ed8] border-2 border-[#60a5fa]"
                      }`}
                      aria-hidden="true"
                    >
                      {capturedPhantom.wasKing && (
                        <CrownIcon className="w-3.5 h-3.5 text-amber-200" />
                      )}
                    </div>
                  )}

                  {/* Piece Representation */}
                  {piece !== EMPTY && (
                    <div
                      key={isCurrentlySliding ? `sliding-${animatingMove?.id}` : undefined}
                      style={slideStyle}
                      className={`relative w-[82%] h-[82%] rounded-full flex items-center justify-center shadow-[0_3px_6px_rgba(0,0,0,0.28),inset_0_1px_1px_rgba(255,255,255,0.35)] ${
                        isCurrentlySliding
                          ? "animate-checkers-slide z-30"
                          : "transition-transform duration-200 ease-[cubic-bezier(0.34,1.56,0.64,1)]"
                      } ${
                        piecePlayer === "orange"
                          ? "bg-gradient-to-b from-[#ff6b2b] to-[#c23e00] text-amber-100 border-2 border-[#ff8c57]"
                          : "bg-gradient-to-b from-[#3b82f6] to-[#1d4ed8] text-blue-100 border-2 border-[#60a5fa]"
                      } ${
                        isSelected
                          ? "scale-[1.08] -translate-y-0.5 ring-4 ring-amber-400 z-20"
                          : isMovablePiece
                          ? "hover:scale-105 active:scale-95 ring-2 ring-white/55"
                          : ""
                      }`}
                    >
                      {/* Inner Concentric Grooves for Tactile Checker Token */}
                      <div className="w-[66%] h-[66%] rounded-full border border-white/35 shadow-[inset_0_1px_2px_rgba(0,0,0,0.18)] flex items-center justify-center pointer-events-none">
                        {isPieceKing && (
                          <CrownIcon
                            className={`w-4 h-4 sm:w-5 sm:h-5 text-amber-200 drop-shadow ${
                              isNewlyPromoted ? "checkers-crown-drop" : ""
                            }`}
                          />
                        )}
                      </div>
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </main>

      {/* ─── Footer Controls ───────────────────────────────────────────── */}
      <footer className="w-full flex items-center justify-between text-xs text-[#6b665f] mt-1.5 px-2">
        <TactileSurface
          as="button"
          type="button"
          onClick={handleReturnToModes}
          className="tactile-btn px-3 py-1.5 rounded-xl bg-white/85 hover:bg-white text-[#1c1917] font-medium border border-[#e6e3dc]"
        >
          <span className="relative z-10">Modes</span>
        </TactileSurface>

        <span className="text-[11px] font-medium">
          {sessionConfig.mode === "1v1"
            ? "Local Match"
            : sessionConfig.mode === "vs-bot"
            ? `Bot (${sessionConfig.difficulty})`
            : `Online (${online.myRole ?? "Spectating"})`}
        </span>

        <TactileSurface
          as="button"
          type="button"
          onClick={() => startFreshMatch()}
          className="tactile-btn px-3 py-1.5 rounded-xl bg-white/85 hover:bg-white text-[#1c1917] font-medium border border-[#e6e3dc]"
        >
          <span className="relative z-10">Reset</span>
        </TactileSurface>
      </footer>

      {/* ─── Result Popup ──────────────────────────────────────────────── */}
      {showResultPopup && !isPopupDismissed && (
        <GameResultPopup
          resultText={
            isOnlineMode && online.resultReason === "timeout"
              ? online.isWinner
                ? "Won on Time!"
                : "Timed Out"
              : isOnlineMode && online.resultReason === "disconnect_forfeit"
              ? online.isWinner
                ? "Opponent Forfeited"
                : "Match Forfeited"
              : currentWinner === "orange"
              ? "Orange Won!"
              : currentWinner === "blue"
              ? "Blue Won!"
              : "Match Draw"
          }
          accentColor={
            currentWinner === "orange"
              ? "#e0530a"
              : currentWinner === "blue"
              ? "#2563eb"
              : null
          }
          onPlayAgain={() => {
            soundManager.play("buttonClick");
            if (isOnlineMode) {
              online.requestRematch();
            } else {
              startFreshMatch();
            }
          }}
          onClose={() => setIsPopupDismissed(true)}
          onHome={handleReturnToModes}
          playAgainText={
            isOnlineMode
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
