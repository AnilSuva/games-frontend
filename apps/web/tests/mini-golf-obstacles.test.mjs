import test from "node:test";
import assert from "node:assert/strict";
import { COURSES } from "../src/games/arcade/mini-golf-duel/game/courses.ts";
import {
  getMovingObstacleBoundsAtTime,
  simulateShot,
} from "../src/games/arcade/mini-golf-duel/game/physics.ts";
import { MiniGolfBotController } from "../src/games/arcade/mini-golf-duel/game/botController.ts";

test("getMovingObstacleBoundsAtTime: exact center, AABB bounds, periodicity, and purity across timestamps", () => {
  const obs = COURSES[2].movingObstacles[0];
  assert.equal(obs.id, "sweeper1");
  assert.equal(obs.type, "horizontal");
  assert.equal(obs.startX, 130);
  assert.equal(obs.endX, 250);
  assert.equal(obs.startY, 250);
  assert.equal(obs.endY, 250);
  assert.equal(obs.width, 36);
  assert.equal(obs.height, 14);
  assert.equal(obs.periodMs, 3200);

  const timestamps = [0, 500, 1250, 3000, 3200, -200];
  for (const t of timestamps) {
    const bounds = getMovingObstacleBoundsAtTime(obs, t);
    assert.equal(bounds.cx, (bounds.left + bounds.right) / 2);
    assert.equal(bounds.cy, (bounds.top + bounds.bottom) / 2);
    assert.ok(Math.abs((bounds.right - bounds.left) - obs.width) < 1e-12);
    assert.ok(Math.abs((bounds.bottom - bounds.top) - obs.height) < 1e-12);
  }

  const b0 = getMovingObstacleBoundsAtTime(obs, 0);
  assert.equal(b0.cx, 190);
  assert.equal(b0.cy, 250);

  const b800 = getMovingObstacleBoundsAtTime(obs, 800);
  assert.equal(b800.cx, 250);

  const b2400 = getMovingObstacleBoundsAtTime(obs, 2400);
  assert.equal(b2400.cx, 130);

  const bStart = getMovingObstacleBoundsAtTime(obs, 0);
  const bWrap = getMovingObstacleBoundsAtTime(obs, 3200);
  assert.equal(bWrap.cx, bStart.cx);
  assert.equal(bWrap.cy, bStart.cy);
  assert.equal(bWrap.left, bStart.left);
  assert.equal(bWrap.right, bStart.right);
  assert.equal(bWrap.top, bStart.top);
  assert.equal(bWrap.bottom, bStart.bottom);

  const bNeg = getMovingObstacleBoundsAtTime(obs, -200);
  assert.ok(Number.isFinite(bNeg.cx));
  assert.ok(Number.isFinite(bNeg.cy));

  const verticalObs = {
    id: "vertical-test",
    type: "vertical",
    startX: 100,
    startY: 100,
    endX: 100,
    endY: 300,
    width: 20,
    height: 10,
    speed: 1,
    periodMs: 2000,
  };
  const v0 = getMovingObstacleBoundsAtTime(verticalObs, 0);
  assert.equal(v0.cx, 100);
  assert.equal(v0.cy, 200);
  assert.equal(v0.left, 90);
  assert.equal(v0.right, 110);
  assert.equal(v0.top, 195);
  assert.equal(v0.bottom, 205);

  const vMid = getMovingObstacleBoundsAtTime(verticalObs, 500);
  assert.equal(vMid.cy, 300);

  const frozenObs = Object.freeze({ ...obs });
  const before = JSON.stringify(frozenObs);
  getMovingObstacleBoundsAtTime(frozenObs, 1234);
  getMovingObstacleBoundsAtTime(frozenObs, 0);
  const after = JSON.stringify(frozenObs);
  assert.equal(after, before);
  assert.ok(Object.isFrozen(frozenObs));
});

test("simulateShot: clears open center when brick is at far edge and collides when brick overlaps at holeElapsedMs", () => {
  const c2 = COURSES[2];
  const ballPos = { x: 190, y: 300 };
  const aim = { x: 0, y: -1 };
  const power = 0.5;

  const simClear = simulateShot(c2, ballPos, aim, power, 800);
  const clearObstacleEvent = simClear.events.some(
    (e) => e.type === "wall_bounce" && e.extra && e.extra.obstacleId === "sweeper1"
  );
  assert.equal(clearObstacleEvent, false, "No moving-obstacle collision when brick is at far edge");
  assert.ok(simClear.finalPosition.y < 230, "Ball passes cleanly past y = 250");

  const simHit = simulateShot(c2, ballPos, aim, power, 1400);
  const hitObstacleEvent = simHit.events.some(
    (e) => e.type === "wall_bounce" && e.extra && e.extra.obstacleId === "sweeper1"
  );
  assert.equal(hitObstacleEvent, true, "Moving-obstacle collision occurs when brick overlaps");
  assert.ok(simHit.finalPosition.y > 250, "Ball rebounds downward after hitting brick");

  assert.equal(COURSES[0].movingObstacles.length, 0);
  assert.equal(COURSES[1].movingObstacles.length, 0);

  const sim0 = simulateShot(COURSES[0], { x: 190, y: 500 }, { x: 0, y: -1 }, 0.4);
  const sim1 = simulateShot(COURSES[1], { x: 190, y: 500 }, { x: 0, y: -1 }, 0.4);
  assert.equal(
    sim0.events.filter((e) => e.type === "wall_bounce" && e.extra && e.extra.obstacleId).length,
    0,
    "Course 0 must produce no moving-obstacle events"
  );
  assert.equal(
    sim1.events.filter((e) => e.type === "wall_bounce" && e.extra && e.extra.obstacleId).length,
    0,
    "Course 1 must produce no moving-obstacle events"
  );
});

test("MiniGolfBotController.calculateShot: uses passed holeElapsedMs and never mutates live course or obstacles", () => {
  function deepFreeze(obj) {
    if (obj === null || obj === undefined || typeof obj !== "object") return obj;
    if (Object.isFrozen(obj)) return obj;
    Object.freeze(obj);
    for (const key of Object.keys(obj)) {
      deepFreeze(obj[key]);
    }
    return obj;
  }

  const frozenCourse = deepFreeze(JSON.parse(JSON.stringify(COURSES[2])));
  const snapshotBefore = JSON.stringify(frozenCourse);

  const decision800 = MiniGolfBotController.calculateShot(frozenCourse, { x: 190, y: 340 }, "hard", 800);
  const decision1400 = MiniGolfBotController.calculateShot(frozenCourse, { x: 190, y: 340 }, "hard", 1400);

  for (const decision of [decision800, decision1400]) {
    const len = Math.hypot(decision.aim.x, decision.aim.y);
    assert.ok(Math.abs(len - 1.0) < 1e-5, "Aim vector must be normalized");
    assert.ok(decision.power >= 0.1 && decision.power <= 1.0, "Power must be in [0.1, 1.0]");
  }

  const snapshotAfter = JSON.stringify(frozenCourse);
  assert.equal(snapshotAfter, snapshotBefore, "Course must not be mutated by bot controller");

  const sim800 = simulateShot(frozenCourse, { x: 190, y: 340 }, decision800.aim, decision800.power, 800);
  assert.equal(sim800.waterHazard, false, "Hard bot at 800ms must avoid water hazard");
  assert.ok(sim800.settled, "Shot should settle");
});