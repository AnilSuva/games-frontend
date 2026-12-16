"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import type { Edge, PlatformPlayer, DotsBoxesState } from "../logic/types";
import { useBoardShockwave } from "@/components/game-ui/tactile/useBoardShockwave";
import { haptics } from "@/platform/haptics/haptics";

interface DotsAndBoxesBoardProps {
  state: DotsBoxesState;
  onClaimEdge: (edge: Edge) => void;
  disabled?: boolean;
  humanPlayer?: PlatformPlayer;
}

export function DotsAndBoxesBoard({
  state,
  onClaimEdge,
  disabled = false,
  humanPlayer,
}: DotsAndBoxesBoardProps) {
  const { config, horizontalEdges, verticalEdges, boxes, lastMove, currentPlayer, status } = state;
  const [hoveredEdgeId, setHoveredEdgeId] = useState<string | null>(null);

  const isInteractive = !disabled && (humanPlayer === undefined || currentPlayer === humanPlayer);

  const {
    triggerWave,
    clearShockwave,
    getCellEffects,
    boardKickClass,
    boardKickStyle,
  } = useBoardShockwave(config.rows, config.cols);

  const prevBoxesRef = useRef<readonly (readonly (PlatformPlayer | null)[])[]>(boxes);
  const prevMoveCountRef = useRef<number>(state.moveCount);
  const prevStatusRef = useRef<string>(status);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  // Detect newly claimed edges & captured boxes for kinetic shockwave + haptics
  useEffect(() => {
    const prevBoxes = prevBoxesRef.current;
    const prevMoves = prevMoveCountRef.current;
    const prevStatus = prevStatusRef.current;

    prevBoxesRef.current = boxes;
    prevMoveCountRef.current = state.moveCount;
    prevStatusRef.current = status;

    if (state.moveCount === 0 && prevMoves > 0) {
      const rafId = window.requestAnimationFrame(() => {
        if (isMountedRef.current) clearShockwave();
      });
      return () => window.cancelAnimationFrame(rafId);
    }

    const capturedOrigins: { row: number; col: number }[] = [];
    for (let r = 0; r < config.rows; r += 1) {
      for (let c = 0; c < config.cols; c += 1) {
        if (prevBoxes[r]?.[c] === null && boxes[r]?.[c] !== null) {
          capturedOrigins.push({ row: r, col: c });
        }
      }
    }

    const wonNow = prevStatus !== "completed" && status === "completed" && state.winner !== "draw";

    if (capturedOrigins.length > 0) {
      window.requestAnimationFrame(() => {
        if (!isMountedRef.current) return;
        triggerWave({
          origins: capturedOrigins,
          kickScale: capturedOrigins.length > 1 ? 1.3 : 1.1,
        });
        if (wonNow) {
          haptics.win();
        } else {
          haptics.impact();
        }
      });
    } else if (state.moveCount > prevMoves && lastMove) {
      // Edge placed without box capture: subtle edge haptic (no neighbor box kick)
      window.requestAnimationFrame(() => {
        if (!isMountedRef.current) return;
        if (wonNow) {
          haptics.win();
        } else {
          haptics.place();
        }
      });
    } else if (wonNow) {
      window.requestAnimationFrame(() => {
        haptics.win();
      });
    }
  }, [boxes, state.moveCount, status, state.winner, lastMove, config.rows, config.cols, triggerWave, clearShockwave]);

  const SVG_SIZE = 500;
  const PADDING = 45;
  const cellW = (SVG_SIZE - 2 * PADDING) / config.cols;
  const cellH = (SVG_SIZE - 2 * PADDING) / config.rows;

  const getDotX = (c: number) => PADDING + c * cellW;
  const getDotY = (r: number) => PADDING + r * cellH;

  const handleEdgeClick = (edge: Edge) => {
    if (!isInteractive) return;
    onClaimEdge(edge);
  };

  const handleKeyDown = (e: React.KeyboardEvent, edge: Edge) => {
    if (!isInteractive) return;
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onClaimEdge(edge);
    }
  };

  const activeColorHex = currentPlayer === "orange" ? "#e0530a" : "#2563eb";

  // Check if a dot sits at either endpoint of the most recent claimed edge for micro-pop
  const isConnectedToLastEdge = (r: number, c: number): boolean => {
    if (!lastMove) return false;
    const { type, row, col } = lastMove.edge;
    if (type === "h") {
      return r === row && (c === col || c === col + 1);
    }
    return c === col && (r === row || r === row + 1);
  };

  return (
    <div
      className={`dab-board-frame ttt-board-frame relative aspect-square mx-auto select-none touch-manipulation rounded-2xl sm:rounded-3xl bg-[#18181c] border border-[#2c2c34] overflow-hidden ${boardKickClass}`}
      style={boardKickStyle}
    >
      <svg
        viewBox={`0 0 ${SVG_SIZE} ${SVG_SIZE}`}
        className="relative z-[5] w-full h-full p-2"
      >
        <defs>
          <radialGradient id="dab-dot-grad" cx="35%" cy="30%" r="65%">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="65%" stopColor="#d4d4d8" />
            <stop offset="100%" stopColor="#a1a1aa" />
          </radialGradient>
          <radialGradient id="dab-box-orange" cx="50%" cy="50%" r="70%">
            <stop offset="0%" stopColor="#f97316" stopOpacity="0.44" />
            <stop offset="100%" stopColor="#e0530a" stopOpacity="0.22" />
          </radialGradient>
          <radialGradient id="dab-box-blue" cx="50%" cy="50%" r="70%">
            <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.44" />
            <stop offset="100%" stopColor="#2563eb" stopOpacity="0.22" />
          </radialGradient>
        </defs>

        {/* 1. Completed Boxes Grid with Kinetic Neighbor Recoil */}
        {boxes.map((rowArr, r) =>
          rowArr.map((owner, c) => {
            if (!owner) return null;
            const bx = getDotX(c) + 6;
            const by = getDotY(r) + 6;
            const bw = cellW - 12;
            const bh = cellH - 12;
            const isOrange = owner === "orange";
            const fx = getCellEffects(r, c);

            return (
              <g
                key={`box-${r}-${c}`}
                className={fx.motionClass}
                style={{
                  transformBox: "fill-box",
                  transformOrigin: "center",
                  ...fx.motionStyle,
                }}
              >
                <g className="dab-box-stamp">
                  <rect
                    x={bx}
                    y={by}
                    width={bw}
                    height={bh}
                    rx={10}
                    fill={isOrange ? "url(#dab-box-orange)" : "url(#dab-box-blue)"}
                    stroke={isOrange ? "#e0530a" : "#2563eb"}
                    strokeWidth={2}
                    strokeOpacity={0.78}
                  />
                  <text
                    x={bx + bw / 2}
                    y={by + bh / 2 + 6}
                    textAnchor="middle"
                    fontSize={Math.min(bw, bh) * 0.4}
                    fontWeight="bold"
                    fill={isOrange ? "#fdba74" : "#93c5fd"}
                    className="font-mono tracking-wider select-none pointer-events-none opacity-95"
                  >
                    {isOrange ? "O" : "B"}
                  </text>
                </g>
              </g>
            );
          })
        )}

        {/* 2. Horizontal Edges */}
        {horizontalEdges.map((rowArr, r) =>
          rowArr.map((owner, c) => {
            const edgeId = `h:${r}:${c}`;
            const x1 = getDotX(c);
            const y1 = getDotY(r);
            const x2 = getDotX(c + 1);
            const y2 = getDotY(r);
            const isClaimed = owner !== null;
            const isLast =
              lastMove?.edge.type === "h" &&
              lastMove.edge.row === r &&
              lastMove.edge.col === c;
            const isHovered = hoveredEdgeId === edgeId;

            return (
              <g key={edgeId}>
                {/* Soft glowing preview or most-recent move highlight */}
                {(isClaimed && isLast) || (isHovered && isInteractive && !isClaimed) ? (
                  <line
                    x1={x1}
                    y1={y1}
                    x2={x2}
                    y2={y2}
                    stroke={
                      isClaimed
                        ? owner === "orange"
                          ? "#fb923c"
                          : "#60a5fa"
                        : activeColorHex
                    }
                    strokeWidth={isClaimed ? 12 : 10}
                    strokeOpacity={isClaimed ? 0.36 : 0.24}
                    strokeLinecap="round"
                  />
                ) : null}

                {/* Visual line (elastic draw on latest claimed edge) */}
                <line
                  key={isLast && isClaimed ? `${edgeId}-move-${state.moveCount}` : edgeId}
                  x1={x1}
                  y1={y1}
                  x2={x2}
                  y2={y2}
                  stroke={
                    isClaimed
                      ? owner === "orange"
                        ? "#e0530a"
                        : "#2563eb"
                      : isHovered && isInteractive
                      ? activeColorHex
                      : "#2f3138"
                  }
                  strokeWidth={isClaimed ? (isLast ? 6.5 : 5.5) : isHovered && isInteractive ? 4.5 : 2}
                  strokeDasharray={!isClaimed && !isHovered ? "4 5" : undefined}
                  strokeLinecap="round"
                  style={
                    isLast && isClaimed
                      ? ({ "--dab-len": Math.ceil(cellW) } as CSSProperties)
                      : undefined
                  }
                  className={isLast && isClaimed ? "dab-edge-draw" : "transition-colors duration-150"}
                />

                {!isClaimed && (
                  <line
                    x1={x1}
                    y1={y1}
                    x2={x2}
                    y2={y2}
                    stroke="transparent"
                    strokeWidth={36}
                    strokeLinecap="round"
                    style={{ pointerEvents: "all" }}
                    className={`focus:outline-none ${
                      isInteractive ? "cursor-pointer" : "cursor-not-allowed"
                    }`}
                    tabIndex={isInteractive ? 0 : -1}
                    role="button"
                    aria-label={`Claim horizontal line at row ${r + 1}, column ${c + 1}`}
                    onClick={() => {
                      setHoveredEdgeId(null);
                      handleEdgeClick({ type: "h", row: r, col: c });
                    }}
                    onPointerDown={() => isInteractive && setHoveredEdgeId(edgeId)}
                    onKeyDown={(e) => handleKeyDown(e, { type: "h", row: r, col: c })}
                    onPointerEnter={() => isInteractive && setHoveredEdgeId(edgeId)}
                    onPointerLeave={() => setHoveredEdgeId(null)}
                  />
                )}
              </g>
            );
          })
        )}

        {/* 3. Vertical Edges */}
        {verticalEdges.map((rowArr, r) =>
          rowArr.map((owner, c) => {
            const edgeId = `v:${r}:${c}`;
            const x1 = getDotX(c);
            const y1 = getDotY(r);
            const x2 = getDotX(c);
            const y2 = getDotY(r + 1);
            const isClaimed = owner !== null;
            const isLast =
              lastMove?.edge.type === "v" &&
              lastMove.edge.row === r &&
              lastMove.edge.col === c;
            const isHovered = hoveredEdgeId === edgeId;

            return (
              <g key={edgeId}>
                {(isClaimed && isLast) || (isHovered && isInteractive && !isClaimed) ? (
                  <line
                    x1={x1}
                    y1={y1}
                    x2={x2}
                    y2={y2}
                    stroke={
                      isClaimed
                        ? owner === "orange"
                          ? "#fb923c"
                          : "#60a5fa"
                        : activeColorHex
                    }
                    strokeWidth={isClaimed ? 12 : 10}
                    strokeOpacity={isClaimed ? 0.36 : 0.24}
                    strokeLinecap="round"
                  />
                ) : null}

                <line
                  key={isLast && isClaimed ? `${edgeId}-move-${state.moveCount}` : edgeId}
                  x1={x1}
                  y1={y1}
                  x2={x2}
                  y2={y2}
                  stroke={
                    isClaimed
                      ? owner === "orange"
                        ? "#e0530a"
                        : "#2563eb"
                      : isHovered && isInteractive
                      ? activeColorHex
                      : "#2f3138"
                  }
                  strokeWidth={isClaimed ? (isLast ? 6.5 : 5.5) : isHovered && isInteractive ? 4.5 : 2}
                  strokeDasharray={!isClaimed && !isHovered ? "4 5" : undefined}
                  strokeLinecap="round"
                  style={
                    isLast && isClaimed
                      ? ({ "--dab-len": Math.ceil(cellH) } as CSSProperties)
                      : undefined
                  }
                  className={isLast && isClaimed ? "dab-edge-draw" : "transition-colors duration-150"}
                />

                {!isClaimed && (
                  <line
                    x1={x1}
                    y1={y1}
                    x2={x2}
                    y2={y2}
                    stroke="transparent"
                    strokeWidth={36}
                    strokeLinecap="round"
                    style={{ pointerEvents: "all" }}
                    className={`focus:outline-none ${
                      isInteractive ? "cursor-pointer" : "cursor-not-allowed"
                    }`}
                    tabIndex={isInteractive ? 0 : -1}
                    role="button"
                    aria-label={`Claim vertical line at row ${r + 1}, column ${c + 1}`}
                    onClick={() => {
                      setHoveredEdgeId(null);
                      handleEdgeClick({ type: "v", row: r, col: c });
                    }}
                    onPointerDown={() => isInteractive && setHoveredEdgeId(edgeId)}
                    onKeyDown={(e) => handleKeyDown(e, { type: "v", row: r, col: c })}
                    onPointerEnter={() => isInteractive && setHoveredEdgeId(edgeId)}
                    onPointerLeave={() => setHoveredEdgeId(null)}
                  />
                )}
              </g>
            );
          })
        )}

        {/* 4. Raised Bead Pegs with Micro-Pop on Newly Connected Dots */}
        {Array.from({ length: config.rows + 1 }).map((_, r) =>
          Array.from({ length: config.cols + 1 }).map((_, c) => {
            const cx = getDotX(c);
            const cy = getDotY(r);
            const isConnectedDot = isConnectedToLastEdge(r, c);
            return (
              <g
                key={
                  isConnectedDot
                    ? `dot-${r}-${c}-move-${state.moveCount}`
                    : `dot-${r}-${c}`
                }
                className={isConnectedDot ? "ttt-mark-pop pointer-events-none" : "pointer-events-none"}
                style={{ transformBox: "fill-box", transformOrigin: "center" }}
              >
                <circle
                  cx={cx}
                  cy={cy}
                  r={6.5}
                  fill="url(#dab-dot-grad)"
                  stroke="#18181c"
                  strokeWidth={2}
                />
                <circle
                  cx={cx - 1.4}
                  cy={cy - 1.4}
                  r={1.6}
                  fill="#ffffff"
                  fillOpacity={0.7}
                />
              </g>
            );
          })
        )}
      </svg>
    </div>
  );
}
