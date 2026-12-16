"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import {
  combineNeighborRecoils,
  getImpactedBoardWalls,
  type BoardWallImpact,
  type GridCoord,
  type NeighborRecoil,
} from "./boardPhysics";

export interface BoardShockwaveState {
  seq: number;
  origins: readonly GridCoord[];
  originSet: Set<string>;
  walls: readonly BoardWallImpact[];
  kickX: number;
  kickY: number;
}

export interface TriggerShockwaveParams {
  origins: readonly GridCoord[];
  /** Multiplier for board micro-kick (e.g. `1.25` for heavy slam / capture). */
  kickScale?: number;
}

const WAVE_TTL_MS = 520;

/**
 * Shared colorless physical shockwave controller for grid games.
 * Manages GPU-composited origin press-settle, staggered neighbor cell recoil,
 * and board frame directional micro-kick with zero color flashes or wave washes.
 */
export function useBoardShockwave(rows: number, cols: number) {
  const [wave, setWave] = useState<BoardShockwaveState | null>(null);

  const nextSeqRef = useRef(0);
  const waveTimerRef = useRef<number | null>(null);
  const isMountedRef = useRef(true);

  const clearShockwave = useCallback(() => {
    if (waveTimerRef.current !== null) {
      window.clearTimeout(waveTimerRef.current);
      waveTimerRef.current = null;
    }
    setWave(null);
  }, []);

  const triggerWave = useCallback(
    ({ origins, kickScale = 1 }: TriggerShockwaveParams) => {
      if (!isMountedRef.current || typeof window === "undefined" || origins.length === 0) {
        return;
      }

      const seq = ++nextSeqRef.current;
      const originSet = new Set<string>();
      const allWalls: BoardWallImpact[] = [];
      const seenWallKeys = new Set<string>();

      for (const origin of origins) {
        originSet.add(`${origin.row},${origin.col}`);
        const impacted = getImpactedBoardWalls(origin.row, origin.col, rows, cols);
        for (const w of impacted) {
          const key = `${w.edge}:${w.offset}`;
          if (!seenWallKeys.has(key)) {
            seenWallKeys.add(key);
            allWalls.push(w);
          }
        }
      }

      const rawKickX = allWalls.reduce((sum, w) => sum + w.kickX, 0);
      const rawKickY = allWalls.reduce((sum, w) => sum + w.kickY, 0);
      const kickX = Math.max(-3.5, Math.min(3.5, Number((rawKickX * kickScale).toFixed(2))));
      const kickY = Math.max(-3.5, Math.min(3.5, Number((rawKickY * kickScale).toFixed(2))));

      setWave({
        seq,
        origins,
        originSet,
        walls: allWalls,
        kickX,
        kickY,
      });

      if (waveTimerRef.current !== null) {
        window.clearTimeout(waveTimerRef.current);
      }
      waveTimerRef.current = window.setTimeout(() => {
        waveTimerRef.current = null;
        if (isMountedRef.current) {
          setWave((curr) => (curr?.seq === seq ? null : curr));
        }
      }, WAVE_TTL_MS);
    },
    [rows, cols],
  );

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (waveTimerRef.current !== null) {
        window.clearTimeout(waveTimerRef.current);
      }
    };
  }, []);

  const getCellEffects = useCallback(
    (row: number, col: number): {
      isOrigin: boolean;
      recoil: NeighborRecoil | null;
      motionClass: string;
      motionStyle: CSSProperties | undefined;
    } => {
      if (!wave) {
        return {
          isOrigin: false,
          recoil: null,
          motionClass: "",
          motionStyle: undefined,
        };
      }

      const isOrigin = wave.originSet.has(`${row},${col}`);
      if (isOrigin) {
        return {
          isOrigin: true,
          recoil: null,
          motionClass:
            wave.seq % 2 === 0 ? "tactile-origin-settle-a" : "tactile-origin-settle-b",
          motionStyle: undefined,
        };
      }

      const recoil = combineNeighborRecoils(wave.origins, row, col, rows, cols);
      if (recoil.distance === 0 || (recoil.dx === 0 && recoil.dy === 0)) {
        return {
          isOrigin: false,
          recoil: null,
          motionClass: "",
          motionStyle: undefined,
        };
      }

      return {
        isOrigin: false,
        recoil,
        motionClass:
          wave.seq % 2 === 0 ? "ttt-cell-recoil-a" : "ttt-cell-recoil-b",
        motionStyle: {
          "--recoil-x": `${recoil.dx}px`,
          "--recoil-y": `${recoil.dy}px`,
          "--recoil-scale": recoil.scale,
          "--recoil-delay": `${recoil.delayMs}ms`,
        } as CSSProperties,
      };
    },
    [wave, rows, cols],
  );

  const hasKick = Boolean(wave && (wave.kickX !== 0 || wave.kickY !== 0));
  const boardKickClass = hasKick && wave
    ? wave.seq % 2 === 0
      ? "ttt-board-kick-a"
      : "ttt-board-kick-b"
    : "";
  const boardKickStyle = hasKick && wave
    ? ({
        "--board-kick-x": `${wave.kickX}px`,
        "--board-kick-y": `${wave.kickY}px`,
      } as CSSProperties)
    : undefined;

  return {
    wave,
    triggerWave,
    clearShockwave,
    getCellEffects,
    boardKickClass,
    boardKickStyle,
  };
}
