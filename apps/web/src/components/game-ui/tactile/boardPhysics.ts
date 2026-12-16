/**
 * Pure deterministic board recoil and wall-impact math helpers.
 * Zero React or DOM dependencies so board game logic & unit tests stay pure.
 */

export type BoardWallEdge = "top" | "bottom" | "left" | "right";

export interface GridCoord {
  row: number;
  col: number;
}

export interface NeighborRecoil {
  /** Horizontal push delta in px away from the origin tap. */
  dx: number;
  /** Vertical push delta in px away from the origin tap. */
  dy: number;
  /** Brief scale compression ratio at peak recoil (`<= 1`). */
  scale: number;
  /** Wave propagation delay in ms based on radial distance. */
  delayMs: number;
  /** Manhattan grid distance from the origin cell. */
  distance: number;
}

export interface BoardWallImpact {
  edge: BoardWallEdge;
  /** Normalized 0..1 impact coordinate along the wall edge. */
  offset: number;
  /** Suggested board frame directional micro-kick in px along X. */
  kickX: number;
  /** Suggested board frame directional micro-kick in px along Y. */
  kickY: number;
}

const ORTHOGONAL_RECOIL_PX = 4.5;
const DIAGONAL_RECOIL_PX = 3;
const DIST2_BASE_RECOIL_PX = 3.4;
const WALL_KICK_PX = 2.25;
const WAVE_DELAY_STEP_MS = 45;

function roundTwoDecimals(value: number): number {
  const rounded = Math.round(value * 100) / 100;
  return Object.is(rounded, -0) || Math.abs(rounded) < 1e-9 ? 0 : rounded;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function isInBounds(row: number, col: number, rows: number, cols: number): boolean {
  return (
    Number.isInteger(row) &&
    Number.isInteger(col) &&
    Number.isInteger(rows) &&
    Number.isInteger(cols) &&
    rows > 0 &&
    cols > 0 &&
    row >= 0 &&
    row < rows &&
    col >= 0 &&
    col < cols
  );
}

/**
 * Computes the outward invisible shockwave recoil vector, subtle compression scale,
 * and propagation delay experienced by a cell at `(targetRow, targetCol)` when an
 * impact originates at `(originRow, originCol)`.
 */
export function getNeighborRecoil(
  originRow: number,
  originCol: number,
  targetRow: number,
  targetCol: number,
  rows: number,
  cols: number,
): NeighborRecoil {
  if (
    !isInBounds(originRow, originCol, rows, cols) ||
    !isInBounds(targetRow, targetCol, rows, cols)
  ) {
    return { dx: 0, dy: 0, scale: 1, delayMs: 0, distance: 0 };
  }

  const dr = targetRow - originRow;
  const dc = targetCol - originCol;
  const absDr = Math.abs(dr);
  const absDc = Math.abs(dc);
  const manhattan = absDr + absDc;

  if (manhattan === 0) {
    return { dx: 0, dy: 0, scale: 1, delayMs: 0, distance: 0 };
  }

  const euclid = Math.hypot(dc, dr);
  const delayMs = Math.round(euclid * WAVE_DELAY_STEP_MS);

  // Immediate orthogonal neighbor: crisp 4.5px outward push + 0.965 dip
  if (manhattan === 1) {
    return {
      dx: roundTwoDecimals(Math.sign(dc) * ORTHOGONAL_RECOIL_PX),
      dy: roundTwoDecimals(Math.sign(dr) * ORTHOGONAL_RECOIL_PX),
      scale: 0.965,
      delayMs,
      distance: manhattan,
    };
  }

  // Immediate diagonal neighbor: balanced 3px push + 0.975 dip
  if (absDr === 1 && absDc === 1) {
    return {
      dx: roundTwoDecimals(Math.sign(dc) * DIAGONAL_RECOIL_PX),
      dy: roundTwoDecimals(Math.sign(dr) * DIAGONAL_RECOIL_PX),
      scale: 0.975,
      delayMs,
      distance: manhattan,
    };
  }

  // Secondary/farther echoes (~1.5px at distance 2, tapering smoothly outward)
  const magnitude = DIST2_BASE_RECOIL_PX * Math.pow(0.45, manhattan - 1);
  const scaleDip = clamp(1 - 0.015 / Math.pow(1.45, manhattan - 2), 0.98, 0.995);
  return {
    dx: roundTwoDecimals((dc / euclid) * magnitude),
    dy: roundTwoDecimals((dr / euclid) * magnitude),
    scale: roundTwoDecimals(scaleDip),
    delayMs,
    distance: manhattan,
  };
}

/**
 * Combines recoil vectors from one or more simultaneous wave origins (e.g. Chain Reaction
 * cascade explosions or Dots & Boxes multi-box captures).
 */
export function combineNeighborRecoils(
  origins: readonly GridCoord[],
  targetRow: number,
  targetCol: number,
  rows: number,
  cols: number,
): NeighborRecoil {
  if (origins.length === 0) {
    return { dx: 0, dy: 0, scale: 1, delayMs: 0, distance: 0 };
  }

  let totalDx = 0;
  let totalDy = 0;
  let minScale = 1;
  let minDelay = Number.POSITIVE_INFINITY;
  let minDist = Number.POSITIVE_INFINITY;

  for (const origin of origins) {
    if (origin.row === targetRow && origin.col === targetCol) {
      return { dx: 0, dy: 0, scale: 1, delayMs: 0, distance: 0 };
    }
    const r = getNeighborRecoil(origin.row, origin.col, targetRow, targetCol, rows, cols);
    if (r.distance === 0) continue;
    totalDx += r.dx;
    totalDy += r.dy;
    if (r.scale < minScale) minScale = r.scale;
    if (r.delayMs < minDelay) minDelay = r.delayMs;
    if (r.distance < minDist) minDist = r.distance;
  }

  if (minDist === Number.POSITIVE_INFINITY) {
    return { dx: 0, dy: 0, scale: 1, delayMs: 0, distance: 0 };
  }

  return {
    dx: roundTwoDecimals(clamp(totalDx, -6, 6)),
    dy: roundTwoDecimals(clamp(totalDy, -6, 6)),
    scale: roundTwoDecimals(minScale),
    delayMs: minDelay,
    distance: minDist,
  };
}

/**
 * Returns every outer board wall directly touching `(row, col)` along with
 * normalized edge impact position (`0..1`) and frame micro-kick vector.
 */
export function getImpactedBoardWalls(
  row: number,
  col: number,
  rows: number,
  cols: number,
): BoardWallImpact[] {
  if (!isInBounds(row, col, rows, cols)) {
    return [];
  }

  const normX = roundTwoDecimals((col + 0.5) / cols);
  const normY = roundTwoDecimals((row + 0.5) / rows);
  const walls: BoardWallImpact[] = [];

  if (row === 0) {
    walls.push({ edge: "top", offset: normX, kickX: 0, kickY: -WALL_KICK_PX });
  }
  if (row === rows - 1) {
    walls.push({ edge: "bottom", offset: normX, kickX: 0, kickY: WALL_KICK_PX });
  }
  if (col === 0) {
    walls.push({ edge: "left", offset: normY, kickX: -WALL_KICK_PX, kickY: 0 });
  }
  if (col === cols - 1) {
    walls.push({ edge: "right", offset: normY, kickX: WALL_KICK_PX, kickY: 0 });
  }

  return walls;
}
