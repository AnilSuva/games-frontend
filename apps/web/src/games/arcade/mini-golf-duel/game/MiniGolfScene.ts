import Phaser from "phaser";
import {
  BALL_RADIUS,
  COLOR_AIM_DOT,
  COLOR_AIM_LINE,
  COLOR_AIM_PREVIEW_REBOUND,
  COLOR_BLUE_BALL,
  COLOR_BLUE_BALL_SPECULAR,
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
  COLOR_ORANGE_BALL_SPECULAR,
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
  MAX_STROKES_PER_HOLE,
} from "../config/constants";
import { COURSES } from "./courses";
import { simulateShot, vecNormalize } from "./physics";
import { MiniGolfBotController } from "./botController";
import { haptics } from "@/platform/haptics/haptics";
import { ArcadeJuiceController } from "@/games/arcade/common/arcadeJuice";
import {
  type AimStep,
  DEFAULT_POWER_RATIO,
  clampPowerRatio,
  computeAngleTowardPoint,
  computeDefaultHoleAngle,
  computeStrokeVector,
  getPowerBandHex,
  normalizeAngleRad,
} from "../logic/aimControls";
import type {
  BotDifficulty,
  MiniGolfCallbacks,
  MiniGolfGameMode,
  MiniGolfPlayer,
  MiniGolfScoreCard,
  PhysicsEvent,
  PlayerHoleState,
  SceneInitData,
  SimulationResult,
  TrajectoryPoint,
  Vector2,
} from "./types";

export class MiniGolfScene extends Phaser.Scene {
  private callbacks!: MiniGolfCallbacks;
  private mode: MiniGolfGameMode = "1v1";
  private botDifficulty: BotDifficulty = "medium";
  private localPlayerRole: MiniGolfPlayer = "orange";

  private currentHoleIndex = 0;
  private startingPlayer: MiniGolfPlayer = "orange";
  private currentPlayer: MiniGolfPlayer = "orange";
  private isShotInProgress = false;

  private holeScores: MiniGolfScoreCard = {
    orange: [],
    blue: [],
  };

  private holeState!: {
    orange: PlayerHoleState;
    blue: PlayerHoleState;
  };

  // Graphics containers
  private courseGraphics!: Phaser.GameObjects.Graphics;
  private dynamicGraphics!: Phaser.GameObjects.Graphics;
  private aimGraphics!: Phaser.GameObjects.Graphics;
  private movingObstacleGraphics!: Phaser.GameObjects.Graphics;

  // Ball representations
  private orangeBallContainer!: Phaser.GameObjects.Container;
  private blueBallContainer!: Phaser.GameObjects.Container;
  private orangeBallShadow!: Phaser.GameObjects.Arc;
  private blueBallShadow!: Phaser.GameObjects.Arc;
  private orangeBallGfx!: Phaser.GameObjects.Arc;
  private blueBallGfx!: Phaser.GameObjects.Arc;

  // Two-step aiming & power state (synced with horizontal power dock)
  private uiAimStep: AimStep = "aiming";
  private uiAimAngle = -Math.PI / 2;
  private uiPowerRatio = DEFAULT_POWER_RATIO;
  private isCanvasDraggingAim = false;
  private isPaused = false;
  private isMatchOver = false;
  private lastOnlineTurnKey: string | null = null;
  private pendingAuthoritativeSync: {
    holeIndex: number;
    currentPlayer: MiniGolfPlayer;
    orangePos: Vector2;
    bluePos: Vector2;
    orangeFinished: boolean;
    blueFinished: boolean;
    turnSignature?: string;
  } | null = null;

  // Brief bot preview vector
  private isBotAiming = false;
  private botAimVector: Vector2 = { x: 0, y: -1 };
  private botAimPower = 0;

  // Animation offsets, timers & FX
  private animTimer = 0;
  private hitBumperId: string | null = null;
  private bumperFlashTimer = 0;
  private juice: ArcadeJuiceController | null = null;
  private activeShotTimer: Phaser.Time.TimerEvent | null = null;
  private scheduledShotTimers: Phaser.Time.TimerEvent[] = [];
  private auxiliaryTimers: Phaser.Time.TimerEvent[] = [];
  private ballSinkTweens: Phaser.Tweens.Tween[] = [];

  constructor() {
    super({ key: "MiniGolfScene" });
  }

  public init(data: SceneInitData): void {
    this.mode = data.mode ?? "1v1";
    this.botDifficulty = data.botDifficulty ?? "medium";
    this.callbacks = data.callbacks ?? {};
    this.localPlayerRole = data.localPlayerRole ?? "orange";
    this.currentHoleIndex = 0;
    this.startingPlayer = "orange";
    this.currentPlayer = "orange";
    this.isShotInProgress = false;
    this.isMatchOver = false;
    this.isPaused = false;
    this.isCanvasDraggingAim = false;
    this.isBotAiming = false;
    this.lastOnlineTurnKey = null;
    this.pendingAuthoritativeSync = null;
    this.holeScores = { orange: [], blue: [] };
  }

  public create(): void {
    this.courseGraphics = this.add.graphics().setDepth(0);
    this.movingObstacleGraphics = this.add.graphics().setDepth(5);
    this.dynamicGraphics = this.add.graphics().setDepth(8);
    this.aimGraphics = this.add.graphics().setDepth(18);
    this.juice = new ArcadeJuiceController(this, {
      trailDepth: 16,
      sparkDepth: 32,
    });

    this.createBallObjects();
    this.initHole(this.currentHoleIndex);

    // Setup input listeners for point-to-aim direction selection
    this.input.on("pointerdown", this.handlePointerDown, this);
    this.input.on("pointermove", this.handlePointerMove, this);
    this.input.on("pointerup", this.handlePointerUp, this);
    this.input.on("pointerupoutside", this.handlePointerUp, this);

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, this.shutdown, this);
    this.events.once(Phaser.Scenes.Events.DESTROY, this.shutdown, this);

    this.callbacks.onShotMotionChange?.(false);
    this.resetTurnAimToHole();
    this.callbacks.onTurnChange?.(this.currentPlayer);
    this.callbacks.onHoleChange?.(this.currentHoleIndex);
    this.callbacks.onScoreUpdate?.(this.holeScores);

    this.checkBotTurn();
  }

  private createBallObjects(): void {
    // Orange Ball Container with 3D gradient illusion & drop shadow
    this.orangeBallContainer = this.add.container(0, 0);
    this.orangeBallShadow = this.add.arc(2, 3, BALL_RADIUS, 0, 360, false, 0x000000, 0.4);
    this.orangeBallGfx = this.add.arc(0, 0, BALL_RADIUS, 0, 360, false, COLOR_ORANGE_BALL);
    const orangeSpecular = this.add.arc(
      -2,
      -2,
      BALL_RADIUS * 0.45,
      0,
      360,
      false,
      COLOR_ORANGE_BALL_SPECULAR,
      0.9
    );
    const orangeGlint = this.add.arc(-3, -3, 1.2, 0, 360, false, 0xffffff, 0.95);
    this.orangeBallContainer.add([
      this.orangeBallShadow,
      this.orangeBallGfx,
      orangeSpecular,
      orangeGlint,
    ]);
    this.orangeBallContainer.setDepth(20);

    // Blue Ball Container with 3D gradient illusion & drop shadow
    this.blueBallContainer = this.add.container(0, 0);
    this.blueBallShadow = this.add.arc(2, 3, BALL_RADIUS, 0, 360, false, 0x000000, 0.4);
    this.blueBallGfx = this.add.arc(0, 0, BALL_RADIUS, 0, 360, false, COLOR_BLUE_BALL);
    const blueSpecular = this.add.arc(
      -2,
      -2,
      BALL_RADIUS * 0.45,
      0,
      360,
      false,
      COLOR_BLUE_BALL_SPECULAR,
      0.9
    );
    const blueGlint = this.add.arc(-3, -3, 1.2, 0, 360, false, 0xffffff, 0.95);
    this.blueBallContainer.add([
      this.blueBallShadow,
      this.blueBallGfx,
      blueSpecular,
      blueGlint,
    ]);
    this.blueBallContainer.setDepth(20);
  }

  private initHole(holeIndex: number): void {
    this.clearShotTimers();
    this.clearAuxiliaryTimers();
    this.juice?.clearTrail();
    this.currentHoleIndex = holeIndex;
    const course = COURSES[this.currentHoleIndex];

    this.holeState = {
      orange: {
        strokes: 0,
        finished: false,
        ballPosition: { ...course.startPositions.orange },
        lastSafePosition: { ...course.startPositions.orange },
      },
      blue: {
        strokes: 0,
        finished: false,
        ballPosition: { ...course.startPositions.blue },
        lastSafePosition: { ...course.startPositions.blue },
      },
    };

    // Reset ball positions & visibility
    this.orangeBallContainer.setPosition(
      course.startPositions.orange.x,
      course.startPositions.orange.y
    );
    this.orangeBallContainer.setScale(1);
    this.orangeBallContainer.setAlpha(1);

    this.blueBallContainer.setPosition(
      course.startPositions.blue.x,
      course.startPositions.blue.y
    );
    this.blueBallContainer.setScale(1);
    this.blueBallContainer.setAlpha(1);

    this.renderCourseStatic();
    this.callbacks.onHoleChange?.(this.currentHoleIndex);
    this.callbacks.onHoleStrokesChange?.({ orange: 0, blue: 0 });
  }

  private renderCourseStatic(): void {
    const course = COURSES[this.currentHoleIndex];
    this.courseGraphics.clear();

    // 1. Surrounding Deep Rough Grass Background
    this.courseGraphics.fillStyle(COLOR_ROUGH_DARK, 1);
    this.courseGraphics.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);

    // Subtle natural lawn thatch specks in rough
    this.courseGraphics.fillStyle(COLOR_ROUGH_LIGHT, 0.4);
    for (let i = 0; i < 40; i++) {
      const rx = 10 + ((i * 37) % (GAME_WIDTH - 20));
      const ry = 10 + ((i * 59) % (GAME_HEIGHT - 20));
      this.courseGraphics.fillRect(rx, ry, 3, 2);
    }

    // 2. Fairway Base with Elegant Rounded Border
    this.courseGraphics.fillStyle(COLOR_FAIRWAY_A, 1);
    this.courseGraphics.fillRoundedRect(22, 22, GAME_WIDTH - 44, GAME_HEIGHT - 44, 18);

    // Alternating Two-Tone Fairway Mowing Stripes
    this.courseGraphics.fillStyle(COLOR_FAIRWAY_B, 0.4);
    for (let y = 26; y < GAME_HEIGHT - 30; y += 32) {
      this.courseGraphics.fillRect(24, y, GAME_WIDTH - 48, 16);
    }

    // Putting Green Halo around the Cup
    const hole = course.hole;
    this.courseGraphics.fillStyle(COLOR_GREEN_PUTTING, 0.6);
    this.courseGraphics.fillCircle(hole.x, hole.y, 48);
    this.courseGraphics.fillStyle(COLOR_GREEN_PUTTING, 0.3);
    this.courseGraphics.fillCircle(hole.x, hole.y, 65);

    // Tee-off pads for Orange and Blue
    const spO = course.startPositions.orange;
    const spB = course.startPositions.blue;
    this.courseGraphics.fillStyle(0x000000, 0.2);
    this.courseGraphics.fillCircle(spO.x, spO.y + 1, 12);
    this.courseGraphics.fillCircle(spB.x, spB.y + 1, 12);
    this.courseGraphics.fillStyle(0x27272a, 0.85);
    this.courseGraphics.fillCircle(spO.x, spO.y, 11);
    this.courseGraphics.fillCircle(spB.x, spB.y, 11);
    this.courseGraphics.lineStyle(1.5, COLOR_ORANGE_BALL, 0.8);
    this.courseGraphics.strokeCircle(spO.x, spO.y, 11);
    this.courseGraphics.lineStyle(1.5, COLOR_BLUE_BALL, 0.8);
    this.courseGraphics.strokeCircle(spB.x, spB.y, 11);

    // 3. Sand Bunkers with Natural Lip & Grain Texture
    for (const surface of course.surfaces) {
      if (surface.type === "sand") {
        // Deep shadow under bunker lip
        this.courseGraphics.fillStyle(COLOR_SAND_LIP, 0.9);
        this.courseGraphics.fillRoundedRect(
          surface.x - 2,
          surface.y - 2,
          surface.width + 4,
          surface.height + 4,
          14
        );

        // Golden soft bunker sand
        this.courseGraphics.fillStyle(COLOR_SAND_LIGHT, 1);
        this.courseGraphics.fillRoundedRect(
          surface.x,
          surface.y,
          surface.width,
          surface.height,
          12
        );

        // Shaded sand inner basin
        this.courseGraphics.fillStyle(COLOR_SAND_DEEP, 0.45);
        this.courseGraphics.fillRoundedRect(
          surface.x + 4,
          surface.y + 4,
          surface.width - 8,
          surface.height - 8,
          8
        );

        // Raked Sand Ripple Lines
        this.courseGraphics.lineStyle(1, COLOR_SAND_GRAIN, 0.35);
        for (let sy = surface.y + 12; sy < surface.y + surface.height - 8; sy += 12) {
          this.courseGraphics.beginPath();
          this.courseGraphics.moveTo(surface.x + 8, sy);
          this.courseGraphics.lineTo(surface.x + surface.width - 8, sy);
          this.courseGraphics.strokePath();
        }
      } else if (surface.type === "water") {
        // Water shore embankment
        this.courseGraphics.fillStyle(COLOR_WATER_SHORE, 1);
        this.courseGraphics.fillRoundedRect(
          surface.x - 3,
          surface.y - 3,
          surface.width + 6,
          surface.height + 6,
          12
        );

        // Deep blue lake water
        this.courseGraphics.fillStyle(COLOR_WATER_DEEP, 1);
        this.courseGraphics.fillRoundedRect(
          surface.x,
          surface.y,
          surface.width,
          surface.height,
          10
        );

        // Aqua mid-depth surface
        this.courseGraphics.fillStyle(COLOR_WATER_MID, 0.85);
        this.courseGraphics.fillRoundedRect(
          surface.x + 3,
          surface.y + 3,
          surface.width - 6,
          surface.height - 6,
          8
        );

        // Foam edge rim
        this.courseGraphics.lineStyle(1.5, COLOR_WATER_FOAM, 0.4);
        this.courseGraphics.strokeRoundedRect(
          surface.x + 1,
          surface.y + 1,
          surface.width - 2,
          surface.height - 2,
          9
        );
      }
    }

    // Course 3 Special: Fairway Bridge Planks across the water
    if (this.currentHoleIndex === 2) {
      const bridgeX = 140;
      const bridgeY = 270;
      const bridgeW = 100;
      const bridgeH = 110;

      // Bridge timber floor
      this.courseGraphics.fillStyle(0x78350f, 1);
      this.courseGraphics.fillRect(bridgeX, bridgeY, bridgeW, bridgeH);

      // Wood planks
      this.courseGraphics.lineStyle(1.5, 0x451a03, 0.8);
      for (let py = bridgeY + 10; py < bridgeY + bridgeH; py += 14) {
        this.courseGraphics.beginPath();
        this.courseGraphics.moveTo(bridgeX, py);
        this.courseGraphics.lineTo(bridgeX + bridgeW, py);
        this.courseGraphics.strokePath();
      }

      // Bridge side railings
      this.courseGraphics.fillStyle(0x92400e, 1);
      this.courseGraphics.fillRect(bridgeX - 4, bridgeY, 6, bridgeH);
      this.courseGraphics.fillRect(bridgeX + bridgeW - 2, bridgeY, 6, bridgeH);
      this.courseGraphics.lineStyle(1, 0xfde68a, 0.4);
      this.courseGraphics.strokeRect(bridgeX - 4, bridgeY, 6, bridgeH);
      this.courseGraphics.strokeRect(bridgeX + bridgeW - 2, bridgeY, 6, bridgeH);
    }

    // 4. Boundary Walls with 3D Timber Depth & Fasteners
    // Wall drop shadow
    this.courseGraphics.lineStyle(9, COLOR_WALL_SHADOW, 0.35);
    for (const wall of course.walls) {
      this.courseGraphics.beginPath();
      this.courseGraphics.moveTo(wall.p1.x + 2, wall.p1.y + 3);
      this.courseGraphics.lineTo(wall.p2.x + 2, wall.p2.y + 3);
      this.courseGraphics.strokePath();
    }

    // Deep timber base
    this.courseGraphics.lineStyle(7.5, COLOR_WALL_WOOD_BASE, 1);
    for (const wall of course.walls) {
      this.courseGraphics.beginPath();
      this.courseGraphics.moveTo(wall.p1.x, wall.p1.y);
      this.courseGraphics.lineTo(wall.p2.x, wall.p2.y);
      this.courseGraphics.strokePath();
    }

    // Polished wood top rail
    this.courseGraphics.lineStyle(4, COLOR_WALL_WOOD_TOP, 1);
    for (const wall of course.walls) {
      this.courseGraphics.beginPath();
      this.courseGraphics.moveTo(wall.p1.x, wall.p1.y);
      this.courseGraphics.lineTo(wall.p2.x, wall.p2.y);
      this.courseGraphics.strokePath();
    }

    // Subtle edge highlight
    this.courseGraphics.lineStyle(1.2, COLOR_WALL_WOOD_RAIL, 0.85);
    for (const wall of course.walls) {
      this.courseGraphics.beginPath();
      this.courseGraphics.moveTo(wall.p1.x, wall.p1.y);
      this.courseGraphics.lineTo(wall.p2.x, wall.p2.y);
      this.courseGraphics.strokePath();
    }

    // Metal bracket corner fasteners
    for (const wall of course.walls) {
      this.courseGraphics.fillStyle(COLOR_WALL_METAL_CORNER, 0.9);
      this.courseGraphics.fillCircle(wall.p1.x, wall.p1.y, 2.5);
      this.courseGraphics.fillCircle(wall.p2.x, wall.p2.y, 2.5);
    }

    // 5. Arcade Bumpers with Metallic Chrome Rims & Pulsing Rings
    for (const b of course.bumpers) {
      const isAmber = b.id === "b2";
      const mainColor = isAmber ? COLOR_BUMPER_AMBER : COLOR_BUMPER_ORANGE;
      const ringColor = isAmber ? COLOR_BUMPER_CYAN : COLOR_BUMPER_GLOW;

      // Outer glow aura
      this.courseGraphics.fillStyle(ringColor, 0.3);
      this.courseGraphics.fillCircle(b.x, b.y, b.radius + 5);

      // Chrome rim
      this.courseGraphics.fillStyle(COLOR_BUMPER_CHROME, 1);
      this.courseGraphics.fillCircle(b.x, b.y, b.radius + 1.5);

      // Core bumper surface
      this.courseGraphics.fillStyle(mainColor, 1);
      this.courseGraphics.fillCircle(b.x, b.y, b.radius);

      // Inner neon ring
      this.courseGraphics.lineStyle(2, 0xffffff, 0.85);
      this.courseGraphics.strokeCircle(b.x, b.y, b.radius * 0.65);

      // Center chrome jewel
      this.courseGraphics.fillStyle(0xffffff, 0.95);
      this.courseGraphics.fillCircle(
        b.x - b.radius * 0.25,
        b.y - b.radius * 0.25,
        b.radius * 0.28
      );
    }

    // 6. Realistic 3D Golf Cup & Flagstick
    // Ground cup shadow
    this.courseGraphics.fillStyle(COLOR_CUP_SHADOW, 0.5);
    this.courseGraphics.fillCircle(hole.x, hole.y + 1.5, hole.radius + 1);

    // Deep black cylinder interior
    this.courseGraphics.fillStyle(COLOR_CUP_BOTTOM, 1);
    this.courseGraphics.fillCircle(hole.x, hole.y, hole.radius);

    // White metal cup rim
    this.courseGraphics.lineStyle(1.8, COLOR_CUP_RIM, 0.95);
    this.courseGraphics.strokeCircle(hole.x, hole.y, hole.radius);

    // Inner pin socket
    this.courseGraphics.fillStyle(0x000000, 1);
    this.courseGraphics.fillCircle(hole.x, hole.y, 3.5);
  }

  public update(_time: number, delta: number): void {
    const course = COURSES[this.currentHoleIndex];
    this.animTimer += delta * 0.001;

    this.dynamicGraphics.clear();
    this.movingObstacleGraphics.clear();

    // 1. Animated Multilayer Water Undulations
    for (const surface of course.surfaces) {
      if (surface.type === "water") {
        const cx = surface.x + surface.width / 2;
        const cy = surface.y + surface.height / 2;
        const r1 = 14 + Math.sin(this.animTimer * 2.5) * 5;
        const r2 = 30 + Math.cos(this.animTimer * 2.0) * 7;

        this.dynamicGraphics.lineStyle(1.5, COLOR_WATER_SURFACE, 0.4);
        this.dynamicGraphics.strokeCircle(cx - 15, cy, r1);
        this.dynamicGraphics.lineStyle(1.2, COLOR_WATER_SURFACE, 0.25);
        this.dynamicGraphics.strokeCircle(cx + 15, cy, r2);
      }
    }

    // 2. Animated Flagstick & Fluttering Pennant
    const hole = course.hole;
    const poleHeight = 26;
    const waveOffset = Math.sin(this.animTimer * 6) * 3;

    // Pole cast shadow
    this.dynamicGraphics.lineStyle(2, COLOR_FLAG_POLE_SHADOW, 0.35);
    this.dynamicGraphics.beginPath();
    this.dynamicGraphics.moveTo(hole.x, hole.y);
    this.dynamicGraphics.lineTo(hole.x + 14, hole.y + 7);
    this.dynamicGraphics.strokePath();

    // White pole
    this.dynamicGraphics.lineStyle(2, COLOR_FLAG_POLE, 1);
    this.dynamicGraphics.beginPath();
    this.dynamicGraphics.moveTo(hole.x, hole.y);
    this.dynamicGraphics.lineTo(hole.x, hole.y - poleHeight);
    this.dynamicGraphics.strokePath();

    // Brass finial ball atop pole
    this.dynamicGraphics.fillStyle(0xfde047, 1);
    this.dynamicGraphics.fillCircle(hole.x, hole.y - poleHeight, 2.5);

    // Fluttering triangular golf flag
    this.dynamicGraphics.fillStyle(COLOR_FLAG_RED, 1);
    this.dynamicGraphics.fillTriangle(
      hole.x,
      hole.y - poleHeight,
      hole.x + 14 + waveOffset,
      hole.y - poleHeight + 7,
      hole.x,
      hole.y - poleHeight + 14
    );

    // 3. Moving Sweeper Obstacle (Course 3)
    for (const obs of course.movingObstacles) {
      const phase = (((this.animTimer * 1000) % obs.periodMs) / obs.periodMs) * 2 * Math.PI;
      const alpha = 0.5 + 0.5 * Math.sin(phase);
      const obsX = obs.startX + alpha * (obs.endX - obs.startX);
      const obsY = obs.startY + alpha * (obs.endY - obs.startY);

      // Sweeper arm drop shadow
      this.movingObstacleGraphics.fillStyle(0x000000, 0.3);
      this.movingObstacleGraphics.fillRoundedRect(
        obsX - obs.width / 2 + 3,
        obsY - obs.height / 2 + 4,
        obs.width,
        obs.height,
        5
      );

      // Metallic warning body
      this.movingObstacleGraphics.fillStyle(0xd97706, 1);
      this.movingObstacleGraphics.fillRoundedRect(
        obsX - obs.width / 2,
        obsY - obs.height / 2,
        obs.width,
        obs.height,
        5
      );
      this.movingObstacleGraphics.lineStyle(2, 0x78350f, 1);
      this.movingObstacleGraphics.strokeRoundedRect(
        obsX - obs.width / 2,
        obsY - obs.height / 2,
        obs.width,
        obs.height,
        5
      );

      // Diagonal hazard stripes
      this.movingObstacleGraphics.fillStyle(0xfef08a, 0.9);
      this.movingObstacleGraphics.fillRect(obsX - 10, obsY - obs.height / 2 + 2, 5, obs.height - 4);
      this.movingObstacleGraphics.fillRect(obsX + 4, obsY - obs.height / 2 + 2, 5, obs.height - 4);
    }

    // 4. Bumper Flash upon impact
    if (this.hitBumperId && this.bumperFlashTimer > 0) {
      this.bumperFlashTimer -= delta;
      const b = course.bumpers.find((item) => item.id === this.hitBumperId);
      if (b) {
        this.dynamicGraphics.fillStyle(0xffffff, 0.7);
        this.dynamicGraphics.fillCircle(b.x, b.y, b.radius + 6);
      }
      if (this.bumperFlashTimer <= 0) {
        this.hitBumperId = null;
      }
    }

    // 5. Render active aim guide & trajectory preview
    this.renderAimGuide();

    // 6. Advance pooled cosmetic FX
    this.juice?.update(_time, delta);
  }

  public setAimStep(step: AimStep): void {
    this.uiAimStep = step;
    if (step !== "aiming") {
      this.isCanvasDraggingAim = false;
    }
  }

  public setAimAngle(angleRad: number): void {
    this.uiAimAngle = normalizeAngleRad(angleRad);
  }

  public setPowerRatio(ratio: number): void {
    this.uiPowerRatio = clampPowerRatio(ratio);
  }

  public setPausedState(paused: boolean): void {
    this.isPaused = paused;
    if (paused) {
      this.isCanvasDraggingAim = false;
    }
  }

  public setLocalPlayerRole(role: MiniGolfPlayer | null): void {
    if (role) {
      this.localPlayerRole = role;
    }
  }

  public fireCurrentShot(overrideAngleRad?: number, overridePowerRatio?: number): boolean {
    if (!this.canLocalPlayerAim()) {
      return false;
    }
    const angle =
      overrideAngleRad !== undefined ? normalizeAngleRad(overrideAngleRad) : this.uiAimAngle;
    const ratio =
      overridePowerRatio !== undefined ? clampPowerRatio(overridePowerRatio) : this.uiPowerRatio;
    const { aim, power } = computeStrokeVector(angle, ratio);

    this.isCanvasDraggingAim = false;
    this.aimGraphics.clear();

    if (this.mode === "online") {
      this.callbacks.onShotIntent?.({ aim, power });
      return true;
    }

    this.executePlayerShot(this.currentPlayer, aim, power);
    return true;
  }

  private canLocalPlayerAim(): boolean {
    if (!this.holeState || this.isPaused || this.isShotInProgress || this.isMatchOver) {
      return false;
    }
    if (this.mode === "vs-bot" && this.currentPlayer === "blue") {
      return false;
    }
    if (this.mode === "online" && this.currentPlayer !== this.localPlayerRole) {
      return false;
    }
    const currentBall =
      this.currentPlayer === "orange"
        ? this.holeState.orange
        : this.holeState.blue;
    return !currentBall.finished;
  }

  private resetTurnAimToHole(): void {
    if (!this.holeState) return;
    const course = COURSES[this.currentHoleIndex];
    const currentBall =
      this.currentPlayer === "orange"
        ? this.holeState.orange
        : this.holeState.blue;

    this.uiAimStep = "aiming";
    this.uiPowerRatio = DEFAULT_POWER_RATIO;
    this.isCanvasDraggingAim = false;
    this.uiAimAngle = computeDefaultHoleAngle(
      currentBall.ballPosition.x,
      currentBall.ballPosition.y,
      course.hole.x,
      course.hole.y
    );

    this.callbacks.onTurnReady?.({
      player: this.currentPlayer,
      holeIndex: this.currentHoleIndex,
      ballPosition: { ...currentBall.ballPosition },
      holePosition: { x: course.hole.x, y: course.hole.y },
      strokes: currentBall.strokes,
    });
  }

  private handlePointerDown(pointer: Phaser.Input.Pointer): void {
    if (!this.canLocalPlayerAim() || this.uiAimStep !== "aiming") return;
    const rawEvent = pointer.event as PointerEvent | MouseEvent | undefined;
    if (
      rawEvent &&
      "pointerType" in rawEvent &&
      rawEvent.pointerType === "mouse" &&
      rawEvent.button !== 0
    ) {
      return;
    }
    if (pointer.x < 0 || pointer.x > GAME_WIDTH || pointer.y < 0 || pointer.y > GAME_HEIGHT) {
      return;
    }

    this.isCanvasDraggingAim = true;
    this.updateAimFromPointer(pointer, true);
  }

  private handlePointerMove(pointer: Phaser.Input.Pointer): void {
    if (!this.isCanvasDraggingAim || !pointer.isDown) return;
    if (!this.canLocalPlayerAim() || this.uiAimStep !== "aiming") {
      this.isCanvasDraggingAim = false;
      return;
    }
    this.updateAimFromPointer(pointer, false);
  }

  private handlePointerUp(): void {
    this.isCanvasDraggingAim = false;
  }

  private updateAimFromPointer(pointer: Phaser.Input.Pointer, emitHaptic: boolean): void {
    const currentBall =
      this.currentPlayer === "orange"
        ? this.holeState.orange
        : this.holeState.blue;
    const dist = Math.hypot(
      pointer.x - currentBall.ballPosition.x,
      pointer.y - currentBall.ballPosition.y
    );
    if (dist < 4) {
      return;
    }

    const nextAngle = computeAngleTowardPoint(
      currentBall.ballPosition.x,
      currentBall.ballPosition.y,
      pointer.x,
      pointer.y,
      this.uiAimAngle
    );
    if (emitHaptic) {
      haptics.tap();
    }
    if (Math.abs(nextAngle - this.uiAimAngle) > 1e-4) {
      this.uiAimAngle = nextAngle;
      this.callbacks.onAimAngleChange?.(nextAngle);
    }
  }

  private renderAimGuide(): void {
    this.aimGraphics.clear();

    let previewBallPos: Vector2 | null = null;
    let aimVec: Vector2 = { x: 0, y: -1 };
    let previewPower = 0.55;
    let isPowerStep = false;
    let maxGuidePoints = 14;

    if (this.isBotAiming && this.botAimPower >= 0.04) {
      previewBallPos = this.holeState.blue.ballPosition;
      aimVec = this.botAimVector;
      previewPower = this.botAimPower;
    } else if (this.canLocalPlayerAim()) {
      const currentBall =
        this.currentPlayer === "orange"
          ? this.holeState.orange
          : this.holeState.blue;
      previewBallPos = currentBall.ballPosition;
      aimVec = { x: Math.cos(this.uiAimAngle), y: Math.sin(this.uiAimAngle) };
      isPowerStep = this.uiAimStep === "power";
      previewPower = isPowerStep ? clampPowerRatio(this.uiPowerRatio) : 0.55;
      maxGuidePoints = isPowerStep ? Math.max(4, Math.round(6 + previewPower * 18)) : 14;
    }

    if (!previewBallPos) return;

    const bx = previewBallPos.x;
    const by = previewBallPos.y;
    const course = COURSES[this.currentHoleIndex];

    const previewSim = simulateShot(
      course,
      { x: bx, y: by },
      aimVec,
      previewPower,
      Date.now()
    );

    const traj = previewSim.trajectory.slice(0, maxGuidePoints);
    const activePowerColor = isPowerStep ? getPowerBandHex(previewPower) : COLOR_AIM_DOT;
    const stemColor = isPowerStep ? activePowerColor : COLOR_AIM_LINE;
    const norm = vecNormalize(aimVec);
    const perpX = -norm.y;
    const perpY = norm.x;

    // 1. Render crisp dotted trajectory ray & first wall bounce
    let hasBounced = false;
    for (let i = 1; i < traj.length; i++) {
      const pt = traj[i];
      const prev = traj[i - 1];

      const dot = (pt.vx ?? 0) * (prev.vx ?? 0) + (pt.vy ?? 0) * (prev.vy ?? 0);
      if (dot < 0) hasBounced = true;

      const dotColor = hasBounced ? COLOR_AIM_PREVIEW_REBOUND : activePowerColor;
      const alpha = 0.9 - (i / traj.length) * 0.54;
      const radius = (isPowerStep ? 2.6 : 2.3) - (i / traj.length) * 0.85;

      this.aimGraphics.lineStyle(isPowerStep ? 1.8 : 1.4, dotColor, alpha * 0.45);
      this.aimGraphics.lineBetween(prev.x, prev.y, pt.x, pt.y);

      this.aimGraphics.fillStyle(dotColor, alpha);
      this.aimGraphics.fillCircle(pt.x, pt.y, Math.max(1.2, radius));
    }

    // 2. Crisp directional stem & arrow tip from active ball
    const stemStartDist = BALL_RADIUS + 3;
    const launchDist = isPowerStep ? 18 + previewPower * 28 : 30;
    const stemStartX = bx + norm.x * stemStartDist;
    const stemStartY = by + norm.y * stemStartDist;
    const arrowX = bx + norm.x * launchDist;
    const arrowY = by + norm.y * launchDist;

    this.aimGraphics.lineStyle(isPowerStep ? 2.4 : 1.8, stemColor, 0.95);
    this.aimGraphics.lineBetween(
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
      this.aimGraphics.lineStyle(2, stemColor, 0.85);
      this.aimGraphics.lineBetween(
        tickX - perpX * 4.5,
        tickY - perpY * 4.5,
        tickX + perpX * 4.5,
        tickY + perpY * 4.5
      );
    }

    this.aimGraphics.fillStyle(stemColor, 0.98);
    this.aimGraphics.fillTriangle(
      arrowX,
      arrowY,
      arrowX - norm.x * 7 + perpX * 4,
      arrowY - norm.y * 7 + perpY * 4,
      arrowX - norm.x * 7 - perpX * 4,
      arrowY - norm.y * 7 - perpY * 4
    );
  }

  public executePlayerShot(
    player: MiniGolfPlayer,
    aim: Vector2,
    power: number
  ): void {
    if (this.isShotInProgress) return;
    this.isShotInProgress = true;
    this.isCanvasDraggingAim = false;
    this.callbacks.onShotMotionChange?.(true);

    const course = COURSES[this.currentHoleIndex];
    const playerHole = this.holeState[player];
    const isFirstStroke = playerHole.strokes === 0;

    // Trigger swing swoosh & ball strike sound
    this.callbacks.onAudioPlay?.("swing");
    this.callbacks.onAudioPlay?.("hit");

    const sim = simulateShot(course, playerHole.ballPosition, aim, power, Date.now());

    this.animateShot(player, sim, () => {
      playerHole.strokes += 1;

      if (sim.waterHazard) {
        playerHole.strokes += 1; // +1 penalty stroke
        playerHole.ballPosition = { ...playerHole.lastSafePosition };
        this.showWaterHazardBanner();
        this.callbacks.onAudioPlay?.("water");
      } else {
        playerHole.ballPosition = { ...sim.finalPosition };
        playerHole.lastSafePosition = { ...sim.finalPosition };
      }

      if (sim.sunk) {
        playerHole.finished = true;
        this.callbacks.onAudioPlay?.("sink");
      } else if (playerHole.strokes >= MAX_STROKES_PER_HOLE) {
        playerHole.finished = true;
      }

      this.callbacks.onScoreUpdate?.(this.holeScores);
      this.callbacks.onHoleStrokesChange?.({
        orange: this.holeState.orange.strokes,
        blue: this.holeState.blue.strokes,
      });

      const otherPlayer: MiniGolfPlayer = player === "orange" ? "blue" : "orange";
      const otherHole = this.holeState[otherPlayer];

      if (playerHole.finished && otherHole.finished) {
        // Record hole completion
        this.callbacks.onAudioPlay?.("holeComplete");
        this.holeScores.orange.push(this.holeState.orange.strokes);
        this.holeScores.blue.push(this.holeState.blue.strokes);
        this.callbacks.onScoreUpdate?.(this.holeScores);
      this.callbacks.onHoleStrokesChange?.({
        orange: this.holeState.orange.strokes,
        blue: this.holeState.blue.strokes,
      });

        if (this.currentHoleIndex < COURSES.length - 1) {
          // Transition to next hole
          const nextHoleTimer = this.time.delayedCall(1300, () => {
            this.callbacks.onAudioPlay?.("scorecard");
            const nextHoleIndex = this.currentHoleIndex + 1;
            this.currentPlayer = nextHoleIndex % 2 === 0 ? "orange" : "blue";
            this.initHole(nextHoleIndex);
            this.isShotInProgress = false;
            this.callbacks.onShotMotionChange?.(false);
            this.resetTurnAimToHole();
            this.callbacks.onTurnChange?.(this.currentPlayer);
            this.checkBotTurn();
          });
          this.auxiliaryTimers.push(nextHoleTimer);
        } else {
          // Match Complete!
          this.isMatchOver = true;
          const matchOverTimer = this.time.delayedCall(1100, () => {
            this.callbacks.onShotMotionChange?.(false);
            const orangeTotal = this.holeScores.orange.reduce((a, b) => a + b, 0);
            const blueTotal = this.holeScores.blue.reduce((a, b) => a + b, 0);
            let winner: MiniGolfPlayer | "draw" = "draw";
            if (orangeTotal < blueTotal) winner = "orange";
            else if (blueTotal < orangeTotal) winner = "blue";

            this.callbacks.onGameOver?.({
              winner,
              scores: this.holeScores,
              totalOrange: orangeTotal,
              totalBlue: blueTotal,
            });
          });
          this.auxiliaryTimers.push(matchOverTimer);
        }
      } else {
        // Hole continues
        if (!otherHole.finished) {
          this.currentPlayer = otherPlayer;
        } else {
          this.currentPlayer = player;
        }
        this.isShotInProgress = false;
        this.callbacks.onShotMotionChange?.(false);
        this.resetTurnAimToHole();
        this.callbacks.onTurnChange?.(this.currentPlayer);
        this.checkBotTurn();
      }
    }, isFirstStroke ? "HOLE IN ONE!" : "SUNK!");
  }

  private animateShot(
    player: MiniGolfPlayer,
    sim: SimulationResult,
    onComplete: () => void,
    sinkLabel = "SUNK!"
  ): void {
    this.clearShotTimers();
    const ballContainer =
      player === "orange" ? this.orangeBallContainer : this.blueBallContainer;
    const trailId = player === "orange" ? "mg-orange" : "mg-blue";
    const ballColor = player === "orange" ? COLOR_ORANGE_BALL : COLOR_BLUE_BALL;
    const course = COURSES[this.currentHoleIndex];

    const traj = sim.trajectory;
    if (traj.length <= 1) {
      ballContainer.setPosition(sim.finalPosition.x, sim.finalPosition.y);
      this.juice?.clearTrail(trailId);
      onComplete();
      return;
    }

    let currentIndex = 0;

    // Schedule audio, sparks & haptics along trajectory
    for (const ev of sim.events) {
      if (ev.type === "wall_bounce") {
        const bounceTimer = this.time.delayedCall(ev.step * (1000 / 120), () => {
          this.callbacks.onAudioPlay?.("bounce");
          this.juice?.spawnSparks(ev.x, ev.y, 0xfef3c7, 8, {
            minSpeed: 45,
            maxSpeed: 130,
            lifeMs: 240,
            shape: "spark",
          });
          this.juice?.microShake(2.0, 65);
          haptics.place();
        });
        this.scheduledShotTimers.push(bounceTimer);
      } else if (ev.type === "bumper_hit") {
        const bumperTimer = this.time.delayedCall(ev.step * (1000 / 120), () => {
          this.callbacks.onAudioPlay?.("bumper");
          this.hitBumperId = ((ev.extra as Record<string, unknown> | undefined)?.bumperId as string) ?? null;
          this.bumperFlashTimer = 160;
          this.juice?.spawnSparks(ev.x, ev.y, 0x38bdf8, 12, {
            minSpeed: 70,
            maxSpeed: 185,
            lifeMs: 280,
            shape: "shard",
          });
          this.juice?.microShake(3.0, 90);
          haptics.impact();
        });
        this.scheduledShotTimers.push(bumperTimer);
      }
    }

    const timer = this.time.addEvent({
      delay: 1000 / 40, // 40Hz trajectory playback
      repeat: traj.length - 1,
      callback: () => {
        if (currentIndex < traj.length) {
          const pt = traj[currentIndex];
          ballContainer.setPosition(pt.x, pt.y);
          this.juice?.updateTrail(trailId, pt.x, pt.y, ballColor, 12, BALL_RADIUS * 0.85, 280);

          if (currentIndex % 3 === 0) {
            for (const surface of course.surfaces) {
              if (
                surface.type === "sand" &&
                pt.x >= surface.x &&
                pt.x <= surface.x + surface.width &&
                pt.y >= surface.y &&
                pt.y <= surface.y + surface.height
              ) {
                this.juice?.spawnSparks(pt.x, pt.y, 0xfbbf24, 2, {
                  minSpeed: 14,
                  maxSpeed: 44,
                  minSize: 1.5,
                  maxSize: 3,
                  lifeMs: 220,
                  shape: "square",
                });
                break;
              }
            }
          }
          currentIndex++;
        }

        if (currentIndex >= traj.length) {
          timer.remove();
          this.activeShotTimer = null;
          this.juice?.clearTrail(trailId);

          if (sim.waterHazard) {
            this.juice?.spawnSparks(sim.finalPosition.x, sim.finalPosition.y, 0x38bdf8, 12, {
              minSpeed: 55,
              maxSpeed: 165,
              lifeMs: 320,
              shape: "spark",
            });
            this.juice?.spawnSparks(sim.finalPosition.x, sim.finalPosition.y, 0xe0f2fe, 6, {
              minSpeed: 45,
              maxSpeed: 120,
              lifeMs: 260,
              shape: "shard",
            });
            this.juice?.microShake(3.0, 100);
            haptics.error();
          }

          if (sim.sunk) {
            const holeX = course.hole.x;
            const holeY = course.hole.y;
            this.juice?.spawnSparks(holeX, holeY, 0xfbbf24, 18, {
              minSpeed: 80,
              maxSpeed: 220,
              lifeMs: 420,
              shape: "shard",
            });
            this.juice?.spawnSparks(holeX, holeY, ballColor, 10, {
              minSpeed: 60,
              maxSpeed: 165,
              lifeMs: 340,
              shape: "spark",
            });
            this.juice?.spawnFloatingText(holeX, holeY - 14, sinkLabel, "#fbbf24", {
              fontSize: "14px",
              risePx: 32,
              durationMs: 900,
            });
            this.juice?.microShake(3.2, 110);
            haptics.win();

            // Sinking spiral into hole center
            const sinkTween = this.tweens.add({
              targets: ballContainer,
              scale: 0.1,
              alpha: 0,
              duration: 350,
              ease: "Cubic.easeIn",
              onComplete: () => {
                onComplete();
              },
            });
            this.ballSinkTweens.push(sinkTween);
          } else {
            ballContainer.setPosition(sim.finalPosition.x, sim.finalPosition.y);
            onComplete();
          }
        }
      },
    });
    this.activeShotTimer = timer;
  }

  private checkBotTurn(): void {
    if (this.mode !== "vs-bot" || this.currentPlayer !== "blue" || this.isShotInProgress) {
      return;
    }

    const botHole = this.holeState.blue;
    if (botHole.finished) return;

    const course = COURSES[this.currentHoleIndex];

    // Realistic human hesitation before aiming
    const aimDelayTimer = this.time.delayedCall(650, () => {
      if (this.currentPlayer !== "blue" || this.isShotInProgress) return;

      const decision = MiniGolfBotController.calculateShot(
        course,
        botHole.ballPosition,
        this.botDifficulty
      );

      // Brief aim preview display for bot
      this.isBotAiming = true;
      this.botAimVector = decision.aim;
      this.botAimPower = decision.power;

      const fireTimer = this.time.delayedCall(550, () => {
        this.isBotAiming = false;
        this.aimGraphics.clear();
        this.executePlayerShot("blue", decision.aim, decision.power);
      });
      this.auxiliaryTimers.push(fireTimer);
    });
    this.auxiliaryTimers.push(aimDelayTimer);
  }

  private showWaterHazardBanner(): void {
    const banner = this.add
      .text(GAME_WIDTH / 2, GAME_HEIGHT / 2 - 25, "WATER HAZARD! +1 PENALTY", {
        fontSize: "13px",
        fontStyle: "bold",
        color: "#ffffff",
        backgroundColor: "#0369a1",
        padding: { x: 12, y: 6 },
      })
      .setOrigin(0.5)
      .setDepth(50);

    this.tweens.add({
      targets: banner,
      y: GAME_HEIGHT / 2 - 55,
      alpha: 0,
      duration: 1600,
      ease: "Cubic.easeOut",
      onComplete: () => {
        banner.destroy();
      },
    });
  }

  public playAuthoritativeShot(
    player: MiniGolfPlayer,
    trajectory: TrajectoryPoint[],
    events: PhysicsEvent[],
    finalPosition: Vector2,
    sunk: boolean,
    waterHazard: boolean,
    onComplete?: () => void
  ): void {
    this.isShotInProgress = true;
    this.isCanvasDraggingAim = false;
    this.callbacks.onShotMotionChange?.(true);
    this.callbacks.onAudioPlay?.("swing");
    this.callbacks.onAudioPlay?.("hit");

    const sim: SimulationResult = {
      trajectory,
      events,
      finalPosition,
      sunk,
      waterHazard,
      settled: true,
      totalSteps: trajectory.length,
    };

    this.animateShot(player, sim, () => {
      this.isShotInProgress = false;

      if (this.pendingAuthoritativeSync) {
        const pending = this.pendingAuthoritativeSync;
        this.pendingAuthoritativeSync = null;
        this.applyAuthoritativeSyncNow(
          pending.holeIndex,
          pending.currentPlayer,
          pending.orangePos,
          pending.bluePos,
          pending.orangeFinished,
          pending.blueFinished,
          pending.turnSignature
        );
      } else {
        this.orangeBallContainer.setPosition(
          this.holeState.orange.ballPosition.x,
          this.holeState.orange.ballPosition.y
        );
        this.orangeBallContainer.setScale(1);
        this.orangeBallContainer.setAlpha(this.holeState.orange.finished ? 0 : 1);

        this.blueBallContainer.setPosition(
          this.holeState.blue.ballPosition.x,
          this.holeState.blue.ballPosition.y
        );
        this.blueBallContainer.setScale(1);
        this.blueBallContainer.setAlpha(this.holeState.blue.finished ? 0 : 1);
        this.resetTurnAimToHole();
      }

      if (waterHazard) {
        this.showWaterHazardBanner();
        this.callbacks.onAudioPlay?.("water");
      }
      if (sunk) {
        this.callbacks.onAudioPlay?.("sink");
      }
      this.callbacks.onShotMotionChange?.(false);
      onComplete?.();
    });
  }

  public syncAuthoritativeState(
    holeIndex: number,
    currentPlayer: MiniGolfPlayer,
    orangePos: Vector2,
    bluePos: Vector2,
    orangeFinished: boolean,
    blueFinished: boolean,
    turnSignature?: string
  ): void {
    if (this.isShotInProgress) {
      this.pendingAuthoritativeSync = {
        holeIndex,
        currentPlayer,
        orangePos: { ...orangePos },
        bluePos: { ...bluePos },
        orangeFinished,
        blueFinished,
        turnSignature,
      };
      return;
    }

    this.applyAuthoritativeSyncNow(
      holeIndex,
      currentPlayer,
      orangePos,
      bluePos,
      orangeFinished,
      blueFinished,
      turnSignature
    );
  }

  private applyAuthoritativeSyncNow(
    holeIndex: number,
    currentPlayer: MiniGolfPlayer,
    orangePos: Vector2,
    bluePos: Vector2,
    orangeFinished: boolean,
    blueFinished: boolean,
    turnSignature?: string
  ): void {
    if (this.currentHoleIndex !== holeIndex) {
      this.initHole(holeIndex);
    }

    this.currentPlayer = currentPlayer;
    this.holeState.orange.ballPosition = { ...orangePos };
    this.holeState.orange.finished = orangeFinished;
    this.holeState.blue.ballPosition = { ...bluePos };
    this.holeState.blue.finished = blueFinished;

    this.orangeBallContainer.setPosition(orangePos.x, orangePos.y);
    this.orangeBallContainer.setScale(1);
    this.orangeBallContainer.setAlpha(orangeFinished ? 0 : 1);
    this.blueBallContainer.setPosition(bluePos.x, bluePos.y);
    this.blueBallContainer.setScale(1);
    this.blueBallContainer.setAlpha(blueFinished ? 0 : 1);

    const resolvedKey =
      turnSignature ??
      `${holeIndex}:${currentPlayer}:${Math.round(orangePos.x)},${Math.round(orangePos.y)}:${Math.round(bluePos.x)},${Math.round(bluePos.y)}`;
    if (resolvedKey !== this.lastOnlineTurnKey) {
      this.lastOnlineTurnKey = resolvedKey;
      this.resetTurnAimToHole();
    }
  }

  public restartMatch(): void {
    this.clearShotTimers();
    this.clearAuxiliaryTimers();
    this.juice?.reset();
    this.currentHoleIndex = 0;
    this.startingPlayer = "orange";
    this.currentPlayer = "orange";
    this.isShotInProgress = false;
    this.isMatchOver = false;
    this.isPaused = false;
    this.isCanvasDraggingAim = false;
    this.isBotAiming = false;
    this.lastOnlineTurnKey = null;
    this.pendingAuthoritativeSync = null;
    this.holeScores = { orange: [], blue: [] };
    this.initHole(0);
    this.callbacks.onShotMotionChange?.(false);
    this.resetTurnAimToHole();
    this.callbacks.onTurnChange?.(this.currentPlayer);
    this.callbacks.onScoreUpdate?.(this.holeScores);
    this.checkBotTurn();
  }

  private clearShotTimers(): void {
    if (this.activeShotTimer) {
      this.activeShotTimer.remove();
      this.activeShotTimer = null;
    }
    for (const t of this.scheduledShotTimers) {
      t.remove();
    }
    this.scheduledShotTimers = [];
    for (const tw of this.ballSinkTweens) {
      tw.stop();
    }
    this.ballSinkTweens = [];
  }

  private clearAuxiliaryTimers(): void {
    for (const t of this.auxiliaryTimers) {
      t.remove();
    }
    this.auxiliaryTimers = [];
  }

  private shutdown(): void {
    this.clearShotTimers();
    this.clearAuxiliaryTimers();
    this.juice?.destroy();
    this.juice = null;
    this.input.off("pointerdown", this.handlePointerDown, this);
    this.input.off("pointermove", this.handlePointerMove, this);
    this.input.off("pointerup", this.handlePointerUp, this);
    this.input.off("pointerupoutside", this.handlePointerUp, this);
  }
}
