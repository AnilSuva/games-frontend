import Phaser from "phaser";
import type { ArcadeJuiceController } from "@/games/arcade/common/arcadeJuice";
import type { PlatformPlayer } from "@/games/common/startingPlayer";
import {
  GAME_WIDTH,
  GAME_HEIGHT,
  TABLE_MARGIN_X,
  TABLE_MARGIN_Y,
  TABLE_WIDTH,
  TABLE_HEIGHT,
  NET_Y,
  NET_HEIGHT,
  NET_STROKE_WIDTH,
  TABLE_STROKE_WIDTH,
  PADDLE_STROKE_WIDTH,
  BALL_RADIUS,
  BALL_STROKE_WIDTH,
  MIN_BALL_SPEED,
  MAX_BALL_SPEED,
  COLOR_BG,
  COLOR_TABLE,
  COLOR_STROKE,
  COLOR_NET,
  COLOR_ORANGE,
  COLOR_HANDLE,
  COLOR_BALL,
} from "../config/constants";
import type { Ball, Paddle } from "./types";

export function initProceduralBallTextures(scene: Phaser.Scene): void {
  if (!scene.textures.exists("ball_trail_particle")) {
    const g = scene.make.graphics({ x: 0, y: 0 });
    g.fillStyle(0xffffff, 1);
    g.fillCircle(16, 16, 16);
    g.generateTexture("ball_trail_particle", 32, 32);
    g.destroy();
  }

  if (!scene.textures.exists("spark_particle")) {
    const g = scene.make.graphics({ x: 0, y: 0 });
    g.fillStyle(0xfff3a1, 1);
    g.fillCircle(8, 8, 8);
    g.generateTexture("spark_particle", 16, 16);
    g.destroy();
  }
}

export function renderTableCourt(scene: Phaser.Scene): void {
  const bgGraphics = scene.add.graphics().setDepth(0);

  // Outer floor surrounding the table (Soft yellow/tan)
  bgGraphics.fillStyle(COLOR_BG, 1);
  bgGraphics.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);

  // Table drop shadow (minimalist dark silhouette)
  bgGraphics.fillStyle(0x000000, 0.14);
  bgGraphics.fillRect(
    TABLE_MARGIN_X + 8,
    TABLE_MARGIN_Y + 10,
    TABLE_WIDTH,
    TABLE_HEIGHT
  );

  // Solid vibrant green table surface
  bgGraphics.fillStyle(COLOR_TABLE, 1);
  bgGraphics.fillRect(
    TABLE_MARGIN_X,
    TABLE_MARGIN_Y,
    TABLE_WIDTH,
    TABLE_HEIGHT
  );

  // Very thick, bold black stroke around the entire table perimeter
  bgGraphics.lineStyle(TABLE_STROKE_WIDTH, COLOR_STROKE, 1);
  bgGraphics.strokeRect(
    TABLE_MARGIN_X,
    TABLE_MARGIN_Y,
    TABLE_WIDTH,
    TABLE_HEIGHT
  );

  // Table Centerline (Vertical dashed white line dividing service courts)
  bgGraphics.lineStyle(2, 0xffffff, 0.65);
  const tableCenterX = GAME_WIDTH / 2;
  for (let y = TABLE_MARGIN_Y + 8; y < TABLE_MARGIN_Y + TABLE_HEIGHT - 8; y += 16) {
    bgGraphics.lineBetween(tableCenterX, y, tableCenterX, y + 9);
  }

  // The Net: Thick white line with bold black border spanning horizontally across center
  const netGraphics = scene.add.graphics().setDepth(15);

  // Net side brackets / posts extending beyond the table
  netGraphics.fillStyle(0x000000, 1);
  netGraphics.fillRect(TABLE_MARGIN_X - 8, NET_Y - 6, 8, 12);
  netGraphics.fillRect(TABLE_MARGIN_X + TABLE_WIDTH, NET_Y - 6, 8, 12);

  // White net bar
  netGraphics.fillStyle(COLOR_NET, 1);
  netGraphics.fillRect(
    TABLE_MARGIN_X,
    NET_Y - NET_HEIGHT / 2,
    TABLE_WIDTH,
    NET_HEIGHT
  );

  // Bold black border on the net
  netGraphics.lineStyle(NET_STROKE_WIDTH, COLOR_STROKE, 1);
  netGraphics.strokeRect(
    TABLE_MARGIN_X,
    NET_Y - NET_HEIGHT / 2,
    TABLE_WIDTH,
    NET_HEIGHT
  );
}

export function renderPaddleGraphics(paddle: Paddle, color: number): void {
  paddle.graphics.setPosition(paddle.x, paddle.y);
  paddle.shadowGraphics.setPosition(paddle.x + 6, paddle.y + 8);
  paddle.graphics.clear();
  paddle.shadowGraphics.clear();

  const isOrange = paddle.player === "orange";
  const faceR = paddle.faceRadius;
  const handleW = paddle.handleWidth;
  const handleH = paddle.handleHeight;

  // Handle position relative to paddle center
  const handleY = isOrange ? faceR - 8 : -faceR - handleH + 8;

  // 1. Subtle, semi-transparent black drop shadow beneath the racket
  paddle.shadowGraphics.fillStyle(0x000000, 0.18);
  paddle.shadowGraphics.fillRoundedRect(-handleW / 2, handleY, handleW, handleH, 4);
  paddle.shadowGraphics.fillCircle(0, 0, faceR);

  // 2. Draw Handle with bold black outline
  paddle.graphics.fillStyle(COLOR_HANDLE, 1);
  paddle.graphics.fillRoundedRect(-handleW / 2, handleY, handleW, handleH, 4);
  paddle.graphics.lineStyle(PADDLE_STROKE_WIDTH, COLOR_STROKE, 1);
  paddle.graphics.strokeRoundedRect(-handleW / 2, handleY, handleW, handleH, 4);

  // 3. Draw Circular Paddle Face with bold 6px black outline
  paddle.graphics.fillStyle(color, 1);
  paddle.graphics.fillCircle(0, 0, faceR);
  paddle.graphics.lineStyle(PADDLE_STROKE_WIDTH, COLOR_STROKE, 1);
  paddle.graphics.strokeCircle(0, 0, faceR);

  // 4. Clean vector highlight on the rubber face
  paddle.graphics.fillStyle(0xffffff, 0.22);
  paddle.graphics.fillCircle(-faceR * 0.32, -faceR * 0.32, faceR * 0.35);
}

export function renderBallGraphics(
  ball: Ball,
  trailEmitter: Phaser.GameObjects.Particles.ParticleEmitter,
  juice: ArcadeJuiceController | null,
  currentSpinIntensity: number,
  lastHitBy: PlatformPlayer
): void {
  ball.graphics.clear();
  ball.shadowGraphics.clear();

  if (!ball.active) {
    juice?.clearTrail("pp-ball");
    return;
  }

  const speed = Math.hypot(ball.vx, ball.vy);
  const speedRatio = Phaser.Math.Clamp(
    (speed - MIN_BALL_SPEED) / (MAX_BALL_SPEED - MIN_BALL_SPEED),
    0,
    1
  );

  // 1. Spin-reactive Tapered Trail Ribbon + Subtle Particle Trail
  if (speed > 30) {
    const trailColor =
      currentSpinIntensity > 0.45
        ? lastHitBy === "orange"
          ? COLOR_ORANGE
          : 0xfbbf24
        : 0xffffff;
    juice?.updateTrail(
      "pp-ball",
      ball.x,
      ball.y,
      trailColor,
      currentSpinIntensity > 0.45 ? 14 : 10,
      Math.max(3, BALL_RADIUS * (0.42 + currentSpinIntensity * 0.14)),
      220
    );
  }

  if (speed > 30 && ball.zHeight > 0.04) {
    // Dynamic lifespan lengthens the tail based on velocity
    const particleLifespan = 160 + 360 * speedRatio;
    trailEmitter.setParticleLifespan(particleLifespan);

    const count = speed > 520 ? 3 : speed > 340 ? 2 : 1;
    const dirX = ball.vx / speed;
    const dirY = ball.vy / speed;

    for (let i = 0; i < count; i++) {
      const offset = (i * 7) + (Math.random() - 0.5) * 3;
      trailEmitter.emitParticleAt(
        ball.x - dirX * offset,
        ball.y - dirY * offset,
        1
      );
    }
  }

  // 2. Dynamic Drop Shadow on Table (Airtime & 3D Depth Illusion)
  const shadowDistX = 4 + 16 * ball.zHeight;
  const shadowDistY = 6 + 22 * ball.zHeight;
  const shadowAlpha = 0.34 * (1 - 0.7 * ball.zHeight);
  const shadowRadius = BALL_RADIUS * (0.95 - 0.25 * ball.zHeight);

  ball.shadowGraphics.fillStyle(0x000000, shadowAlpha);
  ball.shadowGraphics.fillCircle(
    ball.x + shadowDistX,
    ball.y + shadowDistY,
    shadowRadius
  );

  // 3. Scaled Ball Body: White with bold 6px black outline
  const visualRadius = BALL_RADIUS * (1 + 0.42 * ball.zHeight);
  ball.graphics.fillStyle(COLOR_BALL, 1);
  ball.graphics.fillCircle(ball.x, ball.y, visualRadius);
  ball.graphics.lineStyle(BALL_STROKE_WIDTH, COLOR_STROKE, 1);
  ball.graphics.strokeCircle(ball.x, ball.y, visualRadius);
}