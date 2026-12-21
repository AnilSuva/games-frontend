import type Phaser from "phaser";
import { BALL_RADIUS } from "../config/constants";
import { clamp } from "./physics";
import { haptics } from "@/platform/haptics/haptics";
import type { ArcadeJuiceController } from "@/games/arcade/common/arcadeJuice";
import type {
  CourseDef,
  MiniGolfCallbacks,
  MiniGolfPlayer,
  PhysicsEvent,
  SimulationResult,
  TrajectoryPoint,
} from "./types";

export interface ActiveShotPlayback {
  generation: number;
  player: MiniGolfPlayer;
  ballContainer: Phaser.GameObjects.Container;
  trailId: string;
  ballColor: number;
  sim: SimulationResult;
  trajectory: TrajectoryPoint[];
  events: PhysicsEvent[];
  nextEventIndex: number;
  sampleIndex: number;
  elapsedMs: number;
  totalDurationMs: number;
  lastSandSparkAtMs: number;
  sinkLabel: string;
  onComplete: () => void;
}

export interface ShotPlaybackHooks {
  scene: Phaser.Scene;
  course: CourseDef;
  juice: ArcadeJuiceController | null;
  callbacks: MiniGolfCallbacks;
  ballSinkTweens: Phaser.Tweens.Tween[];
  isGenerationValid: (generation: number) => boolean;
  onBumperHit: (bumperId: string | null, flashMs: number) => void;
}

export function createShotPlayback(params: {
  generation: number;
  player: MiniGolfPlayer;
  ballContainer: Phaser.GameObjects.Container;
  trailId: string;
  ballColor: number;
  sim: SimulationResult;
  sinkLabel: string;
  onComplete: () => void;
}): ActiveShotPlayback {
  const events = [...params.sim.events].sort((a, b) => a.step - b.step);
  const lastTraj =
    params.sim.trajectory[params.sim.trajectory.length - 1];
  const totalDurationMs = Math.max(
    params.sim.totalSteps * (1000 / 120),
    (lastTraj?.t ?? 0) * 1000
  );

  return {
    generation: params.generation,
    player: params.player,
    ballContainer: params.ballContainer,
    trailId: params.trailId,
    ballColor: params.ballColor,
    sim: params.sim,
    trajectory: params.sim.trajectory,
    events,
    nextEventIndex: 0,
    sampleIndex: 0,
    elapsedMs: 0,
    totalDurationMs,
    lastSandSparkAtMs: -100,
    sinkLabel: params.sinkLabel,
    onComplete: params.onComplete,
  };
}

export function interpolateTrajectoryPoint(
  trajectory: TrajectoryPoint[],
  elapsedSec: number,
  startIndex = 0
): { x: number; y: number; nextIndex: number } {
  let idx = Math.max(0, startIndex);
  while (
    idx + 1 < trajectory.length - 1 &&
    trajectory[idx + 1].t <= elapsedSec
  ) {
    idx += 1;
  }

  const p0 = trajectory[idx];
  const p1 = trajectory[idx + 1];

  if (p1 && p1.t > p0.t) {
    const frac = clamp((elapsedSec - p0.t) / (p1.t - p0.t), 0, 1);
    return {
      x: p0.x + (p1.x - p0.x) * frac,
      y: p0.y + (p1.y - p0.y) * frac,
      nextIndex: idx,
    };
  }

  return { x: p0.x, y: p0.y, nextIndex: idx };
}

export function stepShotPlayback(
  playback: ActiveShotPlayback,
  dtMs: number,
  hooks: ShotPlaybackHooks
): boolean {
  playback.elapsedMs += dtMs;

  const fireEvent = (ev: PhysicsEvent): void => {
    if (ev.type === "wall_bounce") {
      hooks.callbacks.onAudioPlay?.("bounce");
      hooks.juice?.spawnSparks(ev.x, ev.y, 0xfef3c7, 8, {
        minSpeed: 45,
        maxSpeed: 130,
        lifeMs: 240,
        shape: "spark",
      });
      hooks.juice?.microShake(2.0, 65);
      haptics.place();
    } else if (ev.type === "bumper_hit") {
      hooks.callbacks.onAudioPlay?.("bumper");
      const bumperId =
        ((ev.extra as Record<string, unknown> | undefined)?.bumperId as
          | string
          | undefined) ?? null;
      hooks.onBumperHit(bumperId, 160);
      hooks.juice?.spawnSparks(ev.x, ev.y, 0x38bdf8, 12, {
        minSpeed: 70,
        maxSpeed: 185,
        lifeMs: 280,
        shape: "shard",
      });
      hooks.juice?.microShake(3.0, 90);
      haptics.impact();
    }
  };

  const stepMs = 1000 / 120;
  while (
    playback.nextEventIndex < playback.events.length &&
    playback.events[playback.nextEventIndex].step * stepMs <=
      playback.elapsedMs
  ) {
    fireEvent(playback.events[playback.nextEventIndex]);
    playback.nextEventIndex += 1;
  }

  const pos = interpolateTrajectoryPoint(
    playback.trajectory,
    playback.elapsedMs / 1000,
    playback.sampleIndex
  );
  playback.sampleIndex = pos.nextIndex;
  const ball = playback.ballContainer;
  const travel = Math.hypot(pos.x - ball.x, pos.y - ball.y);
  const dimples = ball.getAt<Phaser.GameObjects.Graphics>(1);
  dimples.rotation += travel / BALL_RADIUS;
  ball.setPosition(pos.x, pos.y);
  hooks.juice?.updateTrail(
    playback.trailId,
    pos.x,
    pos.y,
    playback.ballColor,
    12,
    BALL_RADIUS * 0.85,
    280
  );

  if (
    playback.elapsedMs - playback.lastSandSparkAtMs >= 75 &&
    hooks.course.surfaces.some(
      (surface) =>
        surface.type === "sand" &&
        pos.x >= surface.x &&
        pos.x <= surface.x + surface.width &&
        pos.y >= surface.y &&
        pos.y <= surface.y + surface.height
    )
  ) {
    playback.lastSandSparkAtMs = playback.elapsedMs;
    hooks.juice?.spawnSparks(pos.x, pos.y, 0xfbbf24, 2, {
      minSpeed: 14,
      maxSpeed: 44,
      minSize: 1.5,
      maxSize: 3,
      lifeMs: 220,
      shape: "square",
    });
  }

  if (playback.elapsedMs >= playback.totalDurationMs) {
    while (playback.nextEventIndex < playback.events.length) {
      fireEvent(playback.events[playback.nextEventIndex]);
      playback.nextEventIndex += 1;
    }

    hooks.juice?.clearTrail(playback.trailId);

    if (playback.sim.waterHazard) {
      hooks.juice?.spawnSparks(
        pos.x, pos.y,
        0x38bdf8,
        12,
        {
          minSpeed: 55,
          maxSpeed: 165,
          lifeMs: 320,
          shape: "spark",
        }
      );
      hooks.juice?.spawnSparks(
        pos.x, pos.y,
        0xe0f2fe,
        6,
        {
          minSpeed: 45,
          maxSpeed: 120,
          lifeMs: 260,
          shape: "shard",
        }
      );
      hooks.juice?.microShake(3.0, 100);
      haptics.error();
      const splash = hooks.scene.tweens.add({
        targets: ball, scale: 0, alpha: 0, duration: 210, ease: "Sine.easeIn",
        onComplete: () => {
          if (!hooks.isGenerationValid(playback.generation)) return;
          ball.setPosition(playback.sim.finalPosition.x, playback.sim.finalPosition.y);
          ball.setScale(1).setAlpha(1);
          playback.onComplete();
        },
      });
      hooks.ballSinkTweens.push(splash);
    } else if (playback.sim.sunk) {
      const holeX = hooks.course.hole.x;
      const holeY = hooks.course.hole.y;
      hooks.juice?.spawnSparks(holeX, holeY, 0xfbbf24, 18, {
        minSpeed: 80,
        maxSpeed: 220,
        lifeMs: 420,
        shape: "shard",
      });
      hooks.juice?.spawnSparks(holeX, holeY, playback.ballColor, 10, {
        minSpeed: 60,
        maxSpeed: 165,
        lifeMs: 340,
        shape: "spark",
      });
      hooks.juice?.spawnFloatingText(
        holeX,
        holeY - 14,
        playback.sinkLabel,
        "#fbbf24",
        {
          fontSize: "14px",
          risePx: 32,
          durationMs: 900,
        }
      );
      hooks.juice?.microShake(3.2, 110);
      haptics.win();

      const sinkTween = hooks.scene.tweens.add({
        targets: playback.ballContainer,
        scale: 0.1,
        alpha: 0,
        duration: 350,
        ease: "Cubic.easeIn",
        onComplete: () => {
          if (hooks.isGenerationValid(playback.generation)) {
            playback.onComplete();
          }
        },
      });
      hooks.ballSinkTweens.push(sinkTween);
    } else {
      playback.ballContainer.setPosition(
        playback.sim.finalPosition.x,
        playback.sim.finalPosition.y
      );
      if (hooks.isGenerationValid(playback.generation)) {
        playback.onComplete();
      }
    }

    return false;
  }

  return true;
}
