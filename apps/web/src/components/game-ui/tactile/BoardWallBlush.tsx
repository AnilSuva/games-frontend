"use client";

import type { BoardWallImpact } from "./boardPhysics";

interface BoardWallBlushProps {
  walls: readonly BoardWallImpact[];
  color?: string;
  waveSeq: number;
}

/**
 * Retained as a no-op stub. Board wall impacts now express purely through
 * dimensionless transform micro-kicks without flashing colored wall bands.
 */
export function BoardWallBlush(_props: BoardWallBlushProps) {
  void _props;
  return null;
}
