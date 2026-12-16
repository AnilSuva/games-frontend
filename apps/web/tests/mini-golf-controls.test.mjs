import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_POWER_RATIO,
  MAX_POWER_RATIO,
  MIN_POWER_RATIO,
  clampPowerRatio,
  computeAngleTowardPoint,
  computeDefaultHoleAngle,
  computePowerRatioFromTrack,
  computeStrokeVector,
  getPowerBandHex,
  getPowerThresholdIndex,
  normalizeAngleRad,
  nudgeAngle,
} from "../src/games/arcade/mini-golf-duel/logic/aimControls.ts";

test("computeAngleTowardPoint aims straight up, straight right, and diagonally even from bottom edge", () => {
  const bottomEdgeBallY = 590; // e.g., GAME_HEIGHT - 10 (y = height - 10)
  const straightUp = computeAngleTowardPoint(190, bottomEdgeBallY, 190, 200);
  assert.ok(Math.abs(straightUp - -Math.PI / 2) < 1e-12);

  const straightRight = computeAngleTowardPoint(190, bottomEdgeBallY, 340, bottomEdgeBallY);
  assert.equal(straightRight, 0);

  const diagUpRight = computeAngleTowardPoint(190, bottomEdgeBallY, 290, bottomEdgeBallY - 100);
  assert.ok(Math.abs(diagUpRight - -Math.PI / 4) < 1e-12);

  // Coincident tap falls back cleanly without producing NaN
  const coincident = computeAngleTowardPoint(190, bottomEdgeBallY, 190, bottomEdgeBallY, -Math.PI / 2);
  assert.ok(Math.abs(coincident - -Math.PI / 2) < 1e-12);
});

test("computeDefaultHoleAngle aims cleanly toward the cup on start of turn", () => {
  const angle = computeDefaultHoleAngle(150, 520, 190, 90);
  assert.ok(angle < 0, "Angle should point upward toward upper hole");
  assert.ok(Math.abs(angle - Math.atan2(90 - 520, 190 - 150)) < 1e-12);
});

test("nudgeAngle wraps cleanly across +-PI boundaries", () => {
  const nearPositivePi = (179 * Math.PI) / 180;
  const wrappedNeg = nudgeAngle(nearPositivePi, 2);
  assert.ok(wrappedNeg >= -Math.PI && wrappedNeg <= Math.PI);
  assert.ok(Math.abs(wrappedNeg - (-179 * Math.PI) / 180) < 1e-12);

  const nearNegativePi = (-179 * Math.PI) / 180;
  const wrappedPos = nudgeAngle(nearNegativePi, -2);
  assert.ok(wrappedPos >= -Math.PI && wrappedPos <= Math.PI);
  assert.ok(Math.abs(wrappedPos - (179 * Math.PI) / 180) < 1e-12);

  assert.equal(normalizeAngleRad(Math.PI * 2), 0);
});

test("clampPowerRatio and computePowerRatioFromTrack clamp cleanly and snap to exact 1.0 at right edge", () => {
  assert.equal(clampPowerRatio(-0.5), MIN_POWER_RATIO);
  assert.equal(clampPowerRatio(0), MIN_POWER_RATIO);
  assert.equal(clampPowerRatio(0.62), 0.62);
  assert.equal(clampPowerRatio(1.0), MAX_POWER_RATIO);
  assert.equal(clampPowerRatio(1.45), 1.0);
  assert.equal(clampPowerRatio(Number.NaN), MIN_POWER_RATIO);
  assert.equal(DEFAULT_POWER_RATIO, 0.55);

  // Dragging to right edge or past right edge of track yields exact 1.0
  assert.equal(computePowerRatioFromTrack(320, 100, 220), 1.0);
  assert.equal(computePowerRatioFromTrack(380, 100, 220), 1.0);
  // Slightly inside 98.5% snaps cleanly to 100%
  assert.equal(computePowerRatioFromTrack(318, 100, 220), 1.0);
  // Dragging past left edge clamps cleanly to MIN_POWER_RATIO
  assert.equal(computePowerRatioFromTrack(60, 100, 220), MIN_POWER_RATIO);
});

test("computeStrokeVector delivers exact 100% max speed upward regardless of ball position", () => {
  const straightUpAngle = computeAngleTowardPoint(190, 590, 190, 90);
  const stroke = computeStrokeVector(straightUpAngle, 1.2, 520);

  assert.equal(stroke.power, 1.0);
  assert.ok(Math.abs(stroke.vx) < 1e-10);
  assert.equal(stroke.vy, -520);
  assert.equal(stroke.speed, 520);
  assert.ok(Math.abs(stroke.aim.x) < 1e-10);
  assert.equal(stroke.aim.y, -1);

  const straightRight = computeStrokeVector(0, 0.5, 500);
  assert.equal(straightRight.power, 0.5);
  assert.equal(straightRight.vx, 250);
  assert.ok(Math.abs(straightRight.vy) < 1e-10);
});

test("power threshold ticks and color bands align with emerald, amber, and orange zones", () => {
  assert.equal(getPowerThresholdIndex(0.1), 0);
  assert.equal(getPowerThresholdIndex(0.25), 1);
  assert.equal(getPowerThresholdIndex(0.5), 2);
  assert.equal(getPowerThresholdIndex(0.75), 3);
  assert.equal(getPowerThresholdIndex(1.0), 4);

  assert.equal(getPowerBandHex(0.25), 0x22c55e);
  assert.equal(getPowerBandHex(0.55), 0xf59e0b);
  assert.equal(getPowerBandHex(0.9), 0xe0530a);
});
