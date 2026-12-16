import test from "node:test";
import assert from "node:assert/strict";
import { computeFittedStageSize } from "../src/components/game-host/stageSizing.ts";

test("computeFittedStageSize preserves exact target aspectRatio across mobile portrait, tablet, and desktop", () => {
  const miniGolfRatio = 380 / 600;
  const lightFingersRatio = 600 / 800;
  const squareRatio = 1;

  // Mobile portrait width-constrained (360 x 640 with 380/600)
  const m1 = computeFittedStageSize(360, 640, miniGolfRatio);
  assert.equal(m1.width, 360);
  assert.equal(m1.height, Math.floor(360 / miniGolfRatio));
  assert.ok(m1.width <= 360 && m1.height <= 640);
  assert.ok(Math.abs(m1.width / m1.height - miniGolfRatio) < 0.01);

  // Mobile portrait taller viewport (390 x 700 with 600/800)
  const m2 = computeFittedStageSize(390, 700, lightFingersRatio);
  assert.equal(m2.width, 390);
  assert.equal(m2.height, 520);
  assert.ok(m2.width <= 390 && m2.height <= 700);
  assert.equal(m2.width / m2.height, lightFingersRatio);

  // Tablet height-constrained (768 x 820 with 1:1 square)
  const tab = computeFittedStageSize(768, 820, squareRatio);
  assert.equal(tab.width, 768);
  assert.equal(tab.height, 768);
  assert.ok(tab.width <= 768 && tab.height <= 820);

  // Desktop height-constrained (1280 x 760 with 380/600)
  const desk = computeFittedStageSize(1280, 760, miniGolfRatio);
  assert.ok(desk.width <= 1280 && desk.height <= 760);
  assert.equal(desk.width, Math.floor(760 * miniGolfRatio));
  assert.equal(desk.height, Math.floor(desk.width / miniGolfRatio));
  assert.ok(Math.abs(desk.width / desk.height - miniGolfRatio) < 0.01);
});

test("computeFittedStageSize handles 0, negative, and non-finite inputs safely", () => {
  assert.deepEqual(computeFittedStageSize(0, 600, 1), { width: 0, height: 0 });
  assert.deepEqual(computeFittedStageSize(400, 0, 1), { width: 0, height: 0 });
  assert.deepEqual(computeFittedStageSize(-320, 500, 0.75), { width: 0, height: 0 });
  assert.deepEqual(computeFittedStageSize(320, -500, 0.75), { width: 0, height: 0 });
  assert.deepEqual(computeFittedStageSize(320, 500, 0), { width: 0, height: 0 });
  assert.deepEqual(computeFittedStageSize(Number.NaN, 500, 1), { width: 0, height: 0 });
});
