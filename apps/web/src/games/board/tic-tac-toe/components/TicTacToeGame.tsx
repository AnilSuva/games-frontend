"use client";

import { useEffect, useReducer, useCallback, useRef, useState } from "react";
import type { GameHostProps, IGameController } from "@/games/common/types";
import { GameModeSelector, type GameModeOption } from "@/components/game-ui/GameModeSelector";
import { GameResultPopup } from "@/components/game-ui/GameResultPopup";
import { createInitialState, ticTacToeReducer } from "../logic/reducer";
import { requestBotMove, type BotDifficulty } from "../bot/botService";
import { consumeStartingPlayer } from "@/games/common/startingPlayer";
import { TicTacToeBoard } from "./TicTacToeBoard";
import { soundManager } from "@/platform/audio";
import { createResultSoundGuard, getResultSound } from "@/games/common/resultSound";
import { useOnlineTicTacToe } from "@/platform/multiplayer/useOnlineTicTacToe";
import { OnlineLobby } from "./OnlineLobby";
import { haptics } from "@/platform/haptics/haptics";

interface SessionConfig {
  mode: "1v1" | "vs-bot" | "online";
  difficulty: BotDifficulty;
}

// ─── Mode definitions for the shared GameModeSelector ────────────────────────

const TIC_TAC_TOE_MODES: GameModeOption[] = [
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
      Orange (X)
    </span>
    <span>vs</span>
    <span className="flex items-center gap-1.5 font-medium">
      <span className="w-2 h-2 rounded-full bg-[#2563eb]" />
      Blue (O)
    </span>
  </div>
);

export default function TicTacToeGame({
  onGameOver,
  onScoreUpdate,
  onReady,
  onLifecycleChange,
  onTurnChange,
}: GameHostProps) {
  // Flag determining whether mode selection overlay is active
  const [inModeSelection, setInModeSelection] = useState<boolean>(true);
  const [sessionConfig, setSessionConfig] = useState<SessionConfig>({
    mode: "1v1",
    difficulty: "medium",
  });

  const [showResultPopup, setShowResultPopup] = useState<boolean>(false);
  const [isPopupDismissed, setIsPopupDismissed] = useState<boolean>(false);

  const [state, dispatch] = useReducer(ticTacToeReducer, undefined, createInitialState);
  const botAbortControllerRef = useRef<AbortController | null>(null);
  const resultSoundGuardRef = useRef(createResultSoundGuard());
  const onlineResultSoundGuardRef = useRef(createResultSoundGuard());

  // Online multiplayer hook
  const online = useOnlineTicTacToe();

  /** Cancels any in-flight bot request and resets the result-sound guard. */
  const cancelBotRequest = useCallback(() => {
    botAbortControllerRef.current?.abort();
    resultSoundGuardRef.current.reset();
  }, []);

  useEffect(() => {
    void soundManager.preloadResultSounds();
  }, []);

  // Initial lifecycle synchronization
  useEffect(() => {
    onLifecycleChange?.("pre-game");
  }, [onLifecycleChange]);

  // Derived state directly from pure reducer (for local & bot modes)
  const isGameOver = state.status === "won" || state.status === "draw";

  // Derived state for online mode
  const isOnlineGameOver =
    sessionConfig.mode === "online" &&
    (online.gameState?.status === "won" || online.gameState?.status === "draw");

  // Delayed result popup sequence (1–2s delay after win or draw)
  useEffect(() => {
    const gameOver = sessionConfig.mode === "online" ? isOnlineGameOver : isGameOver;
    if (!gameOver) return;

    const timer = setTimeout(() => {
      setShowResultPopup(true);
    }, 1200);

    return () => clearTimeout(timer);
  }, [isGameOver, isOnlineGameOver, sessionConfig.mode]);

  // Synchronize active player turn to platform frame atmosphere
  useEffect(() => {
    if (inModeSelection) {
      onTurnChange?.(null);
      return;
    }

    if (sessionConfig.mode === "online") {
      if (online.gameState && online.connectionState === "in_game" && !isOnlineGameOver) {
        onTurnChange?.(online.gameState.currentPlayer);
      } else {
        onTurnChange?.(null);
      }
    } else {
      if (isGameOver) {
        onTurnChange?.(null);
      } else {
        onTurnChange?.(state.currentPlayer);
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

  // Starts a fresh match preserving the current mode and difficulty configuration
  const startFreshMatch = useCallback(() => {
    if (sessionConfig.mode === "online") {
      online.requestRematch();
      return;
    }
    cancelBotRequest();
    const starter = consumeStartingPlayer("tic-tac-toe");
    const startingPlayer = starter === "orange" ? "X" : "O";
    dispatch({ type: "RESET", startingPlayer });
    setInModeSelection(false);
    setShowResultPopup(false);
    setIsPopupDismissed(false);
    onLifecycleChange?.("playing");
    onScoreUpdate?.(0);
  }, [cancelBotRequest, onLifecycleChange, onScoreUpdate, sessionConfig.mode, online]);

  // Mode Selection Handlers (via shared GameModeSelector)
  const handleSelectMode = useCallback(
    (modeId: string) => {
      if (modeId === "1v1") {
        cancelBotRequest();
        online.disconnect();
        setSessionConfig({ mode: "1v1", difficulty: "medium" });
        const starter = consumeStartingPlayer("tic-tac-toe");
        const startingPlayer = starter === "orange" ? "X" : "O";
        dispatch({ type: "RESET", startingPlayer });
        setInModeSelection(false);
        setShowResultPopup(false);
        setIsPopupDismissed(false);
        onLifecycleChange?.("playing");
        onScoreUpdate?.(0);
        return;
      }

      if (modeId === "online") {
        cancelBotRequest();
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
    [cancelBotRequest, onLifecycleChange, onScoreUpdate, online]
  );

  const handleSelectConfiguredMode = useCallback(
    (_modeId: string, configValue: string) => {
      cancelBotRequest();
      online.disconnect();
      setSessionConfig({
        mode: "vs-bot",
        difficulty: configValue as BotDifficulty,
      });
      const starter = consumeStartingPlayer("tic-tac-toe");
      const startingPlayer = starter === "orange" ? "X" : "O";
      dispatch({ type: "RESET", startingPlayer });
      setInModeSelection(false);
      setShowResultPopup(false);
      setIsPopupDismissed(false);
      onLifecycleChange?.("playing");
      onScoreUpdate?.(0);
    },
    [cancelBotRequest, onLifecycleChange, onScoreUpdate, online]
  );

  const handleReturnToModes = useCallback(() => {
    botAbortControllerRef.current?.abort();
    if (sessionConfig.mode === "online") {
      online.leaveRoom();
    }
    setSessionConfig({ mode: "1v1", difficulty: "medium" });
    setInModeSelection(true);
    setShowResultPopup(false);
    setIsPopupDismissed(false);
    onLifecycleChange?.("pre-game");
    onTurnChange?.(null);
  }, [onLifecycleChange, onTurnChange, online, sessionConfig.mode]);

  const handleHomeExit = useCallback(() => {
    online.exitMatch();
  }, [online]);

  const startFreshMatchRef = useRef(startFreshMatch);
  useEffect(() => {
    startFreshMatchRef.current = startFreshMatch;
  });

  // Connect platform pause/restart controller
  useEffect(() => {
    const controller: IGameController = {
      restart: () => startFreshMatchRef.current(),
    };
    onReady(controller);
  }, [onReady]);

  // Clean up any in-flight bot request strictly on cartridge unmount
  useEffect(() => {
    return () => {
      botAbortControllerRef.current?.abort();
    };
  }, []);

  // Synchronize local / bot game over to external platform callbacks
  useEffect(() => {
    if (sessionConfig.mode === "online") return;

    if (state.status === "won" || state.status === "draw") {
      const resultSound = resultSoundGuardRef.current.claim(
        getResultSound({
          mode: sessionConfig.mode,
          winner: state.winner,
          humanPlayer: "X",
        })
      );
      if (resultSound === "victory") soundManager.playVictory();
      if (resultSound === "lose") soundManager.playLose();

      onLifecycleChange?.("finished");
      const score = state.winner === "X" ? 100 : state.winner === "O" ? 0 : 50;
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

  // Synchronize online game over and sound behavior
  useEffect(() => {
    if (sessionConfig.mode !== "online" || !online.gameState) return;
    const status = online.gameState.status;

    if (status === "won") {
      const isWinner = online.isWinner;
      const soundType = isWinner ? "victory" : "lose";
      const sound = onlineResultSoundGuardRef.current.claim(soundType);
      if (sound === "victory") soundManager.playVictory();
      if (sound === "lose") soundManager.playLose();

      onLifecycleChange?.("finished");
      const score = isWinner ? 100 : 0;
      onScoreUpdate?.(score);
      onGameOver({
        winner: online.winnerMark,
        score,
        details: {
          mode: "online",
          resultReason: online.resultReason ?? "win",
        },
      });
    } else if (status === "draw") {
      // Draw: no result sound
      onLifecycleChange?.("finished");
      onScoreUpdate?.(50);
      onGameOver({
        winner: null,
        score: 50,
        details: { mode: "online" },
      });
    } else if (status === "in_progress") {
      onlineResultSoundGuardRef.current.reset();
      onLifecycleChange?.("playing");
    }
  }, [
    sessionConfig.mode,
    online.gameState?.status,
    online.isWinner,
    online.winnerMark,
    onGameOver,
    onScoreUpdate,
    onLifecycleChange,
    online.gameState,
    online.resultReason,
  ]);

  // Bot Turn Automation
  useEffect(() => {
    if (
      inModeSelection ||
      sessionConfig.mode !== "vs-bot" ||
      state.status !== "in_progress" ||
      state.currentPlayer !== "O"
    ) {
      return;
    }

    const abortController = new AbortController();
    botAbortControllerRef.current = abortController;

    requestBotMove(state.board, "O", {
      difficulty: sessionConfig.difficulty,
      delayMs: 320,
      signal: abortController.signal,
    })
      .then((bestMove) => {
        if (!abortController.signal.aborted && bestMove >= 0) {
          dispatch({ type: "MAKE_MOVE", cellIndex: bestMove });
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
  ]);

  const handleCellClick = (index: number) => {
    if (inModeSelection || isGameOver) return;
    if (sessionConfig.mode === "vs-bot" && state.currentPlayer === "O") return;
    dispatch({ type: "MAKE_MOVE", cellIndex: index });
  };

  // If in initial mode selection overlay, render clean selection surface
  if (inModeSelection) {
    return (
      <div className="relative flex flex-col items-center justify-center w-full min-h-[500px] p-3 sm:p-4 select-none">
        <GameModeSelector
          gameTitle="Tic-Tac-Toe"
          modes={TIC_TAC_TOE_MODES}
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

  // ─── ONLINE MODE LOBBY / BOARD RENDERING ───────────────────────────────────

  if (!inModeSelection && sessionConfig.mode === "online") {
    const isInOnlineMatch =
      (online.connectionState === "in_game" || online.connectionState === "game_over") &&
      Boolean(online.gameState);

    if (!isInOnlineMatch) {
      return (
        <OnlineLobby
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

    const isDisconnectForfeit = online.resultReason === "disconnect_forfeit";

    const onlineResultMessage =
      online.gameState?.status === "won"
        ? online.isWinner
          ? isDisconnectForfeit
            ? "Opponent forfeit (disconnected)"
            : "You won!"
          : isDisconnectForfeit
          ? "You forfeit (disconnected)"
          : "Opponent won"
        : "Draw";

    const onlineResultAccent =
      online.gameState?.status === "draw"
        ? null
        : online.winnerMark === "X"
        ? "#e0530a"
        : "#2563eb";

    const rematchLabel = online.hasRequestedRematch
      ? "Waiting for opponent..."
      : online.opponentRequestedRematch
      ? "Accept Rematch"
      : "Play Again";

    const onlineBoard = online.gameState?.board ?? state.board;
    const onlineCurrentPlayer = online.gameState?.currentPlayer ?? "X";
    const rawOnlineStatus = online.gameState?.status;
    const onlineStatus =
      rawOnlineStatus === "won" || rawOnlineStatus === "draw"
        ? rawOnlineStatus
        : "in_progress";
    const onlineCanAct =
      rawOnlineStatus === "in_progress" &&
      online.isMyTurn &&
      online.isOpponentConnected &&
      !online.isMatchPaused;

    const onlineBanner =
      !online.isOpponentConnected && online.disconnectGraceSecondsRemaining !== null && !isOnlineGameOver ? (
        <div className="w-full max-w-[340px] sm:max-w-[380px] px-3 py-2 bg-[#fff7ed] border border-[#fed7aa] rounded-xl flex items-center justify-between text-xs text-[#c2410c] shadow-xs">
          <div className="flex items-center gap-2">
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#ea580c] opacity-75" />
              <span className="relative inline-flex rounded-full h-2 w-2 bg-[#ea580c]" />
            </span>
            <div className="flex flex-col text-left">
              <span className="font-semibold text-[#9a3412]">Opponent disconnected</span>
              <span className="text-[11px] text-[#c2410c]">Waiting for reconnect...</span>
            </div>
          </div>
          <div className="font-mono text-xs font-bold tracking-wider text-[#ea580c] bg-white px-2 py-1 rounded-lg border border-[#fed7aa] shadow-2xs">
            00:{String(online.disconnectGraceSecondsRemaining).padStart(2, "0")}
          </div>
        </div>
      ) : !online.isOpponentConnected ? (
        <span className="text-[11px] text-[#e0530a] font-medium animate-pulse">
          Opponent disconnected
        </span>
      ) : null;

    return (
      <TicTacToeBoard
        board={onlineBoard}
        currentPlayer={onlineCurrentPlayer}
        previewPlayer={onlineCanAct ? online.myMark : null}
        status={onlineStatus}
        winner={online.winnerMark}
        winningLine={online.gameState?.winningLine ?? null}
        player1Label={online.myMark === "X" ? "You" : "Opponent"}
        player2Label={online.myMark === "O" ? "You" : "Opponent"}
        isBoardDisabled={!onlineCanAct}
        liveAnnouncement={
          isOnlineGameOver
            ? onlineResultMessage
            : `${online.isMyTurn ? "Your" : "Opponent's"} turn`
        }
        statusBanner={onlineBanner}
        onCellClick={(i) => {
          if (onlineCanAct && onlineBoard[i] === null) {
            online.sendMove(i);
          }
        }}
        footerLeft={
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
        }
        footerRight={
          !isOnlineGameOver ? (
            <span className="text-[11px] font-mono text-[#9c978e]">
              Room: {online.room?.roomCode}
            </span>
          ) : isPopupDismissed ? (
            <button
              type="button"
              onClick={() => {
                haptics.tap();
                soundManager.play("buttonClick");
                online.requestRematch();
              }}
              className="text-[11px] font-medium text-[#6b665f] sm:hover:text-[#1c1917] active:text-[#1c1917] transition-colors cursor-pointer p-1"
            >
              {rematchLabel}
            </button>
          ) : null
        }
        popupSlot={
          isOnlineGameOver && showResultPopup && !isPopupDismissed ? (
            <GameResultPopup
              resultText={onlineResultMessage}
              accentColor={onlineResultAccent}
              onClose={() => setIsPopupDismissed(true)}
              onPlayAgain={() => {
                soundManager.play("buttonClick");
                online.requestRematch();
              }}
              onHome={handleHomeExit}
              playAgainText={rematchLabel}
            />
          ) : null
        }
      />
    );
  }

  // ─── LOCAL 1v1 & BOT MODE BOARD RENDERING ──────────────────────────────────

  const isPlayer1Turn = state.currentPlayer === "X";
  const isHumanTurn =
    state.status === "in_progress" &&
    !(sessionConfig.mode === "vs-bot" && state.currentPlayer === "O");

  // Concise result text for non-modal game over
  const resultMessage =
    state.status === "won"
      ? state.winner === "X"
        ? "Orange won"
        : "Blue won"
      : "Draw";

  const resultAccent =
    state.status === "draw"
      ? null
      : state.winner === "X"
        ? "#e0530a"
        : "#2563eb";

  return (
    <TicTacToeBoard
      board={state.board}
      currentPlayer={state.currentPlayer}
      previewPlayer={isHumanTurn ? state.currentPlayer : null}
      status={state.status}
      winner={state.winner}
      winningLine={state.winningLine}
      player1Label="Player 1"
      player2Label={sessionConfig.mode === "vs-bot" ? "Bot" : "Player 2"}
      isBoardDisabled={!isHumanTurn}
      liveAnnouncement={
        isGameOver
          ? resultMessage
          : `${isPlayer1Turn ? "Player 1 (Orange)" : "Player 2 (Blue)"}'s turn`
      }
      onCellClick={handleCellClick}
      footerLeft={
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
      }
      footerRight={
        !isGameOver ? (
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
        ) : isPopupDismissed ? (
          <button
            type="button"
            onClick={() => {
              haptics.tap();
              soundManager.play("buttonClick");
              startFreshMatch();
            }}
            className="text-[11px] font-medium text-[#6b665f] sm:hover:text-[#1c1917] active:text-[#1c1917] transition-colors cursor-pointer p-1"
          >
            Play Again
          </button>
        ) : null
      }
      popupSlot={
        isGameOver && showResultPopup && !isPopupDismissed ? (
          <GameResultPopup
            resultText={resultMessage}
            accentColor={resultAccent}
            onClose={() => setIsPopupDismissed(true)}
            onPlayAgain={startFreshMatch}
          />
        ) : null
      }
    />
  );
}

