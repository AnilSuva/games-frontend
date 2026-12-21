import type Phaser from "phaser";
import {
  BLUE_KNIFE_SPAWN_X,
  BLUE_KNIFE_SPAWN_Y,
  GAME_HEIGHT,
  GAME_WIDTH,
  RED_KNIFE_SPAWN_X,
  RED_KNIFE_SPAWN_Y,
  RENDER_SCALE,
  TRUNK_CENTER_X,
  TRUNK_CENTER_Y,
  TRUNK_RADIUS,
  TRUNK_STROKE_WIDTH,
} from "../config/constants";

export const TEX_SCALE = RENDER_SCALE;

/**
 * Generates high-DPI anti-aliased Canvas2D textures for Knife Thrower
 * matching RENDER_SCALE 1:1 to eliminate pixelation on Retina and desktop displays.
 */
export function createKnifeThrowerTextures(scene: Phaser.Scene): void {
  createArenaCourtTexture(scene);
  createTrunkShadowTexture(scene);
  createTrunkTexture(scene);
  createKnifeTexture(scene, "knife_orange", "up", {
    guardLight: "#fb923c",
    guardDark: "#c2410c",
    pommel: "#e0530a",
  });
  createKnifeTexture(scene, "knife_blue", "down", {
    guardLight: "#60a5fa",
    guardDark: "#1d4ed8",
    pommel: "#2563eb",
  });
  createKnifeTexture(scene, "knife_neutral", "up", {
    guardLight: "#94a3b8",
    guardDark: "#475569",
    pommel: "#64748b",
  });
  createSparkTexture(scene);
  createWoodChipTexture(scene);
  createWoodDustTexture(scene);
}

function createArenaCourtTexture(scene: Phaser.Scene): void {
  const key = "arena_court";
  if (scene.textures.exists(key)) return;

  const s = TEX_SCALE;
  const w = GAME_WIDTH * s;
  const h = GAME_HEIGHT * s;
  const tex = scene.textures.createCanvas(key, w, h);
  if (!tex) return;

  const ctx = tex.getContext();
  ctx.save();
  ctx.scale(s, s);

  // Studio warm parchment radial backdrop
  const bgGrad = ctx.createRadialGradient(
    TRUNK_CENTER_X,
    TRUNK_CENTER_Y,
    40,
    TRUNK_CENTER_X,
    TRUNK_CENTER_Y,
    GAME_HEIGHT * 0.68
  );
  bgGrad.addColorStop(0, "#fffdf9");
  bgGrad.addColorStop(0.55, "#faf8f3");
  bgGrad.addColorStop(1, "#f0ede4");
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);

  // Subtle top (Blue) & bottom (Orange) player zone glows
  const blueZone = ctx.createRadialGradient(
    BLUE_KNIFE_SPAWN_X,
    BLUE_KNIFE_SPAWN_Y,
    4,
    BLUE_KNIFE_SPAWN_X,
    BLUE_KNIFE_SPAWN_Y,
    110
  );
  blueZone.addColorStop(0, "rgba(37, 99, 235, 0.13)");
  blueZone.addColorStop(1, "rgba(37, 99, 235, 0)");
  ctx.fillStyle = blueZone;
  ctx.fillRect(0, 0, GAME_WIDTH, 180);

  const orangeZone = ctx.createRadialGradient(
    RED_KNIFE_SPAWN_X,
    RED_KNIFE_SPAWN_Y,
    4,
    RED_KNIFE_SPAWN_X,
    RED_KNIFE_SPAWN_Y,
    110
  );
  orangeZone.addColorStop(0, "rgba(224, 83, 10, 0.13)");
  orangeZone.addColorStop(1, "rgba(224, 83, 10, 0)");
  ctx.fillStyle = orangeZone;
  ctx.fillRect(0, GAME_HEIGHT - 180, GAME_WIDTH, 180);

  // Subtle center divider hairline
  ctx.strokeStyle = "rgba(214, 209, 198, 0.7)";
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  ctx.moveTo(20, TRUNK_CENTER_Y);
  ctx.lineTo(GAME_WIDTH - 20, TRUNK_CENTER_Y);
  ctx.stroke();

  // Concentric tactical target rings around the trunk
  ctx.strokeStyle = "rgba(214, 209, 198, 0.65)";
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(TRUNK_CENTER_X, TRUNK_CENTER_Y, TRUNK_RADIUS + 26, 0, Math.PI * 2);
  ctx.stroke();

  ctx.setLineDash([5, 6]);
  ctx.strokeStyle = "rgba(180, 173, 160, 0.55)";
  ctx.beginPath();
  ctx.arc(TRUNK_CENTER_X, TRUNK_CENTER_Y, TRUNK_RADIUS + 46, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Subtle vertical throw lane guides
  const laneGradTop = ctx.createLinearGradient(0, BLUE_KNIFE_SPAWN_Y, 0, TRUNK_CENTER_Y - TRUNK_RADIUS);
  laneGradTop.addColorStop(0, "rgba(37, 99, 235, 0.16)");
  laneGradTop.addColorStop(1, "rgba(37, 99, 235, 0)");
  ctx.strokeStyle = laneGradTop;
  ctx.lineWidth = 1.5;
  ctx.setLineDash([4, 5]);
  ctx.beginPath();
  ctx.moveTo(BLUE_KNIFE_SPAWN_X, BLUE_KNIFE_SPAWN_Y + 6);
  ctx.lineTo(TRUNK_CENTER_X, TRUNK_CENTER_Y - TRUNK_RADIUS - 12);
  ctx.stroke();

  const laneGradBottom = ctx.createLinearGradient(0, RED_KNIFE_SPAWN_Y, 0, TRUNK_CENTER_Y + TRUNK_RADIUS);
  laneGradBottom.addColorStop(0, "rgba(224, 83, 10, 0.16)");
  laneGradBottom.addColorStop(1, "rgba(224, 83, 10, 0)");
  ctx.strokeStyle = laneGradBottom;
  ctx.beginPath();
  ctx.moveTo(RED_KNIFE_SPAWN_X, RED_KNIFE_SPAWN_Y - 6);
  ctx.lineTo(TRUNK_CENTER_X, TRUNK_CENTER_Y + TRUNK_RADIUS + 12);
  ctx.stroke();
  ctx.setLineDash([]);

  // Sleek launch pedestal rings under each ready knife
  ctx.fillStyle = "rgba(37, 99, 235, 0.08)";
  ctx.beginPath();
  ctx.arc(BLUE_KNIFE_SPAWN_X, BLUE_KNIFE_SPAWN_Y - 22, 16, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "rgba(224, 83, 10, 0.08)";
  ctx.beginPath();
  ctx.arc(RED_KNIFE_SPAWN_X, RED_KNIFE_SPAWN_Y + 22, 16, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
  tex.refresh();
}

function createTrunkShadowTexture(scene: Phaser.Scene): void {
  const key = "trunk_shadow";
  if (scene.textures.exists(key)) return;

  const s = TEX_SCALE;
  const box = 188;
  const tex = scene.textures.createCanvas(key, box * s, box * s);
  if (!tex) return;

  const ctx = tex.getContext();
  ctx.save();
  ctx.scale(s, s);
  const c = box / 2;
  const grad = ctx.createRadialGradient(c, c, TRUNK_RADIUS * 0.68, c, c, TRUNK_RADIUS + 16);
  grad.addColorStop(0, "rgba(28, 25, 23, 0.28)");
  grad.addColorStop(0.72, "rgba(28, 25, 23, 0.14)");
  grad.addColorStop(1, "rgba(28, 25, 23, 0)");
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(c, c, TRUNK_RADIUS + 16, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  tex.refresh();
}

function createTrunkTexture(scene: Phaser.Scene): void {
  const key = "trunk_wood";
  if (scene.textures.exists(key)) return;

  const s = TEX_SCALE;
  const box = 168; // fits TRUNK_RADIUS = 76 + stroke + bark relief comfortably
  const tex = scene.textures.createCanvas(key, box * s, box * s);
  if (!tex) return;

  const ctx = tex.getContext();
  ctx.save();
  ctx.scale(s, s);

  const cx = box / 2;
  const cy = box / 2;
  const r = TRUNK_RADIUS;

  // Outer bark rim with rich gradient
  const barkGrad = ctx.createRadialGradient(cx - 10, cy - 10, r * 0.78, cx, cy, r);
  barkGrad.addColorStop(0, "#9a602d");
  barkGrad.addColorStop(0.6, "#7c4920");
  barkGrad.addColorStop(1, "#5c3415");
  ctx.fillStyle = barkGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();

  // Organic bark fissures around the rim
  const notchCount = 32;
  ctx.strokeStyle = "rgba(44, 22, 8, 0.55)";
  ctx.lineWidth = 1.6;
  ctx.lineCap = "round";
  for (let i = 0; i < notchCount; i++) {
    const theta = (i * Math.PI * 2) / notchCount;
    const innerR = r - (i % 2 === 0 ? 4.8 : 3.1);
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(theta) * innerR, cy + Math.sin(theta) * innerR);
    ctx.lineTo(cx + Math.cos(theta) * (r - 1.5), cy + Math.sin(theta) * (r - 1.5));
    ctx.stroke();
  }

  // Smooth oak face radial wood gradient
  const woodR = r - 5.5;
  const woodGrad = ctx.createRadialGradient(cx - 12, cy - 14, 6, cx, cy, woodR);
  woodGrad.addColorStop(0, "#ecc18b");
  woodGrad.addColorStop(0.5, "#dfa86d");
  woodGrad.addColorStop(0.88, "#cb8d4f");
  woodGrad.addColorStop(1, "#b8793d");
  ctx.fillStyle = woodGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, woodR, 0, Math.PI * 2);
  ctx.fill();

  // Subtle bark-to-wood inner rim highlight
  ctx.strokeStyle = "rgba(255, 244, 224, 0.35)";
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(cx, cy, woodR - 0.8, 0, Math.PI * 2);
  ctx.stroke();

  // Concentric growth rings
  const ringRadii = [woodR * 0.82, woodR * 0.64, woodR * 0.45, woodR * 0.28];
  for (let idx = 0; idx < ringRadii.length; idx++) {
    ctx.strokeStyle = idx % 2 === 0 ? "rgba(162, 102, 48, 0.42)" : "rgba(182, 120, 62, 0.34)";
    ctx.lineWidth = idx === 0 ? 1.5 : 1.15;
    ctx.beginPath();
    ctx.arc(cx, cy, ringRadii[idx], 0, Math.PI * 2);
    ctx.stroke();
  }

  // Fine radial wood grain rays & subtle oak knots
  ctx.strokeStyle = "rgba(148, 92, 42, 0.2)";
  ctx.lineWidth = 0.9;
  for (let i = 0; i < 16; i++) {
    const theta = (i * Math.PI * 2) / 16 + 0.14;
    const r0 = 13 + (i % 3) * 3;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(theta) * r0, cy + Math.sin(theta) * r0);
    ctx.lineTo(cx + Math.cos(theta) * (woodR - 3), cy + Math.sin(theta) * (woodR - 3));
    ctx.stroke();
  }

  // Heartwood core
  const coreGrad = ctx.createRadialGradient(cx - 2, cy - 2, 1, cx, cy, 13);
  coreGrad.addColorStop(0, "#b8743a");
  coreGrad.addColorStop(1, "#8d5324");
  ctx.fillStyle = coreGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, 12.5, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = "rgba(44, 24, 10, 0.35)";
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(cx, cy, 7, 0, Math.PI * 2);
  ctx.stroke();

  // Crisp anti-aliased charcoal perimeter stroke
  ctx.strokeStyle = "#1c1917";
  ctx.lineWidth = TRUNK_STROKE_WIDTH;
  ctx.beginPath();
  ctx.arc(cx, cy, r - TRUNK_STROKE_WIDTH / 2 + 0.5, 0, Math.PI * 2);
  ctx.stroke();

  ctx.restore();
  tex.refresh();
}

function createKnifeTexture(
  scene: Phaser.Scene,
  key: string,
  direction: "up" | "down",
  palette: { guardLight: string; guardDark: string; pommel: string }
): void {
  if (scene.textures.exists(key)) return;

  const s = TEX_SCALE;
  const w = 18;
  const h = 50;
  const tex = scene.textures.createCanvas(key, w * s, h * s);
  if (!tex) return;

  const ctx = tex.getContext();
  ctx.save();
  ctx.scale(s, s);
  if (direction === "down") {
    ctx.translate(w / 2, h / 2);
    ctx.rotate(Math.PI);
    ctx.translate(-w / 2, -h / 2);
  }

  const cx = w / 2; // 9

  // 1. Metallic steel blade (y = 1.2 to 34)
  ctx.beginPath();
  ctx.moveTo(cx, 1.2);
  ctx.lineTo(cx + 5, 11.5);
  ctx.lineTo(cx + 5, 34);
  ctx.lineTo(cx - 5, 34);
  ctx.lineTo(cx - 5, 11.5);
  ctx.closePath();

  const bladeGrad = ctx.createLinearGradient(cx - 5, 0, cx + 5, 0);
  bladeGrad.addColorStop(0, "#ffffff");
  bladeGrad.addColorStop(0.48, "#e2e8f0");
  bladeGrad.addColorStop(0.52, "#cbd5e1");
  bladeGrad.addColorStop(1, "#94a3b8");
  ctx.fillStyle = bladeGrad;
  ctx.fill();

  // Sharp blade fuller / central ridge highlight
  ctx.strokeStyle = "rgba(255, 255, 255, 0.85)";
  ctx.lineWidth = 0.85;
  ctx.beginPath();
  ctx.moveTo(cx, 2.5);
  ctx.lineTo(cx, 33);
  ctx.stroke();

  // Blade outline
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.strokeStyle = "#1c1917";
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.moveTo(cx, 1.2);
  ctx.lineTo(cx + 5, 11.5);
  ctx.lineTo(cx + 5, 33.5);
  ctx.lineTo(cx - 5, 33.5);
  ctx.lineTo(cx - 5, 11.5);
  ctx.closePath();
  ctx.stroke();

  // 2. Sculpted grip handle (y = 36 to 48)
  const handleGrad = ctx.createLinearGradient(cx - 3, 0, cx + 3, 0);
  handleGrad.addColorStop(0, "#475569");
  handleGrad.addColorStop(0.5, "#334155");
  handleGrad.addColorStop(1, "#1e293b");
  ctx.fillStyle = handleGrad;
  drawRoundedRectPath(ctx, cx - 2.8, 36.5, 5.6, 11.5, 2);
  ctx.fill();

  // Grip wrap grooves
  ctx.strokeStyle = "rgba(15, 23, 42, 0.55)";
  ctx.lineWidth = 0.8;
  for (const gy of [40, 42.8, 45.6]) {
    ctx.beginPath();
    ctx.moveTo(cx - 2.4, gy);
    ctx.lineTo(cx + 2.4, gy);
    ctx.stroke();
  }

  // Pommel cap
  ctx.fillStyle = palette.pommel;
  drawRoundedRectPath(ctx, cx - 3.3, 46.2, 6.6, 2.8, 1.4);
  ctx.fill();

  ctx.strokeStyle = "#1c1917";
  ctx.lineWidth = 1.2;
  drawRoundedRectPath(ctx, cx - 2.8, 36.5, 5.6, 12.4, 2);
  ctx.stroke();

  // 3. Guard crosspiece (y = 32.5 to 37.5, width = 15px)
  const guardGrad = ctx.createLinearGradient(0, 32.5, 0, 37.5);
  guardGrad.addColorStop(0, palette.guardLight);
  guardGrad.addColorStop(1, palette.guardDark);
  ctx.fillStyle = guardGrad;
  drawRoundedRectPath(ctx, cx - 7.5, 32.5, 15, 5, 2.2);
  ctx.fill();

  ctx.strokeStyle = "#1c1917";
  ctx.lineWidth = 1.25;
  drawRoundedRectPath(ctx, cx - 7.5, 32.5, 15, 5, 2.2);
  ctx.stroke();

  ctx.restore();
  tex.refresh();
}

function createSparkTexture(scene: Phaser.Scene): void {
  const key = "clash_spark";
  if (scene.textures.exists(key)) return;

  const s = TEX_SCALE;
  const size = 10;
  const tex = scene.textures.createCanvas(key, size * s, size * s);
  if (!tex) return;

  const ctx = tex.getContext();
  ctx.save();
  ctx.scale(s, s);
  const c = size / 2;
  const grad = ctx.createRadialGradient(c, c, 0.2, c, c, c);
  grad.addColorStop(0, "#ffffff");
  grad.addColorStop(0.4, "#fef08a");
  grad.addColorStop(0.8, "rgba(245, 158, 11, 0.65)");
  grad.addColorStop(1, "rgba(245, 158, 11, 0)");
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(c, c, c, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  tex.refresh();
}

function createWoodChipTexture(scene: Phaser.Scene): void {
  const key = "wood_chip";
  if (scene.textures.exists(key)) return;

  const s = TEX_SCALE;
  const w = 8;
  const h = 5;
  const tex = scene.textures.createCanvas(key, w * s, h * s);
  if (!tex) return;

  const ctx = tex.getContext();
  ctx.save();
  ctx.scale(s, s);

  // Tapered organic oak splinter shard (instead of a boxy square)
  const chipGrad = ctx.createLinearGradient(0, 0, w, h);
  chipGrad.addColorStop(0, "#e2af74");
  chipGrad.addColorStop(1, "#9a5d28");
  ctx.fillStyle = chipGrad;
  ctx.beginPath();
  ctx.moveTo(0.5, 2.5);
  ctx.lineTo(3.2, 0.6);
  ctx.lineTo(7.5, 1.8);
  ctx.lineTo(5.8, 4.3);
  ctx.lineTo(1.8, 3.8);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = "#5c3415";
  ctx.lineWidth = 0.6;
  ctx.stroke();

  ctx.restore();
  tex.refresh();
}

function createWoodDustTexture(scene: Phaser.Scene): void {
  const key = "wood_dust";
  if (scene.textures.exists(key)) return;

  const s = TEX_SCALE;
  const size = 12;
  const tex = scene.textures.createCanvas(key, size * s, size * s);
  if (!tex) return;

  const ctx = tex.getContext();
  ctx.save();
  ctx.scale(s, s);
  const c = size / 2;
  const grad = ctx.createRadialGradient(c, c, 0.5, c, c, c);
  grad.addColorStop(0, "rgba(232, 184, 125, 0.65)");
  grad.addColorStop(0.6, "rgba(200, 144, 80, 0.25)");
  grad.addColorStop(1, "rgba(200, 144, 80, 0)");
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(c, c, c, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  tex.refresh();
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}
