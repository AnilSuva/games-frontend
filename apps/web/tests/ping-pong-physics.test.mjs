import { test } from "node:test";
import assert from "node:assert/strict";
import {
  BALL_RADIUS,
  NET_HEIGHT,
  NET_Y,
  PADDLE_FACE_RADIUS,
  BOTTOM_PADDLE_Y,
  TOP_PADDLE_Y,
} from "../src/games/arcade/ping-pong/config/constants.ts";
import {
  solveTableTennisShot,
  stepBallisticBall,
  sweptCircleSegmentHit,
  TABLE_LEFT,
  TABLE_RIGHT,
  TABLE_TOP,
  TABLE_BOTTOM,
} from "../src/games/arcade/ping-pong/logic/shotSolver.ts";
import { PingPongBotController } from "../src/games/arcade/ping-pong/game/botController.ts";

function simulateUntilFirstBounce(solved, x0, y0, z0 = 14) {
  const dt = 1 / 120;
  const maxSteps = 360;
  const state = {
    x: x0,
    y: y0,
    z: z0,
    vx: solved.vx,
    vy: solved.vy,
    vz: solved.vz,
    spinAccelX: solved.spinAccelX,
  };
  let crossedNet = false;
  let zAtNet = null;
  let bounced = false;
  let bounceX = null;
  let bounceY = null;
  let prevY = state.y;

  for (let i = 0; i < maxSteps; i++) {
    const result = stepBallisticBall(state, dt);

    if (!crossedNet && (prevY - NET_Y) * (state.y - NET_Y) <= 0) {
      crossedNet = true;
      zAtNet = state.z;
    }

    if (result.bounced && !bounced) {
      bounced = true;
      bounceX = result.bounceX;
      bounceY = result.bounceY;
      break;
    }

    prevY = state.y;
  }

  return { crossedNet, zAtNet, bounced, bounceX, bounceY };
}

test("solveTableTennisShot + stepBallisticBall: 60+ varied shots & serves clear net and bounce inside opponent table", () => {
  const CENTER_X = (TABLE_LEFT + TABLE_RIGHT) / 2;
  const sides = [
    { side: "orange", y0: BOTTOM_PADDLE_Y },
    { side: "blue", y0: TOP_PADDLE_Y },
  ];
  const vyProfiles = [
    { baseVy: 0 },
    { baseVy: 260 },
    { baseVy: 650 },
  ];
  const swipeVxValues = [-500, -300, 0, 300, 500];
  const paddleOffsets = [-1, -0.5, 0, 0.5, 1];
  const z0Values = [2, 6, 14];

  let total = 0;
  const failures = [];

  const checkShot = (label, side, y0, result) => {
    total++;
    if (!result.crossedNet) {
      failures.push(`${label}: did not cross net`);
      return;
    }
    if (result.zAtNet === null || result.zAtNet < NET_HEIGHT) {
      failures.push(`${label}: net clip zAtNet=${result.zAtNet}`);
    }
    if (!result.bounced) {
      failures.push(`${label}: did not bounce`);
      return;
    }
    if (result.bounceX < TABLE_LEFT || result.bounceX > TABLE_RIGHT) {
      failures.push(`${label}: bounce X out of bounds ${result.bounceX}`);
    }
    if (side === "orange") {
      if (!(result.bounceY < NET_Y && result.bounceY >= TABLE_TOP)) {
        failures.push(`${label}: orange bounce Y not in opponent half ${result.bounceY}`);
      }
    } else {
      if (!(result.bounceY > NET_Y && result.bounceY <= TABLE_BOTTOM)) {
        failures.push(`${label}: blue bounce Y not in opponent half ${result.bounceY}`);
      }
    }
  };

  for (const { side, y0 } of sides) {
    for (const { baseVy } of vyProfiles) {
      const swipeVy = side === "orange" ? -baseVy : baseVy;
      for (const swipeVx of swipeVxValues) {
        for (const paddleOffsetX of paddleOffsets) {
          for (const z0 of z0Values) {
            const solved = solveTableTennisShot({
              side,
              x0: CENTER_X,
              y0,
              swipeVx,
              swipeVy,
              paddleOffsetX,
              z0,
            });
            const result = simulateUntilFirstBounce(solved, CENTER_X, y0, z0);
            checkShot(`shot[${total}]`, side, y0, result);
          }
        }
      }
    }
  }

  for (const { side, y0 } of sides) {
    for (const swipeVx of [0, 300, -300]) {
      for (const paddleOffsetX of [-0.5, 0.5]) {
        const solved = solveTableTennisShot({
          side,
          x0: CENTER_X,
          y0,
          swipeVx,
          swipeVy: 0,
          paddleOffsetX,
          z0: 14,
          powerOverride: 0.42,
        });
        const result = simulateUntilFirstBounce(solved, CENTER_X, y0, 14);
        checkShot(`serve[${total}]`, side, y0, result);
      }
    }
  }

  assert.ok(total > 60, `expected more than 60 shots, got ${total}`);
  assert.strictEqual(failures.length, 0, `Physics assertion failures:\n${failures.join("\n")}`);
});

test("solveTableTennisShot: heavy spin curves laterally mid-flight while landing in-bounds", () => {
  const x0 = 180;
  const y0 = 505;
  const side = "orange";

  const rightSlice = solveTableTennisShot({
    side,
    x0,
    y0,
    swipeVx: 500,
    swipeVy: 260,
    paddleOffsetX: 0,
    z0: 14,
  });
  const leftSlice = solveTableTennisShot({
    side,
    x0,
    y0,
    swipeVx: -500,
    swipeVy: 260,
    paddleOffsetX: 0,
    z0: 14,
  });

  assert.ok(Math.abs(rightSlice.spinAccelX) > 100, "right slice spinAccelX magnitude > 100");
  assert.ok(Math.abs(leftSlice.spinAccelX) > 100, "left slice spinAccelX magnitude > 100");
  assert.ok(rightSlice.spinAccelX > 0, "right slice spinAccelX positive");
  assert.ok(leftSlice.spinAccelX < 0, "left slice spinAccelX negative");

  const dt = 1 / 120;
  const checkT = 0.2;
  const steps = Math.round(checkT / dt);
  const state = {
    x: x0,
    y: y0,
    z: 14,
    vx: rightSlice.vx,
    vy: rightSlice.vy,
    vz: rightSlice.vz,
    spinAccelX: rightSlice.spinAccelX,
  };

  for (let i = 0; i < steps; i++) {
    stepBallisticBall(state, dt);
  }

  const straightLineX = x0 + rightSlice.vx * checkT;
  const deviation = Math.abs(state.x - straightLineX);
  assert.ok(deviation > 1, `mid-flight x deviation too small: ${deviation}`);

  const result = simulateUntilFirstBounce(rightSlice, x0, y0, 14);
  assert.ok(result.bounced, "right slice must bounce");
  assert.ok(
    result.bounceX > TABLE_LEFT && result.bounceX < TABLE_RIGHT,
    `right slice bounce X strictly inside table: ${result.bounceX}`
  );
});

test("sweptCircleSegmentHit: swept hit catches fast swipes and misses distant paddles", () => {
  const sweptHit = sweptCircleSegmentHit(
    180,
    505,
    100,
    505,
    260,
    505,
    PADDLE_FACE_RADIUS + BALL_RADIUS
  );
  assert.equal(sweptHit.hit, true);

  const sweptMiss = sweptCircleSegmentHit(
    500,
    500,
    0,
    0,
    10,
    10,
    PADDLE_FACE_RADIUS + BALL_RADIUS
  );
  assert.equal(sweptMiss.hit, false);
});

test("PingPongBotController.chooseShot: shot bounces inside Orange's half for all difficulties", () => {
  for (const difficulty of ["easy", "medium", "hard"]) {
    const bot = new PingPongBotController({ difficulty });
    const choice = bot.chooseShot(180);
    const solved = solveTableTennisShot({
      side: "blue",
      x0: 180,
      y0: TOP_PADDLE_Y,
      z0: 14,
      swipeVx: 0,
      swipeVy: 0,
      targetXOverride: choice.targetX,
      powerOverride: choice.powerRatio,
    });
    const result = simulateUntilFirstBounce(solved, 180, TOP_PADDLE_Y, 14);
    assert.ok(result.bounced, `${difficulty}: must bounce`);
    assert.ok(
      result.bounceY > NET_Y && result.bounceY <= TABLE_BOTTOM,
      `${difficulty}: bounceY inside Orange's half`
    );
    assert.ok(
      result.bounceX >= TABLE_LEFT && result.bounceX <= TABLE_RIGHT,
      `${difficulty}: bounceX inside table`
    );
  }
});