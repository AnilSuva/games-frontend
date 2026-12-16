"use client";

import { useEffect, useMemo, useRef, type ReactNode } from "react";
import type { CellValue, GameStatus, Player, WinningLine } from "../logic/types";
import { TicTacToeCell } from "./TicTacToeCell";
import { WinningStrike } from "./WinningStrike";
import { useBoardShockwave } from "@/components/game-ui/tactile/useBoardShockwave";
import { haptics } from "@/platform/haptics/haptics";
import { soundManager } from "@/platform/audio";

interface TicTacToeBoardProps {
  board: readonly CellValue[];
  currentPlayer: Player;
  previewPlayer: Player | null;
  status: GameStatus;
  winner: Player | null;
  winningLine: WinningLine | null;
  player1Label: string;
  player2Label: string;
  isBoardDisabled: boolean;
  liveAnnouncement: string;
  statusBanner?: ReactNode;
  footerLeft: ReactNode;
  footerRight: ReactNode;
  popupSlot?: ReactNode;
  onCellClick: (index: number) => void;
}

export function TicTacToeBoard({
  board,
  currentPlayer,
  previewPlayer,
  status,
  winner,
  winningLine,
  player1Label,
  player2Label,
  isBoardDisabled,
  liveAnnouncement,
  statusBanner,
  footerLeft,
  footerRight,
  popupSlot,
  onCellClick,
}: TicTacToeBoardProps) {
  const {
    triggerWave,
    clearShockwave,
    getCellEffects,
    boardKickClass,
    boardKickStyle,
  } = useBoardShockwave(3, 3);

  const prevBoardRef = useRef<readonly CellValue[]>(board);
  const prevStatusRef = useRef<GameStatus>(status);
  const lastLocalTapRef = useRef<string | null>(null);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  // Track board placements (local, bot, or remote opponent) & reset transitions cleanly
  useEffect(() => {
    const prevBoard = prevBoardRef.current;
    const prevStatus = prevStatusRef.current;

    const addedIndices: number[] = [];
    let prevFilled = 0;
    let nextFilled = 0;

    for (let i = 0; i < board.length; i += 1) {
      if (prevBoard[i] !== null) prevFilled += 1;
      if (board[i] !== null) nextFilled += 1;
      if (prevBoard[i] === null && board[i] !== null) {
        addedIndices.push(i);
      }
    }

    prevBoardRef.current = board;
    prevStatusRef.current = status;

    if (nextFilled === 0 && prevFilled > 0) {
      lastLocalTapRef.current = null;
      const resetRaf = window.requestAnimationFrame(() => {
        if (isMountedRef.current) {
          clearShockwave();
        }
      });
      return () => window.cancelAnimationFrame(resetRaf);
    }

    const wonNow = prevStatus !== "won" && status === "won";

    if (addedIndices.length === 1) {
      const placedIdx = addedIndices[0];
      const placedPlayer = board[placedIdx];
      if (placedPlayer) {
        const tapKey = `${placedIdx}:${placedPlayer}`;
        const wasLocalTap = lastLocalTapRef.current === tapKey;
        lastLocalTapRef.current = null;

        const row = Math.floor(placedIdx / 3);
        const col = placedIdx % 3;

        window.requestAnimationFrame(() => {
          if (!isMountedRef.current) return;
          triggerWave({ origins: [{ row, col }] });
          if (!wasLocalTap) {
            soundManager.play("buttonClick");
            haptics.place();
          }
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
  }, [board, status, triggerWave, clearShockwave]);

  const handleCellSelect = (index: number) => {
    if (isBoardDisabled || board[index] !== null) return;
    lastLocalTapRef.current = `${index}:${currentPlayer}`;
    soundManager.play("buttonClick");
    haptics.place();
    onCellClick(index);
  };

  const winningIndices = useMemo(
    () => (winningLine ? new Set(winningLine.line) : null),
    [winningLine],
  );

  const isPlayer1Active = status === "in_progress" && currentPlayer === "X";
  const isPlayer2Active = status === "in_progress" && currentPlayer === "O";
  const hasWinner = status === "won" && winner !== null;

  return (
    <div className="ttt-game-root flex flex-col items-center justify-center w-full gap-2.5 sm:gap-3.5 px-3 py-2 select-none">
      {/* Screen Reader Live Region */}
      <div className="sr-only" role="status" aria-live="polite">
        {liveAnnouncement}
      </div>

      {/* Top Turn Pills */}
      <div className="w-full max-w-[340px] sm:max-w-[380px] grid grid-cols-2 gap-2.5">
        {/* Player 1 · X Pill */}
        <div
          className={`relative flex items-center justify-between px-3 py-2 rounded-xl border transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
            isPlayer1Active || (hasWinner && winner === "X")
              ? "bg-[#fff7ed] border-[#fdba74] text-[#9a3412] scale-[1.03] shadow-xs opacity-100"
              : "bg-white/85 border-[#e6e3dc] text-[#6b665f] scale-[0.98] opacity-70"
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-2.5 h-2.5 rounded-full bg-[#e0530a] shrink-0" aria-hidden="true" />
            <span className="text-xs font-semibold truncate">{player1Label}</span>
            <span className="text-[11px] font-bold text-[#e0530a] shrink-0">· X</span>
          </div>
          {isPlayer1Active && (
            <span className="relative flex h-2 w-2 shrink-0 ml-1" aria-hidden="true">
              <span className="animate-ping motion-reduce:animate-none absolute inline-flex h-full w-full rounded-full bg-[#e0530a] opacity-75" />
              <span className="relative inline-flex rounded-full h-2 w-2 bg-[#e0530a]" />
            </span>
          )}
          {hasWinner && winner === "X" && (
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#e0530a] shrink-0 ml-1">
              Win
            </span>
          )}
        </div>

        {/* Player 2 · O Pill */}
        <div
          className={`relative flex items-center justify-between px-3 py-2 rounded-xl border transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
            isPlayer2Active || (hasWinner && winner === "O")
              ? "bg-[#eff6ff] border-[#93c5fd] text-[#1d4ed8] scale-[1.03] shadow-xs opacity-100"
              : "bg-white/85 border-[#e6e3dc] text-[#6b665f] scale-[0.98] opacity-70"
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-2.5 h-2.5 rounded-full bg-[#2563eb] shrink-0" aria-hidden="true" />
            <span className="text-xs font-semibold truncate">{player2Label}</span>
            <span className="text-[11px] font-bold text-[#2563eb] shrink-0">· O</span>
          </div>
          {isPlayer2Active && (
            <span className="relative flex h-2 w-2 shrink-0 ml-1" aria-hidden="true">
              <span className="animate-ping motion-reduce:animate-none absolute inline-flex h-full w-full rounded-full bg-[#2563eb] opacity-75" />
              <span className="relative inline-flex rounded-full h-2 w-2 bg-[#2563eb]" />
            </span>
          )}
          {hasWinner && winner === "O" && (
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#2563eb] shrink-0 ml-1">
              Win
            </span>
          )}
        </div>
      </div>

      {statusBanner}

      {/* Physical Sculpted 3x3 Board Frame with Pure Kinetic Shockwave */}
      <div className="active-board-square relative aspect-square">
        <div
          className={`ttt-board-frame relative w-full h-full p-2.5 sm:p-3.5 bg-white/95 rounded-2xl sm:rounded-3xl border border-[#e6e3dc] overflow-hidden ${boardKickClass}`}
          style={boardKickStyle}
        >
          {/* 3x3 Tactile Grid */}
          <div
            className="ttt-grid relative z-[5] w-full h-full grid grid-cols-3 gap-2 sm:gap-3"
            role="grid"
            aria-label="Tic-Tac-Toe Board"
          >
            {board.map((cellValue, idx) => {
              const targetRow = Math.floor(idx / 3);
              const targetCol = idx % 3;
              const fx = getCellEffects(targetRow, targetCol);

              return (
                <TicTacToeCell
                  key={idx}
                  index={idx}
                  value={cellValue}
                  previewPlayer={previewPlayer}
                  isWinningCell={winningIndices?.has(idx) ?? false}
                  hasWinner={hasWinner}
                  winner={winner}
                  isDisabled={isBoardDisabled}
                  motionClass={fx.motionClass}
                  motionStyle={fx.motionStyle}
                  onClick={handleCellSelect}
                />
              );
            })}
          </div>

          {winningLine && <WinningStrike winningLine={winningLine} winner={winner} />}
        </div>

        {popupSlot}
      </div>

      {/* Bottom Action Bar */}
      <div className="ttt-action-bar w-full max-w-[340px] sm:max-w-[380px] flex items-center justify-between px-1 min-h-[32px]">
        <div className="flex items-center">{footerLeft}</div>
        <div className="flex items-center">{footerRight}</div>
      </div>
    </div>
  );
}
