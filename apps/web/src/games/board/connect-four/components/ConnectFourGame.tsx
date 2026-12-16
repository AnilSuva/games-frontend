"use client";

import { useEffect, useMemo, useReducer, useCallback, useRef, useState } from "react";
import type { GameHostProps, IGameController } from "@/games/common/types";
import { GameModeSelector, type GameModeOption } from "@/components/game-ui/GameModeSelector";
import { GameResultPopup } from "@/components/game-ui/GameResultPopup";
import { createInitialState, connectFourReducer } from "../logic/reducer";
import { requestBotMove, terminateBotWorker, type BotDifficulty } from "../bot/botService";
import { consumeStartingPlayer } from "@/games/common/startingPlayer";
import { ConnectFourCell } from "./ConnectFourCell";
import { ConnectFourDisc } from "./ConnectFourDisc";
import { WinningLine } from "./WinningLine";
import { soundManager } from "@/platform/audio";
import { getLandingRow, isColumnFull, isValidColumn } from "../logic/rules";
import {
  calculateRowGeometry,
  createInitialDropPhysics,
  stepDropPhysics,
} from "../logic/dropPhysics";
import { COLUMNS, ROWS, type Player } from "../logic/types";
import { createResultSoundGuard, getResultSound } from "@/games/common/resultSound";
import { useOnlineConnectFour } from "@/platform/multiplayer/useOnlineConnectFour";
import { OnlineMatchLobby } from "@/components/game-ui/OnlineMatchLobby";
import { useBoardShockwave } from "@/components/game-ui/tactile/useBoardShockwave";
import { haptics } from "@/platform/haptics/haptics";

interface SessionConfig {
  mode: "1v1" | "vs-bot" | "online";
  difficulty: BotDifficulty;
}

interface ActiveDrop {
  column: number;
  targetRow: number;
  player: Player;
  targetY: number;
  startY: number;
}

const CONNECT_FOUR_MODES: GameModeOption[] = [
  { id: "1v1", label: "Local 1v1" },
  {
    id: "bot",
    label: "You vs Bot",
    config: {
      title: "Select Difficulty",
      subtitle: "Bot reaction speed and strategy",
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
      Orange
    </span>
    <span>vs</span>
    <span className="flex items-center gap-1.5 font-medium">
      <span className="w-2 h-2 rounded-full bg-[#2563eb]" />
      Blue
    </span>
  </div>
);

export default function ConnectFourGame({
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

  const [state, dispatch] = useReducer(connectFourReducer, undefined, createInitialState);
  const [activeDrop, setActiveDrop] = useState<ActiveDrop | null>(null);
  const [dropStartY, setDropStartY] = useState<number>(0);
  const [hoveredCol, setHoveredCol] = useState<number | null>(null);
  const [focusedCol, setFocusedCol] = useState<number | null>(null);

  const isDropActiveRef = useRef<boolean>(false);
  const fallingDiscRef = useRef<HTMLDivElement | null>(null);
  const animFrameIdRef = useRef<number | null>(null);
  const botAbortControllerRef = useRef<AbortController | null>(null);
  const columnRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const resultSoundGuardRef = useRef(createResultSoundGuard());
  const onlineResultSoundGuardRef = useRef(createResultSoundGuard());

  // Online multiplayer integration
  const online = useOnlineConnectFour();
  const lastProcessedMoveCountRef = useRef<number>(0);

  const {
    triggerWave,
    clearShockwave,
    getCellEffects,
    boardKickClass,
    boardKickStyle,
  } = useBoardShockwave(ROWS, COLUMNS);
  const prevVisibleBoardRef = useRef<(Player | null)[]>(Array(42).fill(null));
  const prevMatchOverRef = useRef<boolean>(false);
  const isMountedRef = useRef<boolean>(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  /**
   * Cancels any in-flight bot request and animation frame, and clears the
   * active-drop state. Call this before every mode transition or match reset.
   */
  const cleanupActiveSession = useCallback(() => {
    botAbortControllerRef.current?.abort();
    if (animFrameIdRef.current) {
      cancelAnimationFrame(animFrameIdRef.current);
      animFrameIdRef.current = null;
    }
    isDropActiveRef.current = false;
    setActiveDrop(null);
    clearShockwave();
    setHoveredCol(null);
    setFocusedCol(null);
  }, [clearShockwave]);

  useEffect(() => {
    void soundManager.preloadResultSounds();
  }, []);

  useEffect(() => {
    return () => {
      botAbortControllerRef.current?.abort();
      terminateBotWorker();
      if (animFrameIdRef.current) {
        cancelAnimationFrame(animFrameIdRef.current);
      }
    };
  }, []);

  const handleColumnKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLButtonElement>, currentCol: number) => {
      let targetCol = currentCol;
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        targetCol = Math.max(0, currentCol - 1);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        targetCol = Math.min(6, currentCol + 1);
      } else if (e.key === "Home") {
        e.preventDefault();
        targetCol = 0;
      } else if (e.key === "End") {
        e.preventDefault();
        targetCol = 6;
      }

      if (targetCol !== currentCol) {
        columnRefs.current[targetCol]?.focus();
      }
    },
    []
  );

  useEffect(() => {
    onLifecycleChange?.("pre-game");
  }, [onLifecycleChange]);

  const isGameOver = state.status === "won" || state.status === "draw";

  const isOnlineGameOver =
    sessionConfig.mode === "online" &&
    (online.gameState?.status === "won" || online.gameState?.status === "draw");

  useEffect(() => {
    const gameOver = sessionConfig.mode === "online" ? isOnlineGameOver : isGameOver;
    if (!gameOver) return;
    const timer = setTimeout(() => {
      setShowResultPopup(true);
    }, 1200);
    return () => clearTimeout(timer);
  }, [isGameOver, isOnlineGameOver, sessionConfig.mode]);

  useEffect(() => {
    if (inModeSelection) {
      onTurnChange?.(null);
      return;
    }

    if (sessionConfig.mode === "online") {
      if (online.gameState && online.connectionState === "in_game" && !isOnlineGameOver) {
        onTurnChange?.(online.gameState.currentPlayer === "R" ? "X" : "O");
      } else {
        onTurnChange?.(null);
      }
    } else {
      if (isGameOver) {
        onTurnChange?.(null);
      } else {
        onTurnChange?.(state.currentPlayer === "R" ? "X" : "O");
      }
    }
  }, [
    inModeSelection,
    isGameOver,
    isOnlineGameOver,
    state.currentPlayer,
    sessionConfig.mode,
    online.gameState,
    online.connectionState,
    onTurnChange,
  ]);

  // Online move observer: triggers drop animation when server broadcasts a move
  useEffect(() => {
    if (sessionConfig.mode !== "online" || !online.gameState) {
      lastProcessedMoveCountRef.current = 0;
      return;
    }

    const currentMoveCount = online.gameState.moveCount;
    if (currentMoveCount > lastProcessedMoveCountRef.current) {
      lastProcessedMoveCountRef.current = currentMoveCount;
      const lastMove = online.gameState.lastMove;
      if (lastMove) {
        const col = lastMove.column;
        const targetRow = lastMove.row;
        const player = lastMove.player;

        isDropActiveRef.current = true;
        soundManager.play("dropBall");

        const colEl = columnRefs.current[col];
        const columnHeight = colEl?.getBoundingClientRect().height ?? 300;
        const cellDiameter =
          colEl?.firstElementChild?.getBoundingClientRect().height ?? columnHeight / 7;

        const { startY, getTargetY } = calculateRowGeometry(columnHeight, cellDiameter);
        const targetY = getTargetY(targetRow);

        setDropStartY(startY);
        setActiveDrop({
          column: col,
          targetRow,
          player,
          targetY,
          startY,
        });
      }
    }
  }, [sessionConfig.mode, online.gameState]);

  // Online result sound observer
  useEffect(() => {
    if (sessionConfig.mode !== "online" || !online.gameState) return;

    if (online.gameState.status === "won" || online.gameState.status === "draw") {
      const soundType = online.isWinner ? "victory" : online.isLoser ? "lose" : null;
      const claimed = onlineResultSoundGuardRef.current.claim(soundType);
      if (claimed === "victory") soundManager.playVictory();
      if (claimed === "lose") soundManager.playLose();

      onLifecycleChange?.("finished");
      const score = online.isDraw ? 50 : online.isWinner ? 100 : 0;
      onScoreUpdate?.(score);
      onGameOver?.({
        winner: online.winnerDisc === "R" ? "Orange" : online.winnerDisc === "Y" ? "Blue" : "Draw",
        score,
        details: {
          mode: "online",
          winnerDisc: online.winnerDisc,
        },
      });
    }
  }, [
    sessionConfig.mode,
    online.gameState,
    online.isWinner,
    online.isLoser,
    online.isDraw,
    online.winnerDisc,
    onLifecycleChange,
    onScoreUpdate,
    onGameOver,
  ]);

  const executeMove = useCallback(
    (col: number) => {
      if (inModeSelection || isGameOver) return;
      if (isDropActiveRef.current) return;
      if (!isValidColumn(col) || isColumnFull(state.columnCounts, col)) return;

      const targetRow = getLandingRow(state.columnCounts, col);
      if (targetRow < 0) return;

      // Mark drop active immediately to prevent duplicate moves/clicks
      isDropActiveRef.current = true;

      // Play drop-ball sound exactly once for each valid move
      soundManager.play("dropBall");

      // Measure column geometry for subpixel-accurate physics
      const colEl = columnRefs.current[col];
      const columnHeight = colEl?.getBoundingClientRect().height ?? 300;
      const cellDiameter =
        colEl?.firstElementChild?.getBoundingClientRect().height ?? columnHeight / 7;

      const { startY, getTargetY } = calculateRowGeometry(columnHeight, cellDiameter);
      const targetY = getTargetY(targetRow);

      setDropStartY(startY);
      setActiveDrop({
        column: col,
        targetRow,
        player: state.currentPlayer,
        targetY,
        startY,
      });
    },
    [inModeSelection, isGameOver, state.columnCounts, state.currentPlayer]
  );

  // Active falling disc animation loop (60 FPS, direct transform update, no React re-render per frame)
  useEffect(() => {
    if (!activeDrop) return;

    let physicsState = createInitialDropPhysics(activeDrop.startY);
    let lastTime = performance.now();

    if (fallingDiscRef.current) {
      fallingDiscRef.current.style.transform = `translate3d(0, ${physicsState.y}px, 0)`;
    }

    const animate = (currentTime: number) => {
      const dt = (currentTime - lastTime) / 1000;
      lastTime = currentTime;

      physicsState = stepDropPhysics(physicsState, activeDrop.targetY, dt);

      if (fallingDiscRef.current) {
        fallingDiscRef.current.style.transform = `translate3d(0, ${physicsState.y}px, 0)`;
      }

      if (!physicsState.isFinished) {
        animFrameIdRef.current = requestAnimationFrame(animate);
      } else {
        const completedCol = activeDrop.column;
        animFrameIdRef.current = null;
        isDropActiveRef.current = false;
        setActiveDrop(null);
        if (sessionConfig.mode !== "online") {
          dispatch({ type: "DROP", column: completedCol });
        }
      }
    };

    animFrameIdRef.current = requestAnimationFrame(animate);

    return () => {
      if (animFrameIdRef.current) {
        cancelAnimationFrame(animFrameIdRef.current);
        animFrameIdRef.current = null;
      }
      isDropActiveRef.current = false;
    };
  }, [activeDrop, sessionConfig.mode]);

  const startFreshMatch = useCallback(() => {
    if (sessionConfig.mode === "online") {
      online.requestRematch();
      return;
    }
    cleanupActiveSession();
    resultSoundGuardRef.current.reset();

    const starter = consumeStartingPlayer("connect-four");
    const startingPlayer = starter === "orange" ? "R" : "Y";
    dispatch({ type: "RESET", startingPlayer });
    setInModeSelection(false);
    setShowResultPopup(false);
    setIsPopupDismissed(false);
    onLifecycleChange?.("playing");
    onScoreUpdate?.(0);
  }, [cleanupActiveSession, online, sessionConfig.mode, onLifecycleChange, onScoreUpdate]);

  const handleSelectMode = useCallback(
    (modeId: string) => {
      cleanupActiveSession();
      resultSoundGuardRef.current.reset();
      onlineResultSoundGuardRef.current.reset();

      if (modeId === "online") {
        setSessionConfig({ mode: "online", difficulty: "medium" });
        setInModeSelection(false);
        setShowResultPopup(false);
        setIsPopupDismissed(false);
        online.connect();
        return;
      }

      if (modeId === "1v1") {
        setSessionConfig({ mode: "1v1", difficulty: "medium" });
      }
      const starter = consumeStartingPlayer("connect-four");
      const startingPlayer = starter === "orange" ? "R" : "Y";
      dispatch({ type: "RESET", startingPlayer });
      setInModeSelection(false);
      setShowResultPopup(false);
      setIsPopupDismissed(false);
      onLifecycleChange?.("playing");
      onScoreUpdate?.(0);
    },
    [cleanupActiveSession, online, onLifecycleChange, onScoreUpdate]
  );

  const handleSelectConfiguredMode = useCallback(
    (_modeId: string, configValue: string) => {
      cleanupActiveSession();
      resultSoundGuardRef.current.reset();
      onlineResultSoundGuardRef.current.reset();

      setSessionConfig({
        mode: "vs-bot",
        difficulty: configValue as BotDifficulty,
      });
      const starter = consumeStartingPlayer("connect-four");
      const startingPlayer = starter === "orange" ? "R" : "Y";
      dispatch({ type: "RESET", startingPlayer });
      setInModeSelection(false);
      setShowResultPopup(false);
      setIsPopupDismissed(false);
      onLifecycleChange?.("playing");
      onScoreUpdate?.(0);
    },
    [cleanupActiveSession, onLifecycleChange, onScoreUpdate]
  );

  const handleReturnToModes = useCallback(() => {
    cleanupActiveSession();
    onlineResultSoundGuardRef.current.reset();
    resultSoundGuardRef.current.reset();
    if (sessionConfig.mode === "online") {
      online.leaveRoom();
    }
    setSessionConfig({ mode: "1v1", difficulty: "medium" });
    setInModeSelection(true);
    setShowResultPopup(false);
    setIsPopupDismissed(false);
    onLifecycleChange?.("pre-game");
    onTurnChange?.(null);
  }, [cleanupActiveSession, online, sessionConfig.mode, onLifecycleChange, onTurnChange]);

  const handleHomeExit = useCallback(() => {
    online.disconnect();
    handleReturnToModes();
  }, [online, handleReturnToModes]);

  const startFreshMatchRef = useRef(startFreshMatch);
  useEffect(() => {
    startFreshMatchRef.current = startFreshMatch;
  });

  const executeMoveRef = useRef(executeMove);
  useEffect(() => {
    executeMoveRef.current = executeMove;
  });

  useEffect(() => {
    const controller: IGameController = {
      restart: () => startFreshMatchRef.current(),
    };
    onReady(controller);
  }, [onReady]);

  // Local/Bot result sound observer
  useEffect(() => {
    if (sessionConfig.mode === "online") return;

    if (state.status === "won" || state.status === "draw") {
      const resultSound = resultSoundGuardRef.current.claim(
        getResultSound({
          mode: sessionConfig.mode,
          winner: state.winner,
          humanPlayer: "R",
        })
      );
      if (resultSound === "victory") soundManager.playVictory();
      if (resultSound === "lose") soundManager.playLose();

      onLifecycleChange?.("finished");
      const score = state.status === "draw" ? 50 : state.winner === "R" ? 100 : 0;
      onScoreUpdate?.(score);
      onGameOver({
        winner: state.winner,
        score,
        details: {
          mode: sessionConfig.mode,
          difficulty: sessionConfig.difficulty,
        },
      });
    }
  }, [state.status, state.winner, sessionConfig, onGameOver, onScoreUpdate, onLifecycleChange]);

  // Bot move synchronization: only triggers when it is bot's turn AND no disc is currently dropping
  useEffect(() => {
    if (
      inModeSelection ||
      sessionConfig.mode !== "vs-bot" ||
      state.status !== "in_progress" ||
      state.currentPlayer !== "Y" ||
      activeDrop !== null
    ) {
      return;
    }

    const abortController = new AbortController();
    botAbortControllerRef.current = abortController;

    requestBotMove(state.board, state.columnCounts, "Y", {
      difficulty: sessionConfig.difficulty,
      delayMs: 300,
      signal: abortController.signal,
    })
      .then((bestMove) => {
        if (!abortController.signal.aborted && bestMove >= 0) {
          executeMoveRef.current(bestMove);
        }
      })
      .catch((err) => {
        if (err.name !== "AbortError") {
          console.error("Bot calculation error:", err);
        }
      });

    return () => {
      abortController.abort();
    };
  }, [
    inModeSelection,
    sessionConfig.mode,
    sessionConfig.difficulty,
    state.status,
    state.currentPlayer,
    state.board,
    state.columnCounts,
    activeDrop,
  ]);

  const handleColumnClick = (column: number) => {
    if (inModeSelection || isDropActiveRef.current) return;

    if (sessionConfig.mode === "online") {
      if (!online.isMyTurn || online.isMatchPaused || isOnlineGameOver) return;
      const count = online.gameState?.columnCounts[column] ?? 0;
      if (count >= 6) return;
      soundManager.play("buttonClick");
      online.sendMove(column);
      return;
    }

    if (isGameOver) return;
    if (sessionConfig.mode === "vs-bot" && state.currentPlayer === "Y") return;
    executeMove(column);
  };

  // ── Derived Active Match State & Landing Shockwave Observer (before early returns) ──
  const isOnline = sessionConfig.mode === "online";
  const currentBoard = useMemo(
    () => (isOnline ? online.gameState?.board ?? Array<Player | null>(42).fill(null) : state.board),
    [isOnline, online.gameState?.board, state.board]
  );
  const visibleBoard = useMemo(
    () =>
      currentBoard.map((cell, idx) => {
        if (!isOnline || !activeDrop) return cell;
        const row = Math.floor(idx / COLUMNS);
        const col = idx % COLUMNS;
        if (activeDrop.column === col && activeDrop.targetRow === row) {
          return null;
        }
        return cell;
      }),
    [currentBoard, isOnline, activeDrop]
  );

  const currentColumnCounts = isOnline
    ? online.gameState?.columnCounts ?? [0, 0, 0, 0, 0, 0, 0]
    : state.columnCounts;
  const currentStatus = isOnline ? online.gameState?.status ?? "waiting" : state.status;
  const currentWinner = isOnline ? online.winnerDisc : state.winner;
  const currentWinningLine = isOnline ? online.gameState?.winningLine : state.winningLine;
  const matchOver = isOnline ? isOnlineGameOver : isGameOver;
  const hasWinner = currentStatus === "won" && Boolean(currentWinner);
  const activeTurnPlayer: Player = isOnline
    ? online.gameState?.currentPlayer ?? "R"
    : state.currentPlayer;

  // Observe visible disc landings (after dropPhysics completes) across all modes
  useEffect(() => {
    const prev = prevVisibleBoardRef.current;
    const prevOver = prevMatchOverRef.current;

    const landedIndices: number[] = [];
    let prevFilled = 0;
    let nextFilled = 0;

    for (let i = 0; i < visibleBoard.length; i += 1) {
      if (prev[i] !== null) prevFilled += 1;
      if (visibleBoard[i] !== null) nextFilled += 1;
      if (prev[i] === null && visibleBoard[i] !== null) {
        landedIndices.push(i);
      }
    }

    prevVisibleBoardRef.current = visibleBoard;
    prevMatchOverRef.current = matchOver;

    if (nextFilled === 0 && prevFilled > 0) {
      const rafId = window.requestAnimationFrame(() => {
        if (isMountedRef.current) clearShockwave();
      });
      return () => window.cancelAnimationFrame(rafId);
    }

    const wonNow = !prevOver && matchOver && Boolean(currentWinner);

    if (landedIndices.length === 1) {
      const idx = landedIndices[0];
      const disc = visibleBoard[idx];
      if (disc) {
        const row = Math.floor(idx / COLUMNS);
        const col = idx % COLUMNS;
        const isHeavyBoundary = row === ROWS - 1 || col === 0 || col === COLUMNS - 1;

        window.requestAnimationFrame(() => {
          if (!isMountedRef.current) return;
          triggerWave({
            origins: [{ row, col }],
            kickScale: isHeavyBoundary ? 1.15 : 1,
          });
          haptics.place();
          if (wonNow) {
            haptics.win();
          }
        });
      }
    } else if (wonNow) {
      window.requestAnimationFrame(() => {
        haptics.win();
      });
    }
  }, [visibleBoard, matchOver, currentWinner, triggerWave, clearShockwave]);

  // ── Mode selection overlay ──────────────────────────────────────────────────
  if (inModeSelection) {
    return (
      <div className="relative flex flex-col items-center justify-center w-full min-h-[500px] p-3 sm:p-4 select-none">
        <GameModeSelector
          gameTitle="Connect Four"
          modes={CONNECT_FOUR_MODES}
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

  // ── Online Lobby (Waiting / Join / Create) ──────────────────────────────────
  if (
    !inModeSelection &&
    sessionConfig.mode === "online" &&
    online.connectionState !== "in_game" &&
    online.connectionState !== "game_over"
  ) {
    return (
      <OnlineMatchLobby
        gameTitle="Connect Four"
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

  // ── Active Match Rendering ──────────────────────────────────────────────────

  const winningIndices = currentWinningLine ? new Set(currentWinningLine.line) : null;

  const resultMessage = isOnline
    ? currentStatus === "won"
      ? online.isWinner
        ? "You won!"
        : online.isLoser
        ? "Opponent won"
        : currentWinner === "R"
        ? "Orange won"
        : "Blue won"
      : "Draw"
    : state.status === "won"
    ? state.winner === "R"
      ? "Orange won"
      : "Blue won"
    : "Draw";

  const resultAccent = isOnline
    ? currentStatus === "draw"
      ? null
      : currentWinner === "R"
      ? "#e0530a"
      : "#2563eb"
    : state.status === "draw"
    ? null
    : state.winner === "R"
    ? "#e0530a"
    : "#2563eb";

  const previewCol = hoveredCol ?? focusedCol;
  const canPreviewAnyCol =
    !matchOver &&
    !activeDrop &&
    (isOnline
      ? currentStatus === "in_progress" &&
        online.isMyTurn &&
        online.isOpponentConnected &&
        !online.isMatchPaused
      : state.status === "in_progress" &&
        !(sessionConfig.mode === "vs-bot" && state.currentPlayer === "Y"));

  const player1Active = !matchOver && activeTurnPlayer === "R";
  const player2Active = !matchOver && activeTurnPlayer === "Y";
  const player1Label = isOnline ? (online.myDisc === "R" ? "You" : "Opponent") : "Orange";
  const player2Label = isOnline
    ? online.myDisc === "Y"
      ? "You"
      : "Opponent"
    : sessionConfig.mode === "vs-bot"
    ? "Bot"
    : "Blue";

  return (
    <div className="cf-game-root flex flex-col items-center justify-center w-full gap-1.5 sm:gap-2 px-3 py-2 select-none">
      <div className="sr-only" role="status" aria-live="polite">
        {matchOver
          ? resultMessage
          : isOnline
          ? `Player ${online.gameState?.currentPlayer === "R" ? "1 (Orange)" : "2 (Blue)"}'s turn`
          : `Player ${state.currentPlayer === "R" ? "1 (Orange)" : "2 (Blue)"}'s turn`}
      </div>

      {/* Top Active Player Pills */}
      <div className="w-full max-w-[360px] sm:max-w-[440px] grid grid-cols-2 gap-2">
        <div
          className={`flex items-center justify-between px-3 py-1.5 rounded-xl border transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
            player1Active || (hasWinner && currentWinner === "R")
              ? "bg-[#fff7ed] border-[#fdba74] text-[#9a3412] scale-[1.03] shadow-xs opacity-100"
              : "bg-white/85 border-[#e6e3dc] text-[#6b665f] scale-[0.98] opacity-70"
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-2.5 h-2.5 rounded-full bg-[#e0530a] shrink-0" aria-hidden="true" />
            <span className="text-xs font-semibold truncate">{player1Label}</span>
          </div>
          {player1Active && (
            <span className="relative flex h-2 w-2 shrink-0 ml-1" aria-hidden="true">
              <span className="animate-ping motion-reduce:animate-none absolute inline-flex h-full w-full rounded-full bg-[#e0530a] opacity-75" />
              <span className="relative inline-flex rounded-full h-2 w-2 bg-[#e0530a]" />
            </span>
          )}
          {hasWinner && currentWinner === "R" && (
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#e0530a]">Win</span>
          )}
        </div>

        <div
          className={`flex items-center justify-between px-3 py-1.5 rounded-xl border transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
            player2Active || (hasWinner && currentWinner === "Y")
              ? "bg-[#eff6ff] border-[#93c5fd] text-[#1d4ed8] scale-[1.03] shadow-xs opacity-100"
              : "bg-white/85 border-[#e6e3dc] text-[#6b665f] scale-[0.98] opacity-70"
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-2.5 h-2.5 rounded-full bg-[#2563eb] shrink-0" aria-hidden="true" />
            <span className="text-xs font-semibold truncate">{player2Label}</span>
          </div>
          {player2Active && (
            <span className="relative flex h-2 w-2 shrink-0 ml-1" aria-hidden="true">
              <span className="animate-ping motion-reduce:animate-none absolute inline-flex h-full w-full rounded-full bg-[#2563eb] opacity-75" />
              <span className="relative inline-flex rounded-full h-2 w-2 bg-[#2563eb]" />
            </span>
          )}
          {hasWinner && currentWinner === "Y" && (
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#2563eb]">Win</span>
          )}
        </div>
      </div>

      {/* Online Disconnect / Turn Status Strip */}
      {isOnline && !online.isOpponentConnected && online.disconnectGraceSecondsRemaining === null && (
        <span className="text-[11px] text-[#e0530a] font-medium animate-pulse">
          Opponent disconnected
        </span>
      )}

      {/* Opponent Disconnected 30-Second Forfeit Countdown Banner */}
      {isOnline && online.disconnectGraceSecondsRemaining !== null && !isOnlineGameOver && (
        <div className="w-full max-w-[360px] sm:max-w-[440px] px-3 py-1.5 bg-[#fff7ed] border border-[#fed7aa] rounded-xl flex items-center justify-between text-xs text-[#c2410c] shadow-xs">
          <div className="flex items-center gap-2">
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#ea580c] opacity-75" />
              <span className="relative inline-flex rounded-full h-2 w-2 bg-[#ea580c]" />
            </span>
            <span className="font-semibold text-[#9a3412]">
              Opponent disconnected • 00:{String(online.disconnectGraceSecondsRemaining).padStart(2, "0")}
            </span>
          </div>
        </div>
      )}

      {/* Floating Column Preview Disc Row */}
      <div
        className="w-full max-w-[540px] px-2 sm:px-3 pointer-events-none"
        style={{ width: "min(92vw, calc((100dvh - 188px) * 7 / 6), 540px)" }}
        aria-hidden="true"
      >
        <div className="grid grid-cols-7 gap-1.5 sm:gap-2 h-6 sm:h-7 items-center">
          {Array.from({ length: 7 }).map((_, col) => {
            const showPreview =
              canPreviewAnyCol &&
              previewCol === col &&
              currentColumnCounts[col] < 6;
            return (
              <div key={col} className="flex items-center justify-center h-full">
                {showPreview && (
                  <div className="h-5 w-5 sm:h-6 sm:w-6">
                    <ConnectFourDisc
                      player={activeTurnPlayer === "R" ? "X" : "O"}
                      isPreview
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      <div className={`active-board-connect relative ttt-board-frame rounded-2xl overflow-hidden ${boardKickClass}`} style={boardKickStyle}>
        {/* Layer 1: Base board with interactive buttons and static discs (z-0) */}
        <div
          className="w-full p-2 sm:p-3 bg-[#f7f5f0] rounded-2xl aspect-[7/6]"
          role="region"
          aria-label="Connect Four Board"
        >
          <div className="grid grid-cols-7 gap-1.5 sm:gap-2 h-full">
            {Array.from({ length: 7 }).map((_, col) => {
              const count = currentColumnCounts[col];
              const isColFull = count >= 6;
              const isDisabled = isOnline
                ? currentStatus !== "in_progress" ||
                  !online.isMyTurn ||
                  !online.isOpponentConnected ||
                  online.isMatchPaused ||
                  isColFull
                : state.status !== "in_progress" ||
                  (sessionConfig.mode === "vs-bot" && state.currentPlayer === "Y") ||
                  isColFull;

              return (
                <button
                  key={col}
                  ref={(el) => {
                    columnRefs.current[col] = el;
                  }}
                  type="button"
                  onClick={() => {
                    setHoveredCol(null);
                    handleColumnClick(col);
                  }}
                  onKeyDown={(e) => handleColumnKeyDown(e, col)}
                  onPointerDown={() => {
                    if (!isDisabled) setHoveredCol(col);
                  }}
                  onPointerUp={() => setHoveredCol(null)}
                  onPointerCancel={() => setHoveredCol(null)}
                  onMouseEnter={() => setHoveredCol(col)}
                  onMouseLeave={() => setHoveredCol(null)}
                  onFocus={() => setFocusedCol(col)}
                  onBlur={() => setFocusedCol(null)}
                  disabled={isDisabled}
                  aria-label={`Column ${col + 1}${isColFull ? ", full" : `, ${count} of 6 discs filled`}`}
                  className="flex flex-col justify-between h-full p-0 bg-transparent border-0 rounded-xl cursor-pointer disabled:cursor-not-allowed group focus-visible:outline-none transition-transform"
                >
                  {Array.from({ length: 6 }).map((_, row) => {
                    const idx = row * 7 + col;
                    const value = visibleBoard[idx];
                    const isWinningCell = winningIndices?.has(idx) ?? false;
                    const fx = getCellEffects(row, col);

                    return (
                      <ConnectFourCell
                        key={row}
                        value={value}
                        isWinningCell={isWinningCell}
                        hasWinner={hasWinner}
                        motionClass={fx.motionClass}
                        motionStyle={fx.motionStyle}
                      />
                    );
                  })}
                </button>
              );
            })}
          </div>
        </div>

        {/* Layer 2: Falling Disc Overlay (z-10, pointer-events-none, overflow-visible) */}
        {activeDrop && (
          <div className="absolute inset-0 p-2 sm:p-3 pointer-events-none z-10 overflow-visible">
            <div className="grid grid-cols-7 gap-1.5 sm:gap-2 h-full">
              {Array.from({ length: 7 }).map((_, col) => (
                <div key={col} className="relative h-full">
                  {col === activeDrop.column && (
                    <div
                      ref={fallingDiscRef}
                      className="absolute top-0 left-0 w-full aspect-square rounded-full"
                      style={{
                        transform: `translate3d(0, ${dropStartY}px, 0)`,
                        willChange: "transform",
                      }}
                    >
                      <ConnectFourDisc
                        player={activeDrop.player === "R" ? "X" : "O"}
                      />
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Layer 3: Sculpted Faceplate with Circular Well Cutouts & Column Guide (z-20) */}
        <div className="absolute inset-0 p-2 sm:p-3 pointer-events-none z-20 rounded-2xl border border-[#e6e3dc]">
          <div className="absolute top-0 left-0 right-0 h-2 sm:h-3 bg-[#f7f5f0] rounded-t-2xl pointer-events-none" />
          <div className="absolute bottom-0 left-0 right-0 h-2 sm:h-3 bg-[#f7f5f0] rounded-b-2xl pointer-events-none" />
          <div className="absolute top-0 bottom-0 left-0 w-2 sm:w-3 bg-[#f7f5f0] rounded-l-2xl pointer-events-none" />
          <div className="absolute top-0 bottom-0 right-0 w-2 sm:w-3 bg-[#f7f5f0] rounded-r-2xl pointer-events-none" />

          <div className="grid grid-cols-7 gap-1.5 sm:gap-2 h-full">
            {Array.from({ length: 7 }).map((_, col) => {
              const isColHovered =
                hoveredCol === col &&
                canPreviewAnyCol &&
                currentColumnCounts[col] < 6;
              const isColFocused = focusedCol === col;

              return (
                <div
                  key={col}
                  className={`flex flex-col justify-between h-full rounded-xl transition-colors duration-150 ${
                    isColFocused ? "ring-2 ring-[#1c1917]/70 ring-offset-1" : ""
                  }`}
                  style={
                    isColHovered
                      ? {
                          background:
                            activeTurnPlayer === "R"
                              ? "linear-gradient(to bottom, rgba(224, 83, 10, 0.08), rgba(224, 83, 10, 0.02))"
                              : "linear-gradient(to bottom, rgba(37, 99, 235, 0.08), rgba(37, 99, 235, 0.02))",
                        }
                      : undefined
                  }
                >
                  {Array.from({ length: 6 }).map((_, row) => (
                    <div
                      key={row}
                      className="relative w-full aspect-square"
                      style={{
                        background:
                          "radial-gradient(circle closest-side, transparent 0%, transparent 99%, #f7f5f0 100%)",
                        boxShadow: "0 0 0 3px #f7f5f0",
                      }}
                    >
                      <div className="w-full h-full rounded-full border border-[#e6e3dc]/70 shadow-[inset_0_2px_4px_rgba(28,25,23,0.08)]" />
                    </div>
                  ))}
                </div>
              );
            })}
          </div>
        </div>

        {/* Winning line (z-30) */}
        {currentWinningLine && (
          <WinningLine
            winningLine={currentWinningLine}
            winner={currentWinner}
          />
        )}

        {/* Result Popup - Appears after delay */}
        {matchOver && showResultPopup && !isPopupDismissed && (
          <GameResultPopup
            resultText={resultMessage}
            accentColor={resultAccent}
            onClose={() => setIsPopupDismissed(true)}
            onPlayAgain={() => {
              soundManager.play("buttonClick");
              startFreshMatch();
            }}
            onHome={isOnline ? handleHomeExit : undefined}
            playAgainText={
              isOnline
                ? online.hasRequestedRematch
                  ? "Waiting for opponent..."
                  : online.opponentRequestedRematch
                  ? "Accept Rematch"
                  : "Play Again"
                : "Play Again"
            }
          />
        )}
      </div>

      {/* Bottom Actions Area */}
      <div className="cf-action-bar w-full max-w-[360px] sm:max-w-[440px] flex items-center justify-between px-1 min-h-[32px]">
        {isOnline ? (
          !isOnlineGameOver ? (
            <div className="w-full flex items-center justify-between text-xs">
              <button
                type="button"
                onClick={() => {
                  haptics.tap();
                  soundManager.play("buttonClick");
                  handleReturnToModes();
                }}
                className="text-[11px] text-[#6b665f] sm:hover:text-[#1c1917] active:text-[#1c1917] transition-colors cursor-pointer p-1"
              >
                ← Leave Room
              </button>

              <span className="text-[11px] font-mono text-[#9c978e]">
                Room: {online.room?.roomCode}
              </span>
            </div>
          ) : isPopupDismissed ? (
            <div className="w-full flex items-center justify-between text-xs">
              <button
                type="button"
                onClick={() => {
                  haptics.tap();
                  soundManager.play("buttonClick");
                  handleReturnToModes();
                }}
                className="text-[11px] text-[#6b665f] sm:hover:text-[#1c1917] active:text-[#1c1917] transition-colors cursor-pointer p-1"
              >
                ← Leave Room
              </button>

              <button
                type="button"
                onClick={() => {
                  haptics.tap();
                  soundManager.play("buttonClick");
                  online.requestRematch();
                }}
                className="text-[11px] text-[#6b665f] sm:hover:text-[#1c1917] active:text-[#1c1917] transition-colors cursor-pointer p-1"
              >
                {online.hasRequestedRematch
                  ? "Waiting for opponent..."
                  : online.opponentRequestedRematch
                  ? "Accept Rematch"
                  : "Play Again"}
              </button>
            </div>
          ) : null
        ) : !isGameOver ? (
          <div className="w-full flex items-center justify-between text-xs">
            <button
              type="button"
              onClick={() => {
                haptics.tap();
                soundManager.play("buttonClick");
                handleReturnToModes();
              }}
              className="text-[11px] text-[#6b665f] sm:hover:text-[#1c1917] active:text-[#1c1917] transition-colors cursor-pointer p-1"
            >
              ← Modes
            </button>

            <button
              type="button"
              onClick={() => {
                haptics.tap();
                soundManager.play("buttonClick");
                startFreshMatch();
              }}
              className="tactile-btn px-3.5 py-1 text-xs font-medium text-[#6b665f] sm:hover:text-[#1c1917] bg-white sm:hover:bg-[#faf9f6] active:bg-[#f0eee9] border border-[#e6e3dc] rounded-lg cursor-pointer"
            >
              Reset
            </button>
          </div>
        ) : isPopupDismissed ? (
          <div className="w-full flex items-center justify-between text-xs">
            <button
              type="button"
              onClick={() => {
                haptics.tap();
                soundManager.play("buttonClick");
                handleReturnToModes();
              }}
              className="text-[11px] text-[#6b665f] sm:hover:text-[#1c1917] active:text-[#1c1917] transition-colors cursor-pointer p-1"
            >
              ← Modes
            </button>

            <button
              type="button"
              onClick={() => {
                soundManager.play("buttonClick");
                startFreshMatch();
              }}
              className="text-[11px] text-[#6b665f] sm:hover:text-[#1c1917] active:text-[#1c1917] transition-colors cursor-pointer p-1"
            >
              Play Again
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
