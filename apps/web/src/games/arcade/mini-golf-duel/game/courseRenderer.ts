import Phaser from "phaser";
import {
  BALL_RADIUS,
  COLOR_AIM_DOT,
  COLOR_AIM_LINE,
  COLOR_AIM_PREVIEW_REBOUND,
  COLOR_BLUE_BALL,
  COLOR_BUMPER_AMBER,
  COLOR_BUMPER_CHROME,
  COLOR_BUMPER_CYAN,
  COLOR_BUMPER_GLOW,
  COLOR_BUMPER_ORANGE,
  COLOR_CUP_BOTTOM,
  COLOR_CUP_RIM,
  COLOR_CUP_SHADOW,
  COLOR_FAIRWAY_A,
  COLOR_FAIRWAY_B,
  COLOR_FLAG_POLE,
  COLOR_FLAG_POLE_SHADOW,
  COLOR_FLAG_RED,
  COLOR_GREEN_PUTTING,
  COLOR_ORANGE_BALL,
  COLOR_ROUGH_DARK,
  COLOR_ROUGH_LIGHT,
  COLOR_SAND_DEEP,
  COLOR_SAND_GRAIN,
  COLOR_SAND_LIGHT,
  COLOR_SAND_LIP,
  COLOR_WALL_METAL_CORNER,
  COLOR_WALL_SHADOW,
  COLOR_WALL_WOOD_BASE,
  COLOR_WALL_WOOD_RAIL,
  COLOR_WALL_WOOD_TOP,
  COLOR_WATER_DEEP,
  COLOR_WATER_FOAM,
  COLOR_WATER_MID,
  COLOR_WATER_SHORE,
  COLOR_WATER_SURFACE,
  GAME_HEIGHT,
  GAME_WIDTH,
} from "../config/constants";
import { getMovingObstacleBoundsAtTime, simulateShot, vecNormalize } from "./physics";
import { getPowerBandHex } from "../logic/aimControls";
import type { CourseDef, Vector2 } from "./types";

export function cloneCourseDef(course: CourseDef): CourseDef {
  return {
    id: course.id,
    name: course.name,
    par: course.par,
    width: course.width,
    height: course.height,
    startPositions: {
      orange: { x: course.startPositions.orange.x, y: course.startPositions.orange.y },
      blue: { x: course.startPositions.blue.x, y: course.startPositions.blue.y },
    },
    hole: { ...course.hole },
    walls: course.walls.map((wall) => ({
      p1: { x: wall.p1.x, y: wall.p1.y },
      p2: { x: wall.p2.x, y: wall.p2.y },
      restitution: wall.restitution,
      friction: wall.friction,
    })),
    bumpers: course.bumpers.map((bumper) => ({ ...bumper })),
    surfaces: course.surfaces.map((surface) => ({ ...surface })),
    movingObstacles: course.movingObstacles.map((obstacle) => ({ ...obstacle })),
  };
}

export function renderCourseStaticGraphics(
  courseGraphics: Phaser.GameObjects.Graphics,
  course: CourseDef,
  holeIndex: number
): void {
  const hole = course.hole;

  // 1. Surrounding Deep Rough Grass Background
  courseGraphics.fillStyle(COLOR_ROUGH_DARK, 1);
  courseGraphics.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);

  // Subtle natural lawn thatch specks in rough
  courseGraphics.fillStyle(COLOR_ROUGH_LIGHT, 0.4);
  for (let i = 0; i < 40; i++) {
    const rx = 10 + ((i * 37) % (GAME_WIDTH - 20));
    const ry = 10 + ((i * 59) % (GAME_HEIGHT - 20));
    courseGraphics.fillRect(rx, ry, 3, 2);
  }

  // 2. Fairway Base with Elegant Rounded Border
  courseGraphics.fillStyle(COLOR_FAIRWAY_A, 1);
  courseGraphics.fillRoundedRect(22, 22, GAME_WIDTH - 44, GAME_HEIGHT - 44, 18);

  // Alternating Two-Tone Fairway Mowing Stripes
  courseGraphics.fillStyle(COLOR_FAIRWAY_B, 0.4);
  for (let y = 26; y < GAME_HEIGHT - 30; y += 32) {
    courseGraphics.fillRect(24, y, GAME_WIDTH - 48, 16);
  }

  // Putting Green Halo around the Cup
  courseGraphics.fillStyle(COLOR_GREEN_PUTTING, 0.6);
  courseGraphics.fillCircle(hole.x, hole.y, 48);
  courseGraphics.fillStyle(COLOR_GREEN_PUTTING, 0.3);
  courseGraphics.fillCircle(hole.x, hole.y, 65);

  // Tee-off pads for Orange and Blue
  const spO = course.startPositions.orange;
  const spB = course.startPositions.blue;
  courseGraphics.fillStyle(0x000000, 0.2);
  courseGraphics.fillCircle(spO.x, spO.y + 1, 12);
  courseGraphics.fillCircle(spB.x, spB.y + 1, 12);
  courseGraphics.fillStyle(0x27272a, 0.85);
  courseGraphics.fillCircle(spO.x, spO.y, 11);
  courseGraphics.fillCircle(spB.x, spB.y, 11);
  courseGraphics.lineStyle(1.5, COLOR_ORANGE_BALL, 0.8);
  courseGraphics.strokeCircle(spO.x, spO.y, 11);
  courseGraphics.lineStyle(1.5, COLOR_BLUE_BALL, 0.8);
  courseGraphics.strokeCircle(spB.x, spB.y, 11);

  // 3. Sand Bunkers with Natural Lip & Grain Texture
  for (const surface of course.surfaces) {
    if (surface.type === "sand") {
      // Deep shadow under bunker lip
      courseGraphics.fillStyle(COLOR_SAND_LIP, 0.9);
      courseGraphics.fillRoundedRect(
        surface.x - 2,
        surface.y - 2,
        surface.width + 4,
        surface.height + 4,
        14
      );

      // Golden soft bunker sand
      courseGraphics.fillStyle(COLOR_SAND_LIGHT, 1);
      courseGraphics.fillRoundedRect(
        surface.x,
        surface.y,
        surface.width,
        surface.height,
        12
      );

      // Shaded sand inner basin
      courseGraphics.fillStyle(COLOR_SAND_DEEP, 0.45);
      courseGraphics.fillRoundedRect(
        surface.x + 4,
        surface.y + 4,
        surface.width - 8,
        surface.height - 8,
        8
      );

      // Raked Sand Ripple Lines
      courseGraphics.lineStyle(1, COLOR_SAND_GRAIN, 0.35);
      for (let sy = surface.y + 12; sy < surface.y + surface.height - 8; sy += 12) {
        courseGraphics.beginPath();
        courseGraphics.moveTo(surface.x + 8, sy);
        courseGraphics.lineTo(surface.x + surface.width - 8, sy);
        courseGraphics.strokePath();
      }
    } else if (surface.type === "water") {
      // Water shore embankment
      courseGraphics.fillStyle(COLOR_WATER_SHORE, 1);
      courseGraphics.fillRoundedRect(
        surface.x - 3,
        surface.y - 3,
        surface.width + 6,
        surface.height + 6,
        12
      );

      // Deep blue lake water
      courseGraphics.fillStyle(COLOR_WATER_DEEP, 1);
      courseGraphics.fillRoundedRect(
        surface.x,
        surface.y,
        surface.width,
        surface.height,
        10
      );

      // Aqua mid-depth surface
      courseGraphics.fillStyle(COLOR_WATER_MID, 0.85);
      courseGraphics.fillRoundedRect(
        surface.x + 3,
        surface.y + 3,
        surface.width - 6,
        surface.height - 6,
        8
      );

      // Foam edge rim
      courseGraphics.lineStyle(1.5, COLOR_WATER_FOAM, 0.4);
      courseGraphics.strokeRoundedRect(
        surface.x + 1,
        surface.y + 1,
        surface.width - 2,
        surface.height - 2,
        9
      );
    }
  }

  // Course 3 Special: Fairway Bridge Planks across the water
  if (holeIndex === 2) {
    const bridgeX = 140;
    const bridgeY = 270;
    const bridgeW = 100;
    const bridgeH = 110;

    // Bridge timber floor
    courseGraphics.fillStyle(0x78350f, 1);
    courseGraphics.fillRect(bridgeX, bridgeY, bridgeW, bridgeH);

    // Wood planks
    courseGraphics.lineStyle(1.5, 0x451a03, 0.8);
    for (let py = bridgeY + 10; py < bridgeY + bridgeH; py += 14) {
      courseGraphics.beginPath();
      courseGraphics.moveTo(bridgeX, py);
      courseGraphics.lineTo(bridgeX + bridgeW, py);
      courseGraphics.strokePath();
    }

    // Bridge side railings
    courseGraphics.fillStyle(0x92400e, 1);
    courseGraphics.fillRect(bridgeX - 4, bridgeY, 6, bridgeH);
    courseGraphics.fillRect(bridgeX + bridgeW - 2, bridgeY, 6, bridgeH);
    courseGraphics.lineStyle(1, 0xfde68a, 0.4);
    courseGraphics.strokeRect(bridgeX - 4, bridgeY, 6, bridgeH);
    courseGraphics.strokeRect(bridgeX + bridgeW - 2, bridgeY, 6, bridgeH);
  }

  // 4. Boundary Walls with 3D Timber Depth & Fasteners
  // Wall drop shadow
  courseGraphics.lineStyle(9, COLOR_WALL_SHADOW, 0.35);
  for (const wall of course.walls) {
    courseGraphics.beginPath();
    courseGraphics.moveTo(wall.p1.x + 2, wall.p1.y + 3);
    courseGraphics.lineTo(wall.p2.x + 2, wall.p2.y + 3);
    courseGraphics.strokePath();
  }

  // Deep timber base
  courseGraphics.lineStyle(7.5, COLOR_WALL_WOOD_BASE, 1);
  for (const wall of course.walls) {
    courseGraphics.beginPath();
    courseGraphics.moveTo(wall.p1.x, wall.p1.y);
    courseGraphics.lineTo(wall.p2.x, wall.p2.y);
    courseGraphics.strokePath();
  }

  // Polished wood top rail
  courseGraphics.lineStyle(4, COLOR_WALL_WOOD_TOP, 1);
  for (const wall of course.walls) {
    courseGraphics.beginPath();
    courseGraphics.moveTo(wall.p1.x, wall.p1.y);
    courseGraphics.lineTo(wall.p2.x, wall.p2.y);
    courseGraphics.strokePath();
  }

  // Subtle edge highlight
  courseGraphics.lineStyle(1.2, COLOR_WALL_WOOD_RAIL, 0.85);
  for (const wall of course.walls) {
    courseGraphics.beginPath();
    courseGraphics.moveTo(wall.p1.x, wall.p1.y);
    courseGraphics.lineTo(wall.p2.x, wall.p2.y);
    courseGraphics.strokePath();
  }

  // Metal bracket corner fasteners
  for (const wall of course.walls) {
    courseGraphics.fillStyle(COLOR_WALL_METAL_CORNER, 0.9);
    courseGraphics.fillCircle(wall.p1.x, wall.p1.y, 2.5);
    courseGraphics.fillCircle(wall.p2.x, wall.p2.y, 2.5);
  }

  // 5. Arcade Bumpers with Metallic Chrome Rims & Pulsing Rings
  for (const b of course.bumpers) {
    const isAmber = b.id === "b2";
    const mainColor = isAmber ? COLOR_BUMPER_AMBER : COLOR_BUMPER_ORANGE;
    const ringColor = isAmber ? COLOR_BUMPER_CYAN : COLOR_BUMPER_GLOW;

    // Outer glow aura
    courseGraphics.fillStyle(ringColor, 0.3);
    courseGraphics.fillCircle(b.x, b.y, b.radius + 5);

    // Chrome rim
    courseGraphics.fillStyle(COLOR_BUMPER_CHROME, 1);
    courseGraphics.fillCircle(b.x, b.y, b.radius + 1.5);

    // Core bumper surface
    courseGraphics.fillStyle(mainColor, 1);
    courseGraphics.fillCircle(b.x, b.y, b.radius);

    // Inner neon ring
    courseGraphics.lineStyle(2, 0xffffff, 0.85);
    courseGraphics.strokeCircle(b.x, b.y, b.radius * 0.65);

    // Center chrome jewel
    courseGraphics.fillStyle(0xffffff, 0.95);
    courseGraphics.fillCircle(
      b.x - b.radius * 0.25,
      b.y - b.radius * 0.25,
      b.radius * 0.28
    );
  }

  // 6. Realistic 3D Golf Cup & Flagstick
  // Ground cup shadow
  courseGraphics.fillStyle(COLOR_CUP_SHADOW, 0.5);
  courseGraphics.fillCircle(hole.x, hole.y + 1.5, hole.radius + 1);

  // Deep black cylinder interior
  courseGraphics.fillStyle(COLOR_CUP_BOTTOM, 1);
  courseGraphics.fillCircle(hole.x, hole.y, hole.radius);

  // White metal cup rim
  courseGraphics.lineStyle(1.8, COLOR_CUP_RIM, 0.95);
  courseGraphics.strokeCircle(hole.x, hole.y, hole.radius);

  // Inner pin socket
  courseGraphics.fillStyle(0x000000, 1);
  courseGraphics.fillCircle(hole.x, hole.y, 3.5);
}

export function renderDynamicCourseGraphics(
  dynamicGraphics: Phaser.GameObjects.Graphics,
  movingObstacleGraphics: Phaser.GameObjects.Graphics,
  course: CourseDef,
  holeElapsedMs: number,
  hitBumperId: string | null,
  bumperFlashTimerMs: number
): void {
  dynamicGraphics.clear();
  movingObstacleGraphics.clear();

  const animSec = holeElapsedMs * 0.001;
  const hole = course.hole;

  // 1. Animated Multilayer Water Undulations
  for (const surface of course.surfaces) {
    if (surface.type === "water") {
      const cx = surface.x + surface.width / 2;
      const cy = surface.y + surface.height / 2;
      const r1 = 14 + Math.sin(animSec * 2.5) * 5;
      const r2 = 30 + Math.cos(animSec * 2.0) * 7;

      dynamicGraphics.lineStyle(1.5, COLOR_WATER_SURFACE, 0.4);
      dynamicGraphics.strokeCircle(cx - 15, cy, r1);
      dynamicGraphics.lineStyle(1.2, COLOR_WATER_SURFACE, 0.25);
      dynamicGraphics.strokeCircle(cx + 15, cy, r2);
    }
  }

  // 2. Animated Flagstick & Fluttering Pennant
  const poleHeight = 26;
  const waveOffset = Math.sin(animSec * 6) * 3;

  // Pole cast shadow
  dynamicGraphics.lineStyle(2, COLOR_FLAG_POLE_SHADOW, 0.35);
  dynamicGraphics.beginPath();
  dynamicGraphics.moveTo(hole.x, hole.y);
  dynamicGraphics.lineTo(hole.x + 14, hole.y + 7);
  dynamicGraphics.strokePath();

  // White pole
  dynamicGraphics.lineStyle(2, COLOR_FLAG_POLE, 1);
  dynamicGraphics.beginPath();
  dynamicGraphics.moveTo(hole.x, hole.y);
  dynamicGraphics.lineTo(hole.x, hole.y - poleHeight);
  dynamicGraphics.strokePath();

  // Brass finial ball atop pole
  dynamicGraphics.fillStyle(0xfde047, 1);
  dynamicGraphics.fillCircle(hole.x, hole.y - poleHeight, 2.5);

  // Fluttering triangular golf flag
  dynamicGraphics.fillStyle(COLOR_FLAG_RED, 1);
  dynamicGraphics.fillTriangle(
    hole.x,
    hole.y - poleHeight,
    hole.x + 14 + waveOffset,
    hole.y - poleHeight + 7,
    hole.x,
    hole.y - poleHeight + 14
  );

  // 3. Moving Sweeper Obstacle (Course 3)
  for (const obs of course.movingObstacles) {
    const bounds = getMovingObstacleBoundsAtTime(obs, holeElapsedMs);

    // Sweeper arm drop shadow
    movingObstacleGraphics.fillStyle(0x000000, 0.3);
    movingObstacleGraphics.fillRoundedRect(
      bounds.left + 3,
      bounds.top + 4,
      bounds.width,
      bounds.height,
      5
    );

    // Metallic warning body
    movingObstacleGraphics.fillStyle(0xd97706, 1);
    movingObstacleGraphics.fillRoundedRect(
      bounds.left,
      bounds.top,
      bounds.width,
      bounds.height,
      5
    );
    movingObstacleGraphics.lineStyle(2, 0x78350f, 1);
    movingObstacleGraphics.strokeRoundedRect(
      bounds.left,
      bounds.top,
      bounds.width,
      bounds.height,
      5
    );

    // Diagonal hazard stripes
    movingObstacleGraphics.fillStyle(0xfef08a, 0.9);
    movingObstacleGraphics.fillRect(
      bounds.cx - 10,
      bounds.top + 2,
      5,
      bounds.height - 4
    );
    movingObstacleGraphics.fillRect(
      bounds.cx + 4,
      bounds.top + 2,
      5,
      bounds.height - 4
    );
  }

  // 4. Bumper Flash upon impact
  if (hitBumperId && bumperFlashTimerMs > 0) {
    const b = course.bumpers.find((item) => item.id === hitBumperId);
    if (b) {
      dynamicGraphics.fillStyle(0xffffff, 0.7);
      dynamicGraphics.fillCircle(b.x, b.y, b.radius + 6);
    }
  }
}

export function renderAimGuideGraphics(
  aimGraphics: Phaser.GameObjects.Graphics,
  course: CourseDef,
  previewBallPos: Vector2,
  aimVec: Vector2,
  previewPower: number,
  isPowerStep: boolean,
  maxGuidePoints: number,
  holeElapsedMs: number
): void {
  aimGraphics.clear();

  const bx = previewBallPos.x;
  const by = previewBallPos.y;

  const previewSim = simulateShot(
    course,
    { x: bx, y: by },
    aimVec,
    previewPower,
    holeElapsedMs
  );

  const traj = previewSim.trajectory.slice(0, maxGuidePoints);
  const activePowerColor = isPowerStep
    ? getPowerBandHex(previewPower)
    : COLOR_AIM_DOT;
  const stemColor = isPowerStep ? activePowerColor : COLOR_AIM_LINE;
  const norm = vecNormalize(aimVec);
  const perpX = -norm.y;
  const perpY = norm.x;

  // 1. Render crisp dotted trajectory ray & first wall bounce
  let hasBounced = false;
  for (let i = 1; i < traj.length; i++) {
    const pt = traj[i];
    const prev = traj[i - 1];

    const dot =
      (pt.vx ?? 0) * (prev.vx ?? 0) + (pt.vy ?? 0) * (prev.vy ?? 0);
    if (dot < 0) hasBounced = true;

    const dotColor = hasBounced
      ? COLOR_AIM_PREVIEW_REBOUND
      : activePowerColor;
    const alpha = 0.9 - (i / traj.length) * 0.54;
    const radius = (isPowerStep ? 2.6 : 2.3) - (i / traj.length) * 0.85;

    aimGraphics.lineStyle(isPowerStep ? 1.8 : 1.4, dotColor, alpha * 0.45);
    aimGraphics.lineBetween(prev.x, prev.y, pt.x, pt.y);

    aimGraphics.fillStyle(dotColor, alpha);
    aimGraphics.fillCircle(pt.x, pt.y, Math.max(1.2, radius));
  }

  // 2. Crisp directional stem & arrow tip from active ball
  const stemStartDist = BALL_RADIUS + 3;
  const launchDist = isPowerStep ? 18 + previewPower * 28 : 30;
  const stemStartX = bx + norm.x * stemStartDist;
  const stemStartY = by + norm.y * stemStartDist;
  const arrowX = bx + norm.x * launchDist;
  const arrowY = by + norm.y * launchDist;

  aimGraphics.lineStyle(isPowerStep ? 2.4 : 1.8, stemColor, 0.95);
  aimGraphics.lineBetween(
    stemStartX,
    stemStartY,
    arrowX - norm.x * 5,
    arrowY - norm.y * 5
  );

  if (isPowerStep) {
    // Subtle perpendicular lock bracket on power confirmation step
    const tickDist = BALL_RADIUS + 6;
    const tickX = bx + norm.x * tickDist;
    const tickY = by + norm.y * tickDist;
    aimGraphics.lineStyle(2, stemColor, 0.85);
    aimGraphics.lineBetween(
      tickX - perpX * 4.5,
      tickY - perpY * 4.5,
      tickX + perpX * 4.5,
      tickY + perpY * 4.5
    );
  }

  aimGraphics.fillStyle(stemColor, 0.98);
  aimGraphics.fillTriangle(
    arrowX,
    arrowY,
    arrowX - norm.x * 7 + perpX * 4,
    arrowY - norm.y * 7 + perpY * 4,
    arrowX - norm.x * 7 - perpX * 4,
    arrowY - norm.y * 7 - perpY * 4
  );
}

export function createBallContainer(
  scene: Phaser.Scene,
  fillColor: number,
  specularColor: number
): Phaser.GameObjects.Container {
  const container = scene.add.container(0, 0);
  const shadow = scene.add.arc(2, 3, BALL_RADIUS, 0, 360, false, 0x000000, 0.4);
  const ball = scene.add.arc(0, 0, BALL_RADIUS, 0, 360, false, fillColor);
  const specular = scene.add.arc(
    -2,
    -2,
    BALL_RADIUS * 0.45,
    0,
    360,
    false,
    specularColor,
    0.9
  );
  const glint = scene.add.arc(-3, -3, 1.2, 0, 360, false, 0xffffff, 0.95);
  container.add([shadow, ball, specular, glint]);
  container.setDepth(20);
  return container;
}