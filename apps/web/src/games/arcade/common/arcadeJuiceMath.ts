/**
 * Pure deterministic math helpers for Wave 3 Arcade FX:
 * tapered trails, capped spark pools, and damped camera micro-shake.
 * Zero Phaser or DOM dependencies so Node tests can verify every calculation directly.
 */

export const MAX_ACTIVE_SPARKS = 80;
export const MAX_MICRO_SHAKE_PX = 6;
export const DEFAULT_TRAIL_MAX_AGE_MS = 260;

export interface TrailPoint {
  x: number;
  y: number;
  ageMs: number;
}

export interface TaperedTrailSample {
  x: number;
  y: number;
  radius: number;
  alpha: number;
}

export type SparkShape = "spark" | "shard" | "square";

export interface SparkParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  color: number;
  alpha: number;
  ageMs: number;
  maxLifeMs: number;
  /** Per-60fps-frame multiplicative velocity damping (`0..1`). */
  drag: number;
  gravityY: number;
  shape?: SparkShape;
}

export interface MicroShakeState {
  intensityPx: number;
  durationMs: number;
  elapsedMs: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/**
 * Appends `(x, y)` to a bounded ring-buffer trail, enforcing `maxPoints` and
 * skipping micro-jitter duplicates within `minDistPx`.
 */
export function pushTrailPoint(
  points: readonly TrailPoint[],
  x: number,
  y: number,
  maxPoints: number,
  minDistPx = 1.5,
): TrailPoint[] {
  if (maxPoints <= 0) return [];

  const next = points.slice();
  const last = next[next.length - 1];
  if (last && minDistPx > 0) {
    const dist = Math.hypot(x - last.x, y - last.y);
    if (dist < minDistPx) {
      return next;
    }
  }

  next.push({ x, y, ageMs: 0 });
  if (next.length > maxPoints) {
    return next.slice(next.length - maxPoints);
  }
  return next;
}

/**
 * Advances all trail points by `deltaMs` and drops expired points (`ageMs >= maxAgeMs`).
 */
export function pruneTrailPoints(
  points: readonly TrailPoint[],
  deltaMs: number,
  maxAgeMs = DEFAULT_TRAIL_MAX_AGE_MS,
): TrailPoint[] {
  if (points.length === 0 || maxAgeMs <= 0) return [];

  const dtMs = Math.max(0, deltaMs);
  const kept: TrailPoint[] = [];
  for (let i = 0; i < points.length; i += 1) {
    const aged = points[i].ageMs + dtMs;
    if (aged < maxAgeMs) {
      kept.push({
        x: points[i].x,
        y: points[i].y,
        ageMs: aged,
      });
    }
  }
  return kept;
}

/**
 * Converts ordered trail points (`oldest -> newest`) into tapered radius & alpha samples.
 * When `reducedMotion` is enabled, alpha and thickness are toned down cleanly.
 */
export function computeTrailSamples(
  points: readonly TrailPoint[],
  baseRadius: number,
  maxAgeMs = DEFAULT_TRAIL_MAX_AGE_MS,
  reducedMotion = false,
): TaperedTrailSample[] {
  const count = points.length;
  if (count === 0 || baseRadius <= 0 || maxAgeMs <= 0) return [];

  const peakAlpha = reducedMotion ? 0.24 : 0.62;
  const radiusScale = reducedMotion ? 0.65 : 1;

  const samples: TaperedTrailSample[] = [];
  for (let i = 0; i < count; i += 1) {
    const p = points[i];
    const orderFactor = (i + 1) / count;
    const lifeFactor = clamp(1 - p.ageMs / maxAgeMs, 0, 1);
    const taper = orderFactor * lifeFactor;

    samples.push({
      x: p.x,
      y: p.y,
      radius: Math.max(0.5, baseRadius * radiusScale * (0.2 + 0.8 * taper)),
      alpha: clamp(peakAlpha * taper, 0, peakAlpha),
    });
  }
  return samples;
}

/**
 * Appends incoming spark particles while enforcing a strict mobile-safe cap (`<= maxPool`).
 */
export function addSparksToPool(
  pool: readonly SparkParticle[],
  incoming: readonly SparkParticle[],
  maxPool = MAX_ACTIVE_SPARKS,
): SparkParticle[] {
  if (maxPool <= 0) return [];
  if (incoming.length === 0) {
    return pool.length > maxPool ? pool.slice(pool.length - maxPool) : pool.slice();
  }

  const combined = pool.concat(incoming);
  if (combined.length > maxPool) {
    return combined.slice(combined.length - maxPool);
  }
  return combined;
}

/**
 * Advances all spark particles by `deltaMs` (motion, drag, gravity, alpha fade)
 * and removes expired sparks.
 */
export function stepSparks(
  pool: readonly SparkParticle[],
  deltaMs: number,
): SparkParticle[] {
  if (pool.length === 0) return [];

  const clampedMs = Math.max(0, Math.min(deltaMs, 50));
  const dtSec = clampedMs / 1000;
  const next: SparkParticle[] = [];

  for (let i = 0; i < pool.length; i += 1) {
    const p = pool[i];
    const nextAge = p.ageMs + clampedMs;
    if (p.maxLifeMs <= 0 || nextAge >= p.maxLifeMs) {
      continue;
    }

    const damping = Math.pow(clamp(p.drag, 0.5, 1), dtSec * 60);
    const nextVx = p.vx * damping;
    const nextVy = (p.vy + p.gravityY * dtSec) * damping;

    next.push({
      x: p.x + nextVx * dtSec,
      y: p.y + nextVy * dtSec,
      vx: nextVx,
      vy: nextVy,
      radius: p.radius,
      color: p.color,
      alpha: clamp(1 - nextAge / p.maxLifeMs, 0, 1),
      ageMs: nextAge,
      maxLifeMs: p.maxLifeMs,
      drag: p.drag,
      gravityY: p.gravityY,
      shape: p.shape,
    });
  }

  return next;
}

/**
 * Clamps camera micro-shake intensity, returning `0` when reduced motion is preferred.
 */
export function clampMicroShakeIntensity(
  intensityPx: number,
  reducedMotion: boolean,
): number {
  if (reducedMotion || !Number.isFinite(intensityPx) || intensityPx <= 0) {
    return 0;
  }
  return clamp(intensityPx, 0, MAX_MICRO_SHAKE_PX);
}

/**
 * Steps damped camera micro-shake and returns `(offsetX, offsetY)` + next state (`null` when settled).
 */
export function computeMicroShakeOffset(
  state: MicroShakeState | null,
  deltaMs: number,
  reducedMotion: boolean,
  randX = Math.random(),
  randY = Math.random(),
): { offsetX: number; offsetY: number; nextState: MicroShakeState | null } {
  if (!state || reducedMotion || state.durationMs <= 0) {
    return { offsetX: 0, offsetY: 0, nextState: null };
  }

  const clampedIntensity = clampMicroShakeIntensity(state.intensityPx, reducedMotion);
  const nextElapsed = state.elapsedMs + Math.max(0, deltaMs);

  if (clampedIntensity <= 0 || nextElapsed >= state.durationMs) {
    return { offsetX: 0, offsetY: 0, nextState: null };
  }

  const progress = clamp(nextElapsed / state.durationMs, 0, 1);
  const falloff = Math.pow(1 - progress, 1.45);
  const magnitude = clampedIntensity * falloff;

  return {
    offsetX: (randX * 2 - 1) * magnitude,
    offsetY: (randY * 2 - 1) * magnitude,
    nextState: {
      intensityPx: clampedIntensity,
      durationMs: state.durationMs,
      elapsedMs: nextElapsed,
    },
  };
}
