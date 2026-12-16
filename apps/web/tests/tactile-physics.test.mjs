import test from "node:test";
import assert from "node:assert/strict";
import {
  combineNeighborRecoils,
  getImpactedBoardWalls,
  getNeighborRecoil,
} from "../src/components/game-ui/tactile/boardPhysics.ts";
import { haptics } from "../src/platform/haptics/haptics.ts";
import { soundManager } from "../src/platform/audio/soundManager.ts";

function installMockNavigator(vibrateImpl) {
  const prevDesc = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  Object.defineProperty(globalThis, "navigator", {
    value: vibrateImpl ? { vibrate: vibrateImpl } : {},
    configurable: true,
    writable: true,
  });

  return () => {
    if (prevDesc) {
      Object.defineProperty(globalThis, "navigator", prevDesc);
    } else {
      delete globalThis.navigator;
    }
  };
}

test("getNeighborRecoil: origin cell has zero recoil, neutral scale, and zero delay", () => {
  const center = getNeighborRecoil(1, 1, 1, 1, 3, 3);
  assert.deepEqual(center, { dx: 0, dy: 0, scale: 1, delayMs: 0, distance: 0 });

  const corner = getNeighborRecoil(0, 0, 0, 0, 3, 3);
  assert.deepEqual(corner, { dx: 0, dy: 0, scale: 1, delayMs: 0, distance: 0 });

  const outOfBounds = getNeighborRecoil(-1, 0, 1, 1, 3, 3);
  assert.deepEqual(outOfBounds, { dx: 0, dy: 0, scale: 1, delayMs: 0, distance: 0 });
});

test("getNeighborRecoil: pushes neighbors outward from center placement with staggered timing & dip scale", () => {
  // Center (1,1)
  const up = getNeighborRecoil(1, 1, 0, 1, 3, 3);
  const down = getNeighborRecoil(1, 1, 2, 1, 3, 3);
  const left = getNeighborRecoil(1, 1, 1, 0, 3, 3);
  const right = getNeighborRecoil(1, 1, 1, 2, 3, 3);
  const topLeft = getNeighborRecoil(1, 1, 0, 0, 3, 3);
  const bottomRight = getNeighborRecoil(1, 1, 2, 2, 3, 3);

  assert.equal(up.dx, 0);
  assert.equal(up.dy, -4.5);
  assert.equal(up.scale, 0.965);
  assert.equal(down.dx, 0);
  assert.equal(down.dy, 4.5);
  assert.equal(left.dy, 0);
  assert.equal(left.dx, -4.5);
  assert.equal(right.dy, 0);
  assert.equal(right.dx, 4.5);

  assert.equal(topLeft.dx, -3);
  assert.equal(topLeft.dy, -3);
  assert.equal(topLeft.scale, 0.975);
  assert.equal(bottomRight.dx, 3);
  assert.equal(bottomRight.dy, 3);

  assert.ok(topLeft.delayMs > up.delayMs, "Diagonal wave arrives after immediate orthogonal ring");
});

test("getNeighborRecoil: distance-2 echo & corner waves decay smoothly with increasing distance", () => {
  // Corner (0,0) -> (0,1), (0,2), (2,2)
  const step1 = getNeighborRecoil(0, 0, 0, 1, 3, 3);
  const step2 = getNeighborRecoil(0, 0, 0, 2, 3, 3);
  const step4 = getNeighborRecoil(0, 0, 2, 2, 3, 3);

  assert.ok(step1.dx > 0 && step1.dy === 0);
  assert.ok(step2.dx > 0 && step2.dy === 0);
  assert.ok(step2.dx >= 1 && step2.dx <= 2.2, "Distance-2 echo yields faint ~1.5px nudge");
  assert.ok(step2.scale < 1 && step2.scale > step1.scale);
  assert.ok(step4.dx > 0 && step4.dy > 0);

  const mag1 = Math.hypot(step1.dx, step1.dy);
  const mag2 = Math.hypot(step2.dx, step2.dy);
  const mag4 = Math.hypot(step4.dx, step4.dy);

  assert.ok(mag1 > mag2 && mag2 > mag4, "Recoil amplitude strictly decays with distance");
  assert.ok(step1.delayMs < step2.delayMs && step2.delayMs < step4.delayMs, "Wave delay increases by distance");

  // Top edge (0,1) -> pushes left/right horizontally and down vertically
  const edgeToLeft = getNeighborRecoil(0, 1, 0, 0, 3, 3);
  const edgeToRight = getNeighborRecoil(0, 1, 0, 2, 3, 3);
  const edgeToCenter = getNeighborRecoil(0, 1, 1, 1, 3, 3);

  assert.ok(edgeToLeft.dx < 0 && edgeToLeft.dy === 0);
  assert.ok(edgeToRight.dx > 0 && edgeToRight.dy === 0);
  assert.ok(edgeToCenter.dx === 0 && edgeToCenter.dy > 0);
});

test("combineNeighborRecoils: aggregates multi-origin waves cleanly and returns zero for origins", () => {
  const origins = [
    { row: 2, col: 2 },
    { row: 2, col: 4 },
  ];

  // Cell on an origin returns zero recoil
  assert.deepEqual(combineNeighborRecoils(origins, 2, 2, 6, 8), {
    dx: 0,
    dy: 0,
    scale: 1,
    delayMs: 0,
    distance: 0,
  });

  // Cell at (2, 3) between both origins gets symmetrical horizontal cancellation, minimal delay
  const middle = combineNeighborRecoils(origins, 2, 3, 6, 8);
  assert.equal(middle.dx, 0);
  assert.equal(middle.dy, 0);
  assert.equal(middle.distance, 1);
  assert.equal(middle.delayMs, 45);

  // Cell below both origins (3, 3) receives combined downward diagonal push
  const below = combineNeighborRecoils(origins, 3, 3, 6, 8);
  assert.equal(below.dx, 0);
  assert.equal(below.dy, 6);
  assert.ok(below.scale < 1);
  assert.equal(below.distance, 2);
});

test("getImpactedBoardWalls: detects 0 walls for center, 1 wall for edges, and 2 walls for corners with 0..1 offsets", () => {
  // Center cell on 3x3
  assert.deepEqual(getImpactedBoardWalls(1, 1, 3, 3), []);

  // Top edge middle (0, 1)
  const topEdge = getImpactedBoardWalls(0, 1, 3, 3);
  assert.equal(topEdge.length, 1);
  assert.equal(topEdge[0].edge, "top");
  assert.equal(topEdge[0].offset, 0.5);
  assert.ok(topEdge[0].kickY < 0);

  // Right edge middle (1, 2)
  const rightEdge = getImpactedBoardWalls(1, 2, 3, 3);
  assert.equal(rightEdge.length, 1);
  assert.equal(rightEdge[0].edge, "right");
  assert.equal(rightEdge[0].offset, 0.5);
  assert.ok(rightEdge[0].kickX > 0);

  // Top-left corner (0, 0) -> top + left
  const topLeft = getImpactedBoardWalls(0, 0, 3, 3);
  assert.equal(topLeft.length, 2);
  assert.deepEqual(
    topLeft.map((w) => w.edge),
    ["top", "left"],
  );
  assert.ok(topLeft[0].offset > 0 && topLeft[0].offset < 0.25);
  assert.ok(topLeft[1].offset > 0 && topLeft[1].offset < 0.25);

  // Bottom-right corner (2, 2) -> bottom + right
  const bottomRight = getImpactedBoardWalls(2, 2, 3, 3);
  assert.equal(bottomRight.length, 2);
  assert.deepEqual(
    bottomRight.map((w) => w.edge),
    ["bottom", "right"],
  );
  assert.ok(bottomRight[0].offset > 0.75 && bottomRight[0].offset < 1);
  assert.ok(bottomRight[1].offset > 0.75 && bottomRight[1].offset < 1);

  // Non-square grid check (e.g. Connect Four 6x7 edge offset)
  const bottomCol3 = getImpactedBoardWalls(5, 3, 6, 7);
  assert.equal(bottomCol3.length, 1);
  assert.equal(bottomCol3[0].edge, "bottom");
  assert.equal(bottomCol3[0].offset, 0.5);
});

test("haptics: safely no-ops without navigator.vibrate and triggers patterns when supported", (t) => {
  // Without vibrate support (e.g. SSR / iOS Safari)
  const restoreUnsupported = installMockNavigator(undefined);
  t.after(() => {
    restoreUnsupported();
    haptics.setEnabled(true);
  });

  haptics.setEnabled(true);
  assert.equal(haptics.isSupported(), false);
  assert.equal(haptics.tap(), false);
  assert.equal(haptics.place(), false);
  assert.equal(haptics.impact(), false);
  assert.equal(haptics.win(), false);
  assert.equal(haptics.error(), false);
  restoreUnsupported();

  // With vibrate support
  const recorded = [];
  const restoreSupported = installMockNavigator((pattern) => {
    recorded.push(pattern);
    return true;
  });
  t.after(restoreSupported);

  assert.equal(haptics.isSupported(), true);
  assert.equal(haptics.tap(), true);
  assert.equal(haptics.place(), true);
  assert.equal(haptics.impact(), true);
  assert.equal(haptics.win(), true);
  assert.equal(haptics.error(), true);

  assert.deepEqual(recorded, [
    [8],
    [14],
    [18, 25, 10],
    [20, 40, 20, 40, 45],
    [35, 30, 35],
  ]);

  // Disabled override suppresses calls
  haptics.setEnabled(false);
  assert.equal(haptics.tap(), false);
  assert.equal(recorded.length, 5);
});

test("soundManager & haptics: persist preferences safely to localStorage and notify subscribers", (t) => {
  const store = new Map();
  const prevWindowDesc = Object.getOwnPropertyDescriptor(globalThis, "window");

  Object.defineProperty(globalThis, "window", {
    value: {
      localStorage: {
        getItem: (key) => (store.has(key) ? store.get(key) : null),
        setItem: (key, val) => store.set(key, String(val)),
      },
    },
    configurable: true,
    writable: true,
  });

  t.after(() => {
    soundManager.setMuted(false);
    haptics.setEnabled(true);
    if (prevWindowDesc) {
      Object.defineProperty(globalThis, "window", prevWindowDesc);
    } else {
      delete globalThis.window;
    }
  });

  let soundEvents = 0;
  let hapticEvents = 0;
  const unsubSound = soundManager.subscribe(() => {
    soundEvents += 1;
  });
  const unsubHaptics = haptics.subscribe(() => {
    hapticEvents += 1;
  });
  t.after(() => {
    unsubSound();
    unsubHaptics();
  });

  soundManager.setMuted(false);
  assert.equal(soundManager.isMuted(), false);
  assert.equal(store.get("omniplay_sound_enabled"), "true");

  assert.equal(soundManager.toggleMute(), true);
  assert.equal(soundManager.isMuted(), true);
  assert.equal(store.get("omniplay_sound_enabled"), "false");
  assert.equal(soundEvents, 2);

  haptics.setEnabled(false);
  assert.equal(haptics.isEnabled(), false);
  assert.equal(store.get("omniplay_haptics_enabled"), "false");
  assert.equal(haptics.toggle(), true);
  assert.equal(haptics.isEnabled(), true);
  assert.equal(store.get("omniplay_haptics_enabled"), "true");
  assert.equal(hapticEvents, 2);

  // Private-browsing localStorage throwing errors must not throw on mute/toggle
  Object.defineProperty(globalThis, "window", {
    value: {
      localStorage: {
        getItem() {
          throw new Error("QuotaExceededError");
        },
        setItem() {
          throw new Error("QuotaExceededError");
        },
      },
    },
    configurable: true,
    writable: true,
  });

  assert.doesNotThrow(() => soundManager.setMuted(true));
  assert.doesNotThrow(() => haptics.setEnabled(false));
});
