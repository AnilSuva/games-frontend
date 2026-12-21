import Phaser from "phaser";
import { BALL_RADIUS, GAME_HEIGHT, GAME_WIDTH, RENDER_SCALE } from "../config/constants";
import { getMovingObstacleBoundsAtTime, simulateShot, TRAJECTORY_SAMPLE_INTERVAL } from "./physics";
import type { CourseDef, SurfaceZone, Vector2, WallSegment } from "./types";

type Brush = CanvasRenderingContext2D;
type Paint = string | CanvasGradient;

function gradient(c: Brush, top: number, height: number, ...colors: string[]) {
  const g = c.createLinearGradient(0, top, 0, top + height);
  colors.forEach((color, i) => g.addColorStop(i / (colors.length - 1), color));
  return g;
}

function disc(c: Brush, x: number, y: number, r: number, color: Paint, ry = r) {
  c.fillStyle = color;
  c.beginPath();
  c.ellipse(x, y, r, ry, 0, 0, Math.PI * 2);
  c.fill();
}

function box(c: Brush, x: number, y: number, w: number, h: number, r: number, color: Paint) {
  c.fillStyle = color;
  c.beginPath();
  c.roundRect(x, y, w, h, r);
  c.fill();
}

function garden(c: Brush, rand: () => number) {
  c.fillStyle = "#0c503b";
  c.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);
  // A continuous border of miniature boxwood, clover and wildflowers.
  for (let i = 0; i < 750; i++) {
    const vertical = rand() < 0.62;
    const edge = rand() < 0.5 ? 1 : -1;
    const x = vertical ? (edge > 0 ? 0 : GAME_WIDTH) + edge * rand() * 17 : rand() * GAME_WIDTH;
    const y = vertical ? rand() * GAME_HEIGHT : (edge > 0 ? 0 : GAME_HEIGHT) + edge * rand() * 17;
    const r = 3 + rand() * 7;
    disc(c, x, y + 2, r, "#064a36");
    disc(c, x, y, r, ["#22a754", "#0b8050", "#49b840", "#197845"][i % 4]);
    disc(c, x - 1, y - r * .55, r * .62, "#bffc655e", r * .25);
    if (i > 570 && rand() < .28) {
      for (let a = 0; a < 6; a++) {
        disc(c, x + 2.3 * Math.sin(a * Math.PI / 3), y + 2.3 * Math.cos(a * Math.PI / 3),
          1.65, i % 2 ? "#ff9492" : "#fffde0");
      }
      disc(c, x, y, 1.6, "#ffbf21");
    }
  }
}

function turf(c: Brush, course: CourseDef, rand: () => number) {
  c.save();
  box(c, 23, 23, 334, 554, 7, gradient(c, 25, 550, "#6dc94f", "#46ba54", "#46b74a"));
  c.clip();
  // Two crossed cuts, with a softer strip toward the sunny edge.
  for (const angle of [-.58, .58]) {
    c.save();
    c.translate(190, 300);
    c.rotate(angle);
    c.fillStyle = "#e0ff7121";
    for (let i = -450; i <= 450; i += 88) c.fillRect(i, -400, 44, 800);
    c.restore();
  }
  const { x, y } = course.hole;
  disc(c, x, y, 68, "#2d953d66", 57);
  disc(c, x, y, 65, "#c5ef60", 54);
  disc(c, x, y, 62, gradient(c, y - 52, 104, "#94dc52", "#75d554"), 51);
  disc(c, x, y, 46, "#e5fd7d33", 38);
  const tee = course.startPositions.orange;
  box(c, tee.x - 27, tee.y - 20, 134, 40, 20, "#226e3e35");
  box(c, tee.x - 27, tee.y - 19, 134, 38, 19, "#bbff8940");
  for (const p of Object.values(course.startPositions)) {
    disc(c, p.x, p.y, 10, "#ebffab66");
    disc(c, p.x, p.y, 8.5, "#439c45");
  }
  for (let i = 0; i < 9000; i++) {
    c.fillStyle = i % 2 ? "#fcff9a25" : "#004f3020";
    c.fillRect(rand() * 380, rand() * 600, rand() * 1.8 + .5, .85);
  }
  for (const surface of course.surfaces) hazard(c, surface, rand);
  // Inner shadow from the raised boards.
  c.lineWidth = 9;
  c.strokeStyle = "#084c323b";
  c.strokeRect(26, 30, 328, 546);
  c.restore();
}

function hazard(c: Brush, zone: SurfaceZone, rand: () => number) {
  const { x, y, width: w, height: h, type } = zone;
  const pond = type === "water";
  const sand = type === "sand";
  const colors = pond ? ["#086ca2", "#14b6db", "#53e3e4"]
    : sand ? ["#e7ad52", "#ffdb88", "#ffe79c"] : ["#197441", "#419c39", "#67ad31"];
  c.save();
  box(c, x - 2, y - 2, w + 4, h + 5, 11, "#c2e95a");
  box(c, x - 1, y - 1, w + 2, h + 2, 10, "#246836");
  box(c, x, y, w, h, 9, gradient(c, y, h, ...colors));
  c.clip();
  c.strokeStyle = "#3b37233d";
  c.lineWidth = 7;
  c.stroke();
  for (let i = 0; i < w * h / (pond ? 400 : 23); i++) {
    const u = x + rand() * w, v = y + rand() * h;
    if (pond) {
      disc(c, u, v, 2 + 9 * rand(), "#dbffff51", .8);
    } else if (sand) {
      disc(c, u, v, .3 + rand() * .8, i % 2 ? "#be7a2866" : "#fff8d7af");
    } else {
      c.strokeStyle = i % 2 ? "#0a663991" : "#c6f95779";
      c.lineWidth = 1.4;
      c.beginPath();
      c.moveTo(u - 1, v - 4);
      c.lineTo(u, v);
      c.lineTo(u + 2, v - 3);
      c.stroke();
    }
  }
  if (pond) {
    for (let i = 0; i < 3; i++) {
      const u = x + (i === 2 ? w - 11 : 10 + i * 10), v = y + (i === 2 ? h - 10 : 9 + i * 5);
      disc(c, u, v + 2, 6, "#007472", 4);
      disc(c, u, v, 6, i === 0 ? "#95e05e" : "#55c267", 4);
      if (!i) disc(c, u, v - 2, 3, "#ffebee");
    }
  } else if (sand) {
    c.lineWidth = 1.5;
    c.strokeStyle = "#fff6b585";
    for (let i = 0; i < 4; i++) {
      c.beginPath();
      c.arc(x + w, y, 11 + i * 5, .3, 1.45);
      c.stroke();
    }
  }
  c.restore();
}

function timber(c: Brush, wall: WallSegment, perimeter: boolean) {
  const { p1, p2 } = wall;
  const length = Math.hypot(p2.x - p1.x, p2.y - p1.y);
  const width = perimeter ? 12 : 9;
  c.save();
  c.translate(p1.x, p1.y);
  c.rotate(Math.atan2(p2.y - p1.y, p2.x - p1.x));
  // The inside edge of the frame coincides with the physics boundary.
  if (perimeter) c.translate(0, -width / 2);
  const top = -width / 2;
  c.shadowColor = "#15371787";
  c.shadowOffsetY = 4 * RENDER_SCALE;
  c.shadowBlur = 4 * RENDER_SCALE;
  box(c, -5, top - 1, length + 10, width + 2, 4, "#6a321a");
  c.shadowColor = "transparent";
  const wood = gradient(c, top, width, "#ffe7a0", "#f1b75b", "#d68836", "#9b481d");
  const count = Math.ceil(length / 66);
  for (let i = 0; i < count; i++) {
    const l = (length + 8) / count, x = -4 + l * i;
    box(c, x, top, l - .7, width, 2, wood);
    box(c, x + 2, top + .7, l - 5, 1, .5, "#fff1af");
    disc(c, x + l * .52, -.4, l * .32, "#95411e50", .6);
    if (l > 28) {
      disc(c, x + 5, 0, 1.9, "#783f25");
      disc(c, x + 5, -.4, 1.3, "#ffda8e");
    }
  }
  c.restore();
}

function bumper(c: Brush, x: number, y: number, r: number) {
  disc(c, x, y + 5, r + 1, "#1237205c");
  disc(c, x, y + 2, r + 1, "#482453");
  disc(c, x, y, r, gradient(c, y - r, r * 2, "#fff", "#cdccf2", "#8b86b0"));
  disc(c, x, y, r - 2, "#50228e");
  disc(c, x, y - 1, r - 4, gradient(c, y - r, r * 2, "#ffbeff", "#cf4cf0", "#761caa"));
  disc(c, x - 2, y - .56 * r, .46 * r, "#ffffff66", .13 * r);
  c.save();
  c.translate(x, y - 1);
  c.scale(r / 18, r / 18);
  c.fillStyle = "#fff7ad";
  c.fill(new Path2D("M2 -10 L-7 1 H-1 L-3 10 L7 -2 H1 Z"));
  c.restore();
}

/** Paint the detailed parts just once per hole, including on WebGL. */
export function renderCourseStaticGraphics(texture: Phaser.Textures.CanvasTexture, course: CourseDef) {
  const c = texture.context;
  c.setTransform(RENDER_SCALE, 0, 0, RENDER_SCALE, 0, 0);
  let seed = course.hole.x * 117 + course.hole.y;
  const rand = () => ((seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296);
  garden(c, rand);
  turf(c, course, rand);
  for (const gate of course.movingObstacles) {
    c.setLineDash([3, 5]);
    c.strokeStyle = "#114f426e";
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(gate.startX, gate.startY);
    c.lineTo(gate.endX, gate.endY);
    c.stroke();
    c.setLineDash([]);
  }
  // Mirroring reverses the direction of all four perimeter segments.
  const reversed = course.walls[0].p1.x > course.walls[0].p2.x;
  course.walls.forEach((wall, i) => {
    timber(c, i < 4 && reversed ? { ...wall, p1: wall.p2, p2: wall.p1 } : wall, i < 4);
  });
  for (const b of course.bumpers) bumper(c, b.x, b.y, b.radius);
  const { x, y, radius } = course.hole;
  disc(c, x, y + 1, radius + 2, "#387825");
  disc(c, x, y, radius + 1, "#fffde5");
  disc(c, x, y, radius - 1, "#17301f");
  disc(c, x, y + 2, radius - 4, "#071914");
  texture.refresh();
}

export function createBallContainer(scene: Phaser.Scene, fillColor: number, specularColor: number) {
  const base = scene.add.graphics();
  base.fillStyle(0x123920, .5).fillEllipse(1, 4, 17, 13);
  base.fillStyle(0xffffff).fillCircle(0, 0, BALL_RADIUS + 1);
  base.fillStyle(fillColor).fillCircle(0, 0, BALL_RADIUS);
  base.fillStyle(0x230b31, .32).fillCircle(.4, .8, 6.2);
  base.fillStyle(fillColor).fillCircle(-.5, -1.3, 5.7);
  base.fillStyle(specularColor, .85).fillEllipse(-1, -3, 8, 5);
  const dimples = scene.add.graphics();
  for (let i = 0; i < 8; i++) {
    dimples.fillStyle(0x191536, .26).fillCircle(Math.cos(i * Math.PI / 4) * 4, Math.sin(i * Math.PI / 4) * 4, .8);
  }
  const glint = scene.add.graphics().fillStyle(0xffffff, .97).fillCircle(-2, -3.3, 1.9);
  return scene.add.container(0, 0, [base, dimples, glint]).setDepth(20);
}

export function renderDynamicCourseGraphics(
  g: Phaser.GameObjects.Graphics, gates: Phaser.GameObjects.Graphics, course: CourseDef,
  elapsed: number, hit: string | null, flash: number
) {
  g.clear();
  gates.clear();
  const { x, y } = course.hole;
  const t = elapsed / 1000;
  g.lineStyle(3, 0x164018, .27).lineBetween(x, y, x + 27, y - 18);
  g.lineStyle(4, 0x324945).lineBetween(x, y, x, y - 48);
  g.lineStyle(2.3, 0xfffdea).lineBetween(x - .4, y, x - .4, y - 48);
  g.fillStyle(0xffdb43).fillCircle(x, y - 49, 3);
  const dir = x > 300 ? -1 : 1;
  for (let i = 0; i < 27; i++) {
    const top = y - 46 + Math.sin(i * .19 - t * 4) * i * .1 + i * .28;
    const h = 18 - i * .56;
    g.fillStyle(0xa72037).fillRect(x + dir * (i + 1), top + 1, 1.3, h);
    g.fillStyle(i > 4 && i < 8 ? 0xfffbe3 : i > 12 ? 0xff4d46 : 0xed2446)
      .fillRect(x + dir * (i + 1), top, 1.3, h - .5);
  }
  for (const s of course.surfaces) {
    if (s.type !== "water") continue;
    for (let i = 0; i < 6; i++) {
      const u = s.x + 11 + (s.width - 22) * ((i * .41 + t * .065) % 1);
      const v = s.y + 8 + (s.height - 16) * ((i * .72) % 1);
      g.fillStyle(0xe4ffff, .42 + .37 * Math.sin(t * 3 + i)).fillEllipse(u, v, 12, 1.7);
    }
  }
  for (const o of course.movingObstacles) {
    const { left: l, top, width: w, height: h } = getMovingObstacleBoundsAtTime(o, elapsed);
    gates.fillStyle(0x122e35, .5).fillRoundedRect(l, top + 4, w, h, 4);
    gates.fillStyle(0x193849).fillRoundedRect(l, top, w, h, 4);
    gates.fillStyle(0xffca37).fillRoundedRect(l + 2, top + 2, w - 4, h - 5, 2);
    for (let i = 7; i < 34; i += 10) {
      gates.lineStyle(4, 0x163344);
      if (w > h) gates.lineBetween(l + i - 2, top + 12, l + i + 2, top + 2);
      else gates.lineBetween(l + 2, top + i + 2, l + 12, top + i - 2);
    }
  }
  for (const b of course.bumpers) {
    if (hit === b.id && flash > 0) {
      const alpha = Math.min(1, flash / 180);
      g.lineStyle(2, 0xffed9b, alpha).strokeCircle(b.x, b.y, b.radius + 18 * (1 - alpha));
      g.fillStyle(0xffffff, .75 * alpha).fillCircle(b.x, b.y, b.radius);
    }
  }
}

export function renderAimGuideGraphics(
  g: Phaser.GameObjects.Graphics, course: CourseDef, start: Vector2, aim: Vector2,
  power: number, locked: boolean, count: number, elapsed: number
) {
  const { trajectory } = simulateShot(course, start, aim, power, elapsed, count * TRAJECTORY_SAMPLE_INTERVAL);
  const pulse = .5 + .5 * Math.sin(elapsed / 200);
  const color = locked ? 0xffee6b : 0xffffff;
  g.lineStyle(2, color, .85).strokeCircle(start.x, start.y, 13 + 1.5 * pulse);
  // Equal spacing keeps the guide readable even as friction slows the ball.
  let next = 19 + (elapsed / 75) % 9;
  for (let i = 1; i < trajectory.length; i++) {
    const a = trajectory[i - 1], b = trajectory[i];
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    while (next < length) {
      const x = a.x + (b.x - a.x) * next / length;
      const y = a.y + (b.y - a.y) * next / length;
      const radius = 2.7 - 1.2 * i / trajectory.length;
      g.fillStyle(0x0b4025, .5).fillCircle(x, y + .8, radius + .75);
      g.fillStyle(color, .98).fillCircle(x, y, radius);
      next += 9;
    }
    next -= length;
  }
  const end = trajectory[trajectory.length - 1];
  g.lineStyle(1.6, color, .85).strokeCircle(end.x, end.y, 4);
  // A little metal putter pulls back as power builds.
  const back = locked ? 19 + power * 21 : 21;
  const x = start.x - back * aim.x, y = start.y - back * aim.y;
  const head = (w: number, tint: number, offset: number) =>
    g.lineStyle(w, tint).lineBetween(x - 10 * aim.y, y + 10 * aim.x + offset,
      x + 10 * aim.y, y - 10 * aim.x + offset);
  head(7, 0x215139, 2);
  head(6, 0x334154, 0);
  head(4, 0xa8c6d2, 0);
  head(1.5, 0xffffff, -.8);
}
