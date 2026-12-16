import { MAX_LAUNCH_SPEED } from "../game/physics";
import type { Vector2 } from "../game/types";

export type AimStep = "aiming" | "power";

export const MIN_POWER_RATIO = 0.05;
export const MAX_POWER_RATIO = 1.0;
export const DEFAULT_POWER_RATIO = 0.55;

export interface StrokeVectorResult {
  aim: Vector2;
  power: number;
  vx: number;
  vy: number;
  speed: number;
}

/**
 * Normalizes an angle in radians cleanly into [-Math.PI, Math.PI].
 */
export function normalizeAngleRad(angleRad: number): number {
  if (!Number.isFinite(angleRad)) {
    return -Math.PI / 2;
  }
  let normalized = angleRad % (Math.PI * 2);
  if (normalized > Math.PI) {
    normalized -= Math.PI * 2;
  }
  if (normalized < -Math.PI) {
    normalized += Math.PI * 2;
  }
  if (Object.is(normalized, -0)) {
    return 0;
  }
  return normalized;
}

/**
 * Computes the forward aim angle (radians) from the ball position directly toward
 * a target point on the course. Because players point forward toward where they
 * want the ball to go, zero backward pull-room is required near walls or edges.
 */
export function computeAngleTowardPoint(
  ballX: number,
  ballY: number,
  targetX: number,
  targetY: number,
  fallbackAngleRad = -Math.PI / 2
): number {
  const dx = targetX - ballX;
  const dy = targetY - ballY;
  if (!Number.isFinite(dx) || !Number.isFinite(dy) || Math.hypot(dx, dy) < 1e-4) {
    return normalizeAngleRad(fallbackAngleRad);
  }
  return normalizeAngleRad(Math.atan2(dy, dx));
}

/**
 * Computes the default pre-aim angle pointing cleanly toward the current hole cup.
 */
export function computeDefaultHoleAngle(
  ballX: number,
  ballY: number,
  holeX: number,
  holeY: number
): number {
  return computeAngleTowardPoint(ballX, ballY, holeX, holeY, -Math.PI / 2);
}

/**
 * Nudges an aim angle in radians by deltaDeg degrees and wraps cleanly in [-PI, PI].
 */
export function nudgeAngle(angleRad: number, deltaDeg: number): number {
  if (!Number.isFinite(deltaDeg)) {
    return normalizeAngleRad(angleRad);
  }
  return normalizeAngleRad(angleRad + (deltaDeg * Math.PI) / 180);
}

/**
 * Clamps a power ratio into [MIN_POWER_RATIO, MAX_POWER_RATIO] so dragging past
 * the right edge snaps cleanly to 1.0 (100%) and left edge clamps to MIN_POWER_RATIO.
 */
export function clampPowerRatio(rawRatio: number): number {
  if (!Number.isFinite(rawRatio)) {
    return MIN_POWER_RATIO;
  }
  if (rawRatio <= MIN_POWER_RATIO) {
    return MIN_POWER_RATIO;
  }
  if (rawRatio >= MAX_POWER_RATIO) {
    return MAX_POWER_RATIO;
  }
  return rawRatio;
}

/**
 * Maps a horizontal pointer X coordinate across a power-bar DOM track to [MIN_POWER_RATIO, 1.0].
 * Snaps cleanly to exact 1.0 near the far-right edge for effortless 100% power hits on touch.
 */
export function computePowerRatioFromTrack(
  clientX: number,
  trackLeft: number,
  trackWidth: number
): number {
  if (!Number.isFinite(clientX) || !Number.isFinite(trackLeft) || !Number.isFinite(trackWidth) || trackWidth <= 0) {
    return MIN_POWER_RATIO;
  }
  const raw = (clientX - trackLeft) / trackWidth;
  if (raw >= 0.985) {
    return MAX_POWER_RATIO;
  }
  return clampPowerRatio(raw);
}

/**
 * Converts an aim angle (radians) and power ratio into the normalized vector & power
 * consumed by MiniGolfScene / useOnlineMiniGolf as well as scaled velocity components.
 */
export function computeStrokeVector(
  angleRad: number,
  powerRatio: number,
  maxSpeed = MAX_LAUNCH_SPEED
): StrokeVectorResult {
  const normalizedAngle = normalizeAngleRad(angleRad);
  const power = clampPowerRatio(powerRatio);
  const cos = Math.cos(normalizedAngle);
  const sin = Math.sin(normalizedAngle);
  const aimX = Math.abs(cos) < 1e-12 ? 0 : cos;
  const aimY = Math.abs(sin) < 1e-12 ? 0 : sin;
  const speed = power * maxSpeed;

  return {
    aim: { x: aimX, y: aimY },
    power,
    vx: aimX * speed,
    vy: aimY * speed,
    speed,
  };
}

/**
 * Discrete threshold bucket (0..4) for subtle haptic clicks at 25%, 50%, 75%, and 100%.
 */
export function getPowerThresholdIndex(powerRatio: number): number {
  const p = clampPowerRatio(powerRatio);
  if (p >= 0.995) return 4;
  if (p >= 0.75) return 3;
  if (p >= 0.5) return 2;
  if (p >= 0.25) return 1;
  return 0;
}

/**
 * Returns hex integer color for Phaser graphics preview matching the horizontal bar gradient:
 * soft emerald (<=40%) -> warm amber (<=75%) -> bold crimson-orange (>75%).
 */
export function getPowerBandHex(powerRatio: number): number {
  const p = clampPowerRatio(powerRatio);
  if (p > 0.75) return 0xe0530a;
  if (p > 0.4) return 0xf59e0b;
  return 0x22c55e;
}
