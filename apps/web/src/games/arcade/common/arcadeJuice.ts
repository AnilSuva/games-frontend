import Phaser from "phaser";
import {
  DEFAULT_TRAIL_MAX_AGE_MS,
  MAX_ACTIVE_SPARKS,
  addSparksToPool,
  clampMicroShakeIntensity,
  computeMicroShakeOffset,
  computeTrailSamples,
  pruneTrailPoints,
  pushTrailPoint,
  stepSparks,
  type MicroShakeState,
  type SparkParticle,
  type SparkShape,
  type TrailPoint,
} from "./arcadeJuiceMath";

export interface SparkBurstOptions {
  minSpeed?: number;
  maxSpeed?: number;
  minSize?: number;
  maxSize?: number;
  lifeMs?: number;
  drag?: number;
  gravityY?: number;
  /** Center emission angle in radians; defaults to full 360° scatter when omitted. */
  angleRad?: number;
  /** Full angular spread in radians around `angleRad` (defaults to `2 * Math.PI`). */
  spreadRad?: number;
  shape?: SparkShape;
}

interface TrailEntry {
  color: number;
  baseRadius: number;
  maxPoints: number;
  maxAgeMs: number;
  points: TrailPoint[];
}

export interface FloatingTextOptions {
  fontSize?: string;
  risePx?: number;
  durationMs?: number;
  uprightForFlippedCamera?: boolean;
}

type ScaleableTarget = Phaser.GameObjects.GameObject &
  Phaser.GameObjects.Components.Transform & {
    __arcadeBaseScaleX?: number;
    __arcadeBaseScaleY?: number;
  };

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  try {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

/**
 * Lightweight, 100% cosmetic Phaser 4 juice controller:
 * - Pooled geometric sparks rendered in a single Graphics pass (`<= 80` live sparks)
 * - Shared tapered motion-ribbon Graphics pass
 * - Damped camera micro-shake via scroll offset (safe even with 180° rotated cameras)
 * - Non-blocking `punchScale` & floating score/callout text
 * - Auto-disposes on scene `SHUTDOWN` and `DESTROY`
 */
export class ArcadeJuiceController {
  private scene: Phaser.Scene;
  private isDestroyed = false;

  private trailGraphics: Phaser.GameObjects.Graphics;
  private sparksGraphics: Phaser.GameObjects.Graphics;

  private trails = new Map<string, TrailEntry>();
  private sparks: SparkParticle[] = [];
  private shakeState: MicroShakeState | null = null;
  private activeFloatingTexts = new Set<Phaser.GameObjects.Text>();

  private baseScrollX = 0;
  private baseScrollY = 0;

  constructor(
    scene: Phaser.Scene,
    options?: { trailDepth?: number; sparkDepth?: number; baseScrollX?: number; baseScrollY?: number },
  ) {
    this.scene = scene;
    this.baseScrollX = options?.baseScrollX ?? 0;
    this.baseScrollY = options?.baseScrollY ?? 0;

    this.trailGraphics = scene.add.graphics().setDepth(options?.trailDepth ?? 9);
    this.sparksGraphics = scene.add.graphics().setDepth(options?.sparkDepth ?? 29);

    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, this.destroy, this);
    scene.events.once(Phaser.Scenes.Events.DESTROY, this.destroy, this);
  }

  /** Must be called once per frame inside the scene's `update(time, delta)`. */
  public update(_time: number, deltaMs: number): void {
    if (this.isDestroyed) return;

    const dtMs = Math.max(0, Math.min(deltaMs, 50));
    const reduced = prefersReducedMotion();

    // 1. Damped camera micro-shake (around baseScroll so flipped Perspective stays exact)
    if (this.shakeState) {
      const { offsetX, offsetY, nextState } = computeMicroShakeOffset(
        this.shakeState,
        dtMs,
        reduced,
      );
      this.shakeState = nextState;
      this.scene.cameras?.main?.setScroll(
        this.baseScrollX + offsetX,
        this.baseScrollY + offsetY,
      );
    }

    // 2. Step & render trails
    this.trailGraphics.clear();
    for (const [id, entry] of this.trails.entries()) {
      entry.points = pruneTrailPoints(entry.points, dtMs, entry.maxAgeMs);
      if (entry.points.length === 0) {
        this.trails.delete(id);
        continue;
      }

      const samples = computeTrailSamples(
        entry.points,
        entry.baseRadius,
        entry.maxAgeMs,
        reduced,
      );
      for (let i = 1; i < samples.length; i += 1) {
        const a = samples[i - 1];
        const b = samples[i];
        this.trailGraphics.lineStyle(b.radius * 2, entry.color, b.alpha * 0.78);
        this.trailGraphics.lineBetween(a.x, a.y, b.x, b.y);
      }
      if (samples.length >= 1) {
        const tail = samples[samples.length - 1];
        this.trailGraphics.fillStyle(entry.color, tail.alpha * 0.65);
        this.trailGraphics.fillCircle(tail.x, tail.y, tail.radius);
      }
    }

    // 3. Step & render sparks in one shared Graphics pass (no expanding ring borders)
    this.sparksGraphics.clear();
    if (this.sparks.length > 0) {
      this.sparks = stepSparks(this.sparks, dtMs);

      for (let i = 0; i < this.sparks.length; i += 1) {
        const p = this.sparks[i];
        const shape = p.shape ?? "spark";
        const speed = Math.hypot(p.vx, p.vy);
        const angle = speed > 1 ? Math.atan2(p.vy, p.vx) : 0;

        this.sparksGraphics.fillStyle(p.color, p.alpha);
        if (shape === "square") {
          const half = p.radius;
          this.sparksGraphics.fillRect(p.x - half, p.y - half, half * 2, half * 2);
        } else {
          // Sharp geometric diamond/shard stretched along travel direction
          const len = shape === "shard" ? p.radius * 2.4 : p.radius * 2.0;
          const wid = shape === "shard" ? p.radius * 0.95 : p.radius * 0.75;
          const cos = Math.cos(angle);
          const sin = Math.sin(angle);
          const xFront = p.x + cos * len;
          const yFront = p.y + sin * len;
          const xBack = p.x - cos * len * 0.7;
          const yBack = p.y - sin * len * 0.7;
          const xLeft = p.x - sin * wid;
          const yLeft = p.y + cos * wid;
          const xRight = p.x + sin * wid;
          const yRight = p.y - cos * wid;

          this.sparksGraphics.fillTriangle(xFront, yFront, xLeft, yLeft, xBack, yBack);
          this.sparksGraphics.fillTriangle(xFront, yFront, xBack, yBack, xRight, yRight);
        }
      }
    }
  }

  public microShake(intensityPx: number, durationMs: number): void {
    if (this.isDestroyed) return;
    const clamped = clampMicroShakeIntensity(intensityPx, prefersReducedMotion());
    if (clamped <= 0 || durationMs <= 0) {
      return;
    }
    if (!this.shakeState || clamped >= this.shakeState.intensityPx * 0.75) {
      this.shakeState = {
        intensityPx: clamped,
        durationMs,
        elapsedMs: 0,
      };
    }
  }

  public spawnSparks(
    x: number,
    y: number,
    colorHex: number,
    count: number,
    options?: SparkBurstOptions,
  ): void {
    if (this.isDestroyed || count <= 0) return;

    const reduced = prefersReducedMotion();
    const effectiveCount = reduced ? Math.max(2, Math.ceil(count * 0.35)) : count;
    const minSpeed = options?.minSpeed ?? 75;
    const maxSpeed = options?.maxSpeed ?? 230;
    const minSize = options?.minSize ?? 2.2;
    const maxSize = options?.maxSize ?? 4.6;
    const lifeMs = options?.lifeMs ?? 280;
    const drag = options?.drag ?? 0.92;
    const gravityY = options?.gravityY ?? 0;
    const centerAngle = options?.angleRad ?? 0;
    const spread = options?.spreadRad ?? Math.PI * 2;
    const shape = options?.shape ?? "spark";

    const incoming: SparkParticle[] = [];
    for (let i = 0; i < effectiveCount; i += 1) {
      const angle =
        spread >= Math.PI * 2 - 0.01
          ? Math.random() * Math.PI * 2
          : centerAngle + (Math.random() - 0.5) * spread;
      const speed = minSpeed + Math.random() * Math.max(0, maxSpeed - minSpeed);
      const radius = minSize + Math.random() * Math.max(0, maxSize - minSize);

      incoming.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        radius,
        color: colorHex,
        alpha: 1,
        ageMs: 0,
        maxLifeMs: lifeMs * (0.75 + Math.random() * 0.45),
        drag,
        gravityY,
        shape,
      });
    }

    this.sparks = addSparksToPool(this.sparks, incoming, MAX_ACTIVE_SPARKS);
  }

  public updateTrail(
    id: string,
    x: number,
    y: number,
    colorHex: number,
    maxPoints = 10,
    baseRadius = 4.5,
    maxAgeMs = DEFAULT_TRAIL_MAX_AGE_MS,
  ): void {
    if (this.isDestroyed) return;
    const existing = this.trails.get(id);
    const nextPoints = pushTrailPoint(existing?.points ?? [], x, y, maxPoints);
    this.trails.set(id, {
      color: colorHex,
      baseRadius,
      maxPoints,
      maxAgeMs,
      points: nextPoints,
    });
  }

  public clearTrail(id?: string): void {
    if (id !== undefined) {
      this.trails.delete(id);
    } else {
      this.trails.clear();
      this.trailGraphics.clear();
    }
  }

  public spawnFloatingText(
    x: number,
    y: number,
    text: string,
    colorHex: number | string,
    options?: FloatingTextOptions,
  ): void {
    if (this.isDestroyed || !this.scene.add) return;

    const reduced = prefersReducedMotion();
    const cssColor =
      typeof colorHex === "number"
        ? `#${colorHex.toString(16).padStart(6, "0")}`
        : colorHex;

    const cam = this.scene.cameras?.main as
      | (Phaser.Cameras.Scene2D.Camera & {
          rotation?: number;
          _rotation?: number;
          matrix?: { rotation?: number };
        })
      | undefined;
    const camRot = cam?.rotation ?? cam?._rotation ?? cam?.matrix?.rotation ?? 0;
    const isFlippedCamera =
      (options?.uprightForFlippedCamera ?? true) && Math.abs(camRot - Math.PI) < 0.05;

    const label = this.scene.add
      .text(x, y, text, {
        fontFamily: "Inter, system-ui, sans-serif",
        fontSize: options?.fontSize ?? "13px",
        fontStyle: "bold",
        color: cssColor,
        stroke: "#0f172a",
        strokeThickness: 3,
      })
      .setOrigin(0.5)
      .setDepth(42)
      .setScale(reduced ? 1 : 0.85);

    if (isFlippedCamera) {
      label.setRotation(Math.PI);
    }

    this.activeFloatingTexts.add(label);

    const riseDelta = (options?.risePx ?? 24) * (isFlippedCamera ? 1 : -1);
    const duration = reduced ? 320 : options?.durationMs ?? 560;

    this.scene.tweens.add({
      targets: label,
      y: y + riseDelta,
      alpha: 0,
      scaleX: 1.05,
      scaleY: 1.05,
      duration,
      ease: "Cubic.easeOut",
      onComplete: () => {
        this.activeFloatingTexts.delete(label);
        if (label.scene) {
          label.destroy();
        }
      },
    });
  }

  public punchScale(
    target: ScaleableTarget | null | undefined,
    scaleX: number,
    scaleY: number,
    durationMs = 150,
  ): void {
    if (this.isDestroyed || !target || !target.scene || prefersReducedMotion()) {
      return;
    }

    if (target.__arcadeBaseScaleX === undefined) {
      target.__arcadeBaseScaleX = target.scaleX || 1;
    }
    if (target.__arcadeBaseScaleY === undefined) {
      target.__arcadeBaseScaleY = target.scaleY || 1;
    }

    const baseX = target.__arcadeBaseScaleX;
    const baseY = target.__arcadeBaseScaleY;

    this.scene.tweens.killTweensOf(target);
    target.setScale(baseX * scaleX, baseY * scaleY);

    this.scene.tweens.add({
      targets: target,
      scaleX: baseX,
      scaleY: baseY,
      duration: Math.max(60, durationMs),
      ease: "Back.easeOut",
    });
  }

  public reset(): void {
    this.trails.clear();
    this.sparks = [];
    this.shakeState = null;
    this.trailGraphics?.clear();
    this.sparksGraphics?.clear();
    this.scene.cameras?.main?.setScroll(this.baseScrollX, this.baseScrollY);
    for (const label of this.activeFloatingTexts) {
      this.scene.tweens?.killTweensOf(label);
      if (label.scene) label.destroy();
    }
    this.activeFloatingTexts.clear();
  }

  public destroy(): void {
    if (this.isDestroyed) return;
    this.reset();
    this.isDestroyed = true;
    this.trailGraphics?.destroy();
    this.sparksGraphics?.destroy();
  }
}
