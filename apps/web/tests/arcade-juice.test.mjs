import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_TRAIL_MAX_AGE_MS,
  MAX_ACTIVE_SPARKS,
  MAX_MICRO_SHAKE_PX,
  addSparksToPool,
  clampMicroShakeIntensity,
  computeMicroShakeOffset,
  computeTrailSamples,
  pruneTrailPoints,
  pushTrailPoint,
  stepSparks,
} from "../src/games/arcade/common/arcadeJuiceMath.ts";

test("pushTrailPoint enforces ring-buffer cap and skips micro-jitter duplicates", () => {
  let points = [];
  points = pushTrailPoint(points, 10, 10, 3, 2);
  // Within minDistPx=2 -> ignored
  points = pushTrailPoint(points, 10.5, 10.8, 3, 2);
  assert.equal(points.length, 1);

  points = pushTrailPoint(points, 20, 10, 3, 2);
  points = pushTrailPoint(points, 30, 10, 3, 2);
  points = pushTrailPoint(points, 40, 10, 3, 2);

  assert.equal(points.length, 3);
  assert.deepEqual(
    points.map((p) => p.x),
    [20, 30, 40],
  );
  assert.equal(points[2].ageMs, 0);

  assert.deepEqual(pushTrailPoint(points, 50, 10, 0), []);
});

test("pruneTrailPoints ages points and drops expired entries", () => {
  const initial = [
    { x: 0, y: 0, ageMs: 200 },
    { x: 10, y: 0, ageMs: 100 },
    { x: 20, y: 0, ageMs: 0 },
  ];

  const pruned = pruneTrailPoints(initial, 70, DEFAULT_TRAIL_MAX_AGE_MS);
  assert.equal(pruned.length, 2);
  assert.deepEqual(pruned, [
    { x: 10, y: 0, ageMs: 170 },
    { x: 20, y: 0, ageMs: 70 },
  ]);
});

test("computeTrailSamples returns tapered radius and alpha with reducedMotion toning", () => {
  const pts = [
    { x: 0, y: 0, ageMs: 130 },
    { x: 15, y: 0, ageMs: 65 },
    { x: 30, y: 0, ageMs: 0 },
  ];

  const normal = computeTrailSamples(pts, 6, 260, false);
  assert.equal(normal.length, 3);
  assert.ok(normal[0].radius < normal[1].radius && normal[1].radius < normal[2].radius);
  assert.ok(normal[0].alpha < normal[1].alpha && normal[1].alpha < normal[2].alpha);

  const reduced = computeTrailSamples(pts, 6, 260, true);
  assert.equal(reduced.length, 3);
  assert.ok(reduced[2].radius < normal[2].radius);
  assert.ok(reduced[2].alpha < normal[2].alpha);
});

test("addSparksToPool enforces strict max pool cap and keeps newest sparks", () => {
  const mkSpark = (x) => ({
    x,
    y: 0,
    vx: 10,
    vy: -10,
    radius: 3,
    color: 0xffffff,
    alpha: 1,
    ageMs: 0,
    maxLifeMs: 300,
    drag: 0.94,
    gravityY: 0,
    shape: "shard",
  });

  const batchA = Array.from({ length: 50 }, (_, i) => mkSpark(i));
  const batchB = Array.from({ length: 50 }, (_, i) => mkSpark(50 + i));

  const pooled = addSparksToPool(batchA, batchB);
  assert.equal(pooled.length, MAX_ACTIVE_SPARKS);
  assert.equal(pooled[0].x, 20);
  assert.equal(pooled[pooled.length - 1].x, 99);
});

test("stepSparks moves, damps velocity, decays alpha, and drops expired particles", () => {
  const pool = [
    {
      x: 100,
      y: 200,
      vx: 100,
      vy: 0,
      radius: 4,
      color: 0xfbbf24,
      alpha: 1,
      ageMs: 0,
      maxLifeMs: 200,
      drag: 0.9,
      gravityY: 120,
      shape: "spark",
    },
    {
      x: 50,
      y: 50,
      vx: 10,
      vy: 10,
      radius: 2,
      color: 0xffffff,
      alpha: 0.2,
      ageMs: 180,
      maxLifeMs: 200,
      drag: 0.94,
      gravityY: 0,
      shape: "square",
    },
  ];

  const stepped = stepSparks(pool, 25);
  assert.equal(stepped.length, 1);
  assert.equal(stepped[0].ageMs, 25);
  assert.ok(stepped[0].x > 100);
  assert.ok(stepped[0].vx < 100);
  assert.ok(stepped[0].vy > 0);
  assert.ok(stepped[0].alpha < 1 && stepped[0].alpha > 0);
});

test("micro-shake clamps intensity, decays over time, and zeros under reducedMotion", () => {
  assert.equal(clampMicroShakeIntensity(12, false), MAX_MICRO_SHAKE_PX);
  assert.equal(clampMicroShakeIntensity(4, true), 0);
  assert.equal(clampMicroShakeIntensity(-2, false), 0);

  const initial = { intensityPx: 10, durationMs: 100, elapsedMs: 0 };
  const reduced = computeMicroShakeOffset(initial, 16, true, 1, 0);
  assert.deepEqual(reduced, { offsetX: 0, offsetY: 0, nextState: null });

  const early = computeMicroShakeOffset(initial, 20, false, 1, 0);
  assert.ok(early.nextState !== null);
  assert.ok(early.offsetX > 0 && early.offsetX <= MAX_MICRO_SHAKE_PX);
  assert.ok(early.offsetY < 0 && early.offsetY >= -MAX_MICRO_SHAKE_PX);

  const late = computeMicroShakeOffset(early.nextState, 80, false, 1, 0);
  assert.deepEqual(late, { offsetX: 0, offsetY: 0, nextState: null });
});
