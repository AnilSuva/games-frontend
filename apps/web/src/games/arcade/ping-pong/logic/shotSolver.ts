import {
  BALL_RADIUS,
  NET_HEIGHT,
  NET_Y,
  TABLE_HEIGHT,
  TABLE_MARGIN_X,
  TABLE_MARGIN_Y,
  TABLE_WIDTH,
} from "../config/constants";

export const TABLE_LEFT = TABLE_MARGIN_X;
export const TABLE_RIGHT = TABLE_MARGIN_X + TABLE_WIDTH;
export const TABLE_TOP = TABLE_MARGIN_Y;
export const TABLE_BOTTOM = TABLE_MARGIN_Y + TABLE_HEIGHT;
export const HALF_TABLE_LENGTH = TABLE_HEIGHT / 2;

export const BALL_GRAVITY = 980;
export const NET_CLEARANCE_MARGIN = BALL_RADIUS * 1.4;
export const DEFAULT_STRIKE_Z = 14;
export const POST_BOUNCE_VZ = 215;
export const POST_BOUNCE_XY_DAMPING = 0.88;
export const POST_BOUNCE_SPIN_DECAY = 0.35;
export const STRIKE_COOLDOWN_MS = 120;

export function clamp(val: number, min: number, max: number): number {
  return Math.min(Math.max(val, min), max);
}

export interface SolveShotParams {
  side: "orange" | "blue";
  x0: number;
  y0: number;
  z0?: number;
  swipeVx: number;
  swipeVy: number;
  paddleOffsetX?: number;
  targetXOverride?: number;
  powerOverride?: number;
}

export interface SolvedShot {
  vx: number;
  vy: number;
  vz: number;
  spinAccelX: number;
  flightTime: number;
  targetX: number;
  targetY: number;
  powerRatio: number;
  zAtNet: number;
}

export function solveTableTennisShot(params: SolveShotParams): SolvedShot {
  const x0 = Number.isFinite(params.x0) ? params.x0 : 0;
  const y0 = Number.isFinite(params.y0) ? params.y0 : 0;
  const swipeVx = Number.isFinite(params.swipeVx) ? params.swipeVx : 0;
  const swipeVy = Number.isFinite(params.swipeVy) ? params.swipeVy : 0;
  const paddleOffsetX =
    typeof params.paddleOffsetX === "number" && Number.isFinite(params.paddleOffsetX)
      ? params.paddleOffsetX
      : 0;
  const z0 = Math.max(
    0,
    typeof params.z0 === "number" && Number.isFinite(params.z0) ? params.z0 : DEFAULT_STRIKE_Z
  );
  const targetXOverride = typeof params.targetXOverride === "number" ? params.targetXOverride : undefined;
  const powerOverride = typeof params.powerOverride === "number" ? params.powerOverride : undefined;

  const forwardVy = params.side === "orange" ? -swipeVy : swipeVy;
  const powerRatio = powerOverride !== undefined
    ? clamp(powerOverride, 0, 1)
    : clamp(Math.max(0, forwardVy) / 520, 0, 1);

  const dirY = params.side === "orange" ? -1 : 1;
  const depthFrac = 0.28 + 0.68 * powerRatio - 0.08 * powerRatio * powerRatio;

  const yMargin = BALL_RADIUS * 1.5;
  const rawTargetY = NET_Y + dirY * (depthFrac * HALF_TABLE_LENGTH);

  let targetY: number;
  if (dirY < 0) {
    targetY = clamp(rawTargetY, TABLE_TOP + yMargin, NET_Y - yMargin);
  } else {
    targetY = clamp(rawTargetY, NET_Y + yMargin, TABLE_BOTTOM - yMargin);
  }

  const xMargin = BALL_RADIUS * 1.8;
  let targetX: number;
  if (targetXOverride !== undefined) {
    targetX = targetXOverride;
  } else {
    targetX = x0 + clamp(paddleOffsetX, -1, 1) * 95 + clamp(swipeVx / 480, -1, 1) * 75;
  }
  targetX = clamp(targetX, TABLE_LEFT + xMargin, TABLE_RIGHT - xMargin);

  let T = 0.62 - 0.34 * powerRatio;
  const spinAccelX = clamp(swipeVx * 0.45, -260, 260);

  let vy = (targetY - y0) / T;
  let vz = (0.5 * BALL_GRAVITY * T * T - z0) / T;

  const r = (NET_Y - y0) / (targetY - y0);
  let zAtNet = z0;

  if (r > 0 && r < 1) {
    const tNet = r * T;
    zAtNet = z0 + vz * tNet - 0.5 * BALL_GRAVITY * tNet * tNet;
    const minNetZ = NET_HEIGHT + NET_CLEARANCE_MARGIN;

    if (zAtNet < minNetZ) {
      const needed = minNetZ - z0 * (1 - r);
      if (needed > 0) {
        const minT = Math.sqrt(needed / (0.5 * BALL_GRAVITY * r * (1 - r)));
        T = Math.max(T, minT);
        vy = (targetY - y0) / T;
        vz = (0.5 * BALL_GRAVITY * T * T - z0) / T;
      }
    }
  }

  if (r > 0 && r < 1) {
    const tNet = r * T;
    zAtNet = z0 + vz * tNet - 0.5 * BALL_GRAVITY * tNet * tNet;
  } else {
    zAtNet = z0;
  }

  const vx = (targetX - x0 - 0.5 * spinAccelX * T * T) / T;

  return {
    vx,
    vy,
    vz,
    spinAccelX,
    flightTime: T,
    targetX,
    targetY,
    powerRatio,
    zAtNet,
  };
}

export interface BallisticState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  spinAccelX: number;
}

export function stepBallisticBall(
  state: BallisticState,
  dt: number
): { bounced: boolean; bounceX: number; bounceY: number } {
  state.x += (state.vx + 0.5 * state.spinAccelX * dt) * dt;
  state.vx += state.spinAccelX * dt;
  state.y += state.vy * dt;
  state.z += (state.vz - 0.5 * BALL_GRAVITY * dt) * dt;
  state.vz -= BALL_GRAVITY * dt;

  if (state.z <= 0) {
    state.z = 0;
    const isWithinTable =
      state.x >= TABLE_LEFT &&
      state.x <= TABLE_RIGHT &&
      state.y >= TABLE_TOP &&
      state.y <= TABLE_BOTTOM;

    if (isWithinTable) {
      state.vz = POST_BOUNCE_VZ;
      state.vx *= POST_BOUNCE_XY_DAMPING;
      state.vy *= POST_BOUNCE_XY_DAMPING;
      state.spinAccelX *= POST_BOUNCE_SPIN_DECAY;
      return { bounced: true, bounceX: state.x, bounceY: state.y };
    }
  }

  return { bounced: false, bounceX: state.x, bounceY: state.y };
}

export function sweptCircleSegmentHit(
  ballX: number,
  ballY: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
  hitRadius: number
): { hit: boolean; closestX: number; closestY: number; dist: number } {
  const abx = bx - ax;
  const aby = by - ay;
  const abLenSq = abx * abx + aby * aby;

  let t = 0;
  if (abLenSq > 0) {
    t = ((ballX - ax) * abx + (ballY - ay) * aby) / abLenSq;
    t = Math.max(0, Math.min(1, t));
  }

  const closestX = ax + t * abx;
  const closestY = ay + t * aby;
  const dx = ballX - closestX;
  const dy = ballY - closestY;
  const dist = Math.sqrt(dx * dx + dy * dy);

  return { hit: dist <= hitRadius, closestX, closestY, dist };
}