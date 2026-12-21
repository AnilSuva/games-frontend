import Phaser from "phaser";
import {
  GAME_WIDTH,
  GAME_HEIGHT,
  TABLE_MARGIN_X,
  TABLE_MARGIN_Y,
  TABLE_WIDTH,
  TABLE_HEIGHT,
  NET_Y,
  TOP_PADDLE_Y,
  BOTTOM_PADDLE_Y,
  PADDLE_FACE_RADIUS,
  HANDLE_WIDTH,
  HANDLE_HEIGHT,
  PADDLE_KEYBOARD_SPEED,
  BALL_RADIUS,
  WINNING_SCORE,
  SWIPE_SAMPLING_TIME,
  COLOR_ORANGE,
  COLOR_BLUE,
} from "../config/constants";
import {
  initProceduralBallTextures,
  renderBallGraphics,
  renderPaddleGraphics,
  renderTableCourt,
} from "./courtRenderer";
import type {
  Ball,
  BallSyncPayload,
  OnlineNetworkingCallbacks,
  Paddle,
  PingPongCallbacks,
  PingPongScore,
  SceneInitData,
} from "./types";
import type { PlatformPlayer } from "@/games/common/startingPlayer";
import { soundManager } from "@/platform/audio";
import { haptics } from "@/platform/haptics/haptics";
import { ArcadeJuiceController } from "@/games/arcade/common/arcadeJuice";
import { PingPongBotController } from "./botController";
import {
  DEFAULT_STRIKE_Z,
  STRIKE_COOLDOWN_MS,
  TABLE_BOTTOM,
  TABLE_LEFT,
  TABLE_RIGHT,
  TABLE_TOP,
  solveTableTennisShot,
  stepBallisticBall,
  sweptCircleSegmentHit,
} from "../logic/shotSolver";

export class PingPongScene extends Phaser.Scene {
  private callbacks!: PingPongCallbacks;
  private mode: "1v1" | "vs-bot" | "online" = "1v1";
  private difficulty: "easy" | "medium" | "hard" = "medium";
  private localPlayerRole: PlatformPlayer = "orange";
  private isHost: boolean = true;
  private onlineConfig: OnlineNetworkingCallbacks | null = null;

  // Paddles (Rackets)
  private orangePaddle!: Paddle;
  private bluePaddle!: Paddle;

  // Ball & Particle Systems
  private ball!: Ball;
  private trailEmitter!: Phaser.GameObjects.Particles.ParticleEmitter;
  private sparkEmitter!: Phaser.GameObjects.Particles.ParticleEmitter;
  private botController: PingPongBotController | null = null;
  private juice: ArcadeJuiceController | null = null;
  private rallyCount = 0;
  private currentSpinIntensity = 0;

  // Match state & Shot rules (Host = Orange, Guest = Blue)
  public hostScore: number = 0;
  public guestScore: number = 0;
  private scores: PingPongScore = { orange: 0, blue: 0, host: 0, guest: 0 };
  private isPaused = false;
  private isGameOver = false;
  private isServing = false;
  private lastHitBy: PlatformPlayer = "orange";
  private hasBouncedOnReceiverSide = false;
  private receiverBounceCount = 0;
  private serveDelayTimer: Phaser.Time.TimerEvent | null = null;

  // Strike cooldown tracking per player
  private lastHitTimeByPlayer: Record<PlatformPlayer, number> = {
    orange: -1000,
    blue: -1000,
  };

  // Networking state
  private lastSyncTime = 0;
  private lastBounceSyncTime = 0;
  private lastSentPointerX = 0;
  private lastPointerSendTime = 0;
  private opponentTargetX: number | null = null;

  // Touch & Pointer handling
  private activePointers = new Map<number, "orange" | "blue">();
  private onCanvasPointerDown?: (e: PointerEvent) => void;
  private onCanvasPointerMove?: (e: PointerEvent) => void;
  private onCanvasPointerUp?: (e: PointerEvent) => void;
  private onWindowPointerUp?: (e: PointerEvent) => void;
  private onWindowReset?: () => void;

  // Keyboard controls (Desktop)
  private cursors!: Phaser.Types.Input.Keyboard.CursorKeys;
  private keyA!: Phaser.Input.Keyboard.Key;
  private keyD!: Phaser.Input.Keyboard.Key;

  // Visual text overlay
  private statusText!: Phaser.GameObjects.Text;
  private isOnlineMatchStarted = true;
  private initialServePlayer: PlatformPlayer = "orange";
  private isSceneDestroyed = false;
  private scenePostRenderCallback?: () => void;

  public get isFlippedPerspective(): boolean {
    return this.mode === "online" && this.localPlayerRole === "blue";
  }

  constructor() {
    super({ key: "PingPongScene" });
  }

  preload() {
    soundManager.preloadPhaser(this, "dropBall");
  }

  init(data: SceneInitData) {
    this.callbacks = data.callbacks || {};
    this.mode = data.mode || "1v1";
    this.difficulty = data.difficulty || "medium";
    this.onlineConfig = data.online || null;
    this.localPlayerRole = data.online?.myRole || data.localPlayerRole || "orange";
    this.isHost =
      this.mode !== "online" ||
      (data.isHost ?? data.online?.isHost ?? (this.localPlayerRole === "orange"));
    this.initialServePlayer = data.startingPlayer || "orange";
    this.isOnlineMatchStarted = this.mode !== "online" || Boolean(data.autoStartOnline);

    this.hostScore = 0;
    this.guestScore = 0;
    this.scores = { orange: 0, blue: 0, host: 0, guest: 0 };
    this.rallyCount = 0;
    this.currentSpinIntensity = 0;
    this.juice?.reset();
    this.callbacks.onRallyChange?.(0);

    // Register React bridge callbacks into Phaser Game Registry
    if (data.onScoreChange) {
      this.registry.set("onScoreChange", data.onScoreChange);
    }
    if (data.onGameOver) {
      this.registry.set("onGameOver", data.onGameOver);
    }
    if (data.callbacks?.onScoreChange) {
      this.registry.set("onScoreChange", data.callbacks.onScoreChange);
    }
    if (data.callbacks?.onGameOver) {
      this.registry.set("onGameOver", data.callbacks.onGameOver);
    }

    this.isPaused = false;
    this.isGameOver = false;
    this.isServing = false;
    this.lastHitBy = "orange";
    this.hasBouncedOnReceiverSide = false;
    this.receiverBounceCount = 0;
    this.serveDelayTimer?.remove(false);
    this.serveDelayTimer = null;
    this.rallyCount = 0;
    this.currentSpinIntensity = 0;
    this.lastHitTimeByPlayer = { orange: -1000, blue: -1000 };

    this.lastSyncTime = 0;
    this.lastBounceSyncTime = 0;
    this.lastSentPointerX = 0;
    this.lastPointerSendTime = 0;
    this.opponentTargetX = null;

    this.botController =
      this.mode === "vs-bot"
        ? new PingPongBotController({ difficulty: this.difficulty })
        : null;

    this.activePointers.clear();
  }

  create() {
    // 1. Perspective normalization
    if (this.isFlippedPerspective) {
      this.cameras.main.setRotation(Math.PI);
    } else {
      this.cameras.main.setRotation(0);
    }

    // 2. Render court via courtRenderer
    renderTableCourt(this);
    initProceduralBallTextures(this);

    // 3. Create Circular Rackets with Drop Shadows
    this.orangePaddle = this.createPaddle("orange", BOTTOM_PADDLE_Y, COLOR_ORANGE);
    this.bluePaddle = this.createPaddle("blue", TOP_PADDLE_Y, COLOR_BLUE);

    // 4. Initialize Particle Systems & Juice Controller
    this.createParticleSystems();
    this.juice = new ArcadeJuiceController(this, { trailDepth: 23, sparkDepth: 33 });

    // 5. Create Ball & Drop Shadow
    this.createBall();

    // 6. Floating match status announcement text
    this.statusText = this.add
      .text(GAME_WIDTH / 2, NET_Y, "", {
        fontFamily: "Inter, Roboto, sans-serif",
        fontSize: "15px",
        color: "#ffffff",
        fontStyle: "bold",
        backgroundColor: "#1c1917f0",
        padding: { x: 14, y: 7 },
      })
      .setOrigin(0.5)
      .setAlpha(0)
      .setDepth(40);

    if (this.isFlippedPerspective) {
      this.statusText.setRotation(Math.PI);
    } else {
      this.statusText.setRotation(0);
    }

    // 7. Setup Desktop Keyboard
    if (this.input.keyboard) {
      this.cursors = this.input.keyboard.createCursorKeys();
      this.keyA = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.A);
      this.keyD = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.D);
    }

    // 8. Setup Standards-based Multi-Touch Pointer Listeners
    this.setupCanvasPointerListeners();
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, this.shutdown, this);
    this.events.once(Phaser.Scenes.Events.DESTROY, this.shutdown, this);

    // 9. Serve initial ball immediately in local/bot modes; wait for dual-device sync in online mode
    if (this.isHost && (this.mode !== "online" || this.isOnlineMatchStarted)) {
      this.serveBall(this.initialServePlayer);
    }

    // 10. Notify React host after first rendered frame
    this.isSceneDestroyed = false;
    this.scenePostRenderCallback = () => {
      if (this.isSceneDestroyed) return;
      this.callbacks.onSceneReady?.();
    };
    this.game.events.once(Phaser.Core.Events.POST_RENDER, this.scenePostRenderCallback);
  }

  /**
   * Creates the Comet Tail ParticleEmitter and Impact Spark ParticleEmitter
   */
  private createParticleSystems() {
    // 1. High-end Comet Tail Particle Emitter
    this.trailEmitter = this.add.particles(0, 0, "ball_trail_particle", {
      speed: { min: 4, max: 28 },
      scale: { start: 0.85, end: 0.05 },
      alpha: { start: 0.65, end: 0 },
      lifespan: { min: 180, max: 400 },
      blendMode: Phaser.BlendModes.ADD,
      emitting: false,
    });
    this.trailEmitter.setDepth(22);

    // 2. Fast-fading Impact Sparks Emitter
    this.sparkEmitter = this.add.particles(0, 0, "spark_particle", {
      speed: { min: 150, max: 360 },
      scale: { start: 0.7, end: 0 },
      alpha: { start: 1, end: 0 },
      lifespan: { min: 140, max: 280 },
      gravityY: 80,
      blendMode: Phaser.BlendModes.ADD,
      emitting: false,
    });
    this.sparkEmitter.setDepth(32);
  }

  /**
   * Creates a racket consisting of a circular paddle face (radius >= 35px)
   * with a protruding handle and semi-transparent drop shadow.
   */
  private createPaddle(player: PlatformPlayer, y: number, color: number): Paddle {
    const shadowGraphics = this.add.graphics().setDepth(18).setPosition(GAME_WIDTH / 2 + 6, y + 8);
    const graphics = this.add.graphics().setDepth(24).setPosition(GAME_WIDTH / 2, y);

    const paddle: Paddle = {
      player,
      x: GAME_WIDTH / 2,
      y,
      prevX: GAME_WIDTH / 2,
      prevY: y,
      vx: 0,
      vy: 0,
      faceRadius: PADDLE_FACE_RADIUS,
      handleWidth: HANDLE_WIDTH,
      handleHeight: HANDLE_HEIGHT,
      graphics,
      shadowGraphics,
      history: [],
    };
    renderPaddleGraphics(paddle, color);
    return paddle;
  }

  private createBall() {
    const shadowGraphics = this.add.graphics().setDepth(20);
    const graphics = this.add.graphics().setDepth(26);

    this.ball = {
      x: GAME_WIDTH / 2,
      y: NET_Y,
      vx: 0,
      vy: 0,
      vz: 0,
      spin: 0,
      spinAccelX: 0,
      z: 0,
      zHeight: 0,
      zPhase: "paddle_to_bounce",
      startY: NET_Y,
      targetBounceY: NET_Y + 110,
      targetPaddleY: BOTTOM_PADDLE_Y,
      trailLength: 0,
      active: false,
      isHardDirectHit: false,
      graphics,
      shadowGraphics,
    };
  }

  private serveBall(server: PlatformPlayer) {
    if (!this.isHost) return;

    this.isServing = true;
    this.lastHitTimeByPlayer = { orange: -1000, blue: -1000 };

    const isOrangeServer = server === "orange";
    const startX = GAME_WIDTH / 2 + (Math.random() - 0.5) * 36;
    const startY = isOrangeServer ? BOTTOM_PADDLE_Y - 42 : TOP_PADDLE_Y + 42;

    const shot = solveTableTennisShot({
      side: server,
      x0: startX,
      y0: startY,
      z0: DEFAULT_STRIKE_Z,
      swipeVx: 0,
      swipeVy: 0,
      targetXOverride: GAME_WIDTH / 2 + (Math.random() - 0.5) * 90,
      powerOverride: 0.42,
    });

    this.ball.x = startX;
    this.ball.y = startY;
    this.ball.vx = shot.vx;
    this.ball.vy = shot.vy;
    this.ball.vz = shot.vz;
    this.ball.z = DEFAULT_STRIKE_Z;
    this.ball.spinAccelX = shot.spinAccelX;
    this.ball.spin = shot.spinAccelX;
    this.ball.zHeight = Phaser.Math.Clamp(DEFAULT_STRIKE_Z / 75, 0, 1);
    this.ball.zPhase = "paddle_to_bounce";
    this.ball.startY = startY;
    this.ball.targetBounceY = isOrangeServer ? NET_Y - 95 : NET_Y + 95;
    this.ball.targetPaddleY = isOrangeServer ? TOP_PADDLE_Y : BOTTOM_PADDLE_Y;
    this.ball.trailLength = 0;
    this.ball.active = true;
    this.ball.isHardDirectHit = false;

    this.lastHitBy = server;
    this.hasBouncedOnReceiverSide = false;
    this.receiverBounceCount = 0;
    this.rallyCount = 0;
    this.currentSpinIntensity = 0;
    this.callbacks.onRallyChange?.(0);
    this.juice?.clearTrail("pp-ball");

    this.isServing = false;

    if (this.mode === "online" && this.isHost) {
      this.sendBallSyncImmediate();
    }
  }

  private triggerBounceRipple(x: number, y: number) {
    // Crisp table bounce chalk/spark burst (zero circular ring outline)
    this.juice?.spawnSparks(x, y, 0xffffff, 6, {
      minSpeed: 38,
      maxSpeed: 115,
      minSize: 1.6,
      maxSize: 3.0,
      lifeMs: 170,
      shape: "spark",
    });

    try {
      soundManager.play("dropBall");
    } catch {
      // Audio fallback
    }
  }

  private triggerImpactSparks(x: number, y: number, intensity: number) {
    const count = Math.round(Phaser.Math.Clamp(10 + intensity * 14, 8, 24));
    this.sparkEmitter.explode(count, x, y);
  }

  update(time: number, delta: number) {
    if (this.isPaused) return;
    this.juice?.update(time, delta);
    if (this.isGameOver) return;
    if (this.mode === "online" && !this.isOnlineMatchStarted) return;

    const dt = Math.min(delta / 1000, 0.05);

    // 1. Update Paddles
    this.updatePaddles(dt);

    // 2. Physics & Ball Update (Host or Local)
    if (this.isHost) {
      this.updateHostBallPhysics(dt);
    } else {
      this.updateGuestBallDeadReckoning(dt);
    }

    // 3. Render Visual Ball, Dynamic Drop Shadow & Spin-Reactive Trail
    this.renderBallVisuals();

    // 4. Host-Authoritative Sync Throttling (100ms / 10Hz)
    if (this.mode === "online" && this.isHost && this.ball.active) {
      const now = performance.now();
      if (now - this.lastSyncTime >= 100) {
        this.lastSyncTime = now;
        this.sendBallSyncImmediate();
      }
    }
  }

  private updatePaddles(dt: number) {
    const minX = TABLE_MARGIN_X + PADDLE_FACE_RADIUS;
    const maxX = TABLE_MARGIN_X + TABLE_WIDTH - PADDLE_FACE_RADIUS;

    // Save previous position for 2D velocity calculation
    this.orangePaddle.prevX = this.orangePaddle.x;
    this.orangePaddle.prevY = this.orangePaddle.y;
    this.bluePaddle.prevX = this.bluePaddle.x;
    this.bluePaddle.prevY = this.bluePaddle.y;

    // Desktop Keyboard Controls (Local 1v1 / vs-bot)
    if (this.cursors && this.input.keyboard) {
      if (this.mode === "1v1" || this.mode === "vs-bot") {
        if (this.cursors.left.isDown) {
          this.orangePaddle.x -= PADDLE_KEYBOARD_SPEED * dt;
        } else if (this.cursors.right.isDown) {
          this.orangePaddle.x += PADDLE_KEYBOARD_SPEED * dt;
        }
      }

      if (this.mode === "1v1" && this.keyA && this.keyD) {
        if (this.keyA.isDown) {
          this.bluePaddle.x -= PADDLE_KEYBOARD_SPEED * dt;
        } else if (this.keyD.isDown) {
          this.bluePaddle.x += PADDLE_KEYBOARD_SPEED * dt;
        }
      }
    }

    // Bot AI update in vs-bot mode
    if (this.mode === "vs-bot" && this.botController) {
      this.bluePaddle.x = this.botController.update(
        dt,
        this.ball.active ? this.ball : null,
        PADDLE_FACE_RADIUS * 2
      );
    }

    // Online opponent interpolation
    if (this.mode === "online" && this.opponentTargetX !== null) {
      const opponentPaddle = this.localPlayerRole === "orange" ? this.bluePaddle : this.orangePaddle;
      opponentPaddle.x = Phaser.Math.Linear(opponentPaddle.x, this.opponentTargetX, 0.4);
    }

    // Clamp paddle positions within table sidelines
    this.orangePaddle.x = Phaser.Math.Clamp(this.orangePaddle.x, minX, maxX);
    this.bluePaddle.x = Phaser.Math.Clamp(this.bluePaddle.x, minX, maxX);

    // Compute paddle velocity using 200ms sample window (secondiSuCuiFareIlSampling from base.apk)
    const now = performance.now();
    const sampleWindowMs = SWIPE_SAMPLING_TIME * 1000;

    this.updatePaddleVelocity(this.orangePaddle, now, sampleWindowMs, dt);
    this.updatePaddleVelocity(this.bluePaddle, now, sampleWindowMs, dt);

    // Render updated circular rackets with drop shadows
    renderPaddleGraphics(this.orangePaddle, COLOR_ORANGE);
    renderPaddleGraphics(this.bluePaddle, COLOR_BLUE);
  }

  private updatePaddleVelocity(
    paddle: Paddle,
    now: number,
    sampleWindowMs: number,
    dt: number
  ) {
    if (!paddle.history) paddle.history = [];
    paddle.history.push({ x: paddle.x, y: paddle.y, time: now });

    while (
      paddle.history.length > 2 &&
      now - paddle.history[0].time > sampleWindowMs
    ) {
      paddle.history.shift();
    }

    if (paddle.history.length >= 2) {
      const oldest = paddle.history[0];
      const elapsed = Math.max(0.016, (now - oldest.time) / 1000);
      paddle.vx = (paddle.x - oldest.x) / elapsed;
      paddle.vy = (paddle.y - oldest.y) / elapsed;
    } else {
      paddle.vx = (paddle.x - paddle.prevX) / dt;
      paddle.vy = (paddle.y - paddle.prevY) / dt;
    }
  }

  private updateHostBallPhysics(dt: number) {
    if (!this.ball.active) return;

    // 1. Ballistic step (parabolic Z arc + table bounce resolution)
    const stepRes = stepBallisticBall(this.ball, dt);
    this.ball.zHeight = Phaser.Math.Clamp(this.ball.z / 75, 0, 1);

    if (stepRes.bounced) {
      const isReceiverHalf =
        (this.lastHitBy === "orange" && stepRes.bounceY < NET_Y) ||
        (this.lastHitBy === "blue" && stepRes.bounceY > NET_Y);
      if (isReceiverHalf) {
        this.hasBouncedOnReceiverSide = true;
        this.receiverBounceCount += 1;
      }
      this.triggerBounceRipple(stepRes.bounceX, stepRes.bounceY);

      if (this.receiverBounceCount >= 2) {
        this.handlePointScored(this.lastHitBy);
        return;
      }
    }

    // 2. Authentic Paddle Deflection & Contact Resolution
    this.checkPaddleCollisions();

    // 3. Out of Bounds & Table Tennis Scoring Check
    if (this.ball.active) {
      this.checkOutOfBounds();
    }
  }

  /**
   * Authentic Paddle Collision Resolution:
   * Swept hitbox + shot solver deflection.
   */
  private checkPaddleCollisions() {
    // Orange Racket (Bottom) - Only hit when ball travels downward on Orange's half
    if (this.ball.vy > 0 && this.ball.y >= NET_Y + 20) {
      this.testPaddleCollision(this.orangePaddle, -1);
    }

    // Blue Racket (Top) - Only hit when ball travels upward on Blue's half
    if (this.ball.vy < 0 && this.ball.y <= NET_Y - 20) {
      this.testPaddleCollision(this.bluePaddle, 1);
    }
  }

  private testPaddleCollision(paddle: Paddle, newDirY: number) {
    const now = performance.now();
    if (now - this.lastHitTimeByPlayer[paddle.player] < STRIKE_COOLDOWN_MS) return;

    const sweep = sweptCircleSegmentHit(
      this.ball.x,
      this.ball.y,
      paddle.prevX,
      paddle.prevY,
      paddle.x,
      paddle.y,
      paddle.faceRadius + BALL_RADIUS
    );

    if (!sweep.hit) return;

    this.lastHitTimeByPlayer[paddle.player] = now;

    const relativeX = Phaser.Math.Clamp(
      (this.ball.x - paddle.x) / paddle.faceRadius,
      -1,
      1
    );
    const z0 = Math.max(8, this.ball.z);

    let shot;
    if (this.mode === "vs-bot" && paddle.player === "blue" && this.botController) {
      const botShot = this.botController.chooseShot(this.ball.x);
      shot = solveTableTennisShot({
        side: paddle.player,
        x0: this.ball.x,
        y0: this.ball.y,
        z0,
        swipeVx: paddle.vx,
        swipeVy: paddle.vy,
        paddleOffsetX: relativeX,
        targetXOverride: botShot.targetX,
        powerOverride: botShot.powerRatio,
      });
    } else {
      shot = solveTableTennisShot({
        side: paddle.player,
        x0: this.ball.x,
        y0: this.ball.y,
        z0,
        swipeVx: paddle.vx,
        swipeVy: paddle.vy,
        paddleOffsetX: relativeX,
      });
    }

    this.ball.vx = shot.vx;
    this.ball.vy = shot.vy;
    this.ball.vz = shot.vz;
    this.ball.z = z0;
    this.ball.spinAccelX = shot.spinAccelX;
    this.ball.spin = shot.spinAccelX;
    this.ball.zHeight = Phaser.Math.Clamp(z0 / 75, 0, 1);

    const isForwardSmash = shot.powerRatio >= 0.65;
    if (isForwardSmash) {
      this.juice?.microShake(3.6, 95);
      this.triggerImpactSparks(this.ball.x, this.ball.y, 0.9);
    } else if (shot.powerRatio >= 0.4) {
      this.juice?.microShake(2.0, 75);
      this.triggerImpactSparks(this.ball.x, this.ball.y, 0.4);
    }

    // Cosmetic spin intensity, racket recoil, directional shards & rally tracker
    this.currentSpinIntensity = Phaser.Math.Clamp(Math.abs(paddle.vx) / 380, 0, 1);
    this.rallyCount += 1;
    this.callbacks.onRallyChange?.(this.rallyCount);

    const paddleColor = paddle.player === "orange" ? COLOR_ORANGE : COLOR_BLUE;
    this.juice?.punchScale(paddle.graphics, 1.12, 0.84, 120);
    this.juice?.punchScale(paddle.shadowGraphics, 1.12, 0.84, 120);
    this.juice?.spawnSparks(
      this.ball.x,
      this.ball.y,
      isForwardSmash ? 0xfef08a : paddleColor,
      isForwardSmash ? 10 : 6,
      {
        angleRad: newDirY > 0 ? Math.PI / 2 : -Math.PI / 2,
        spreadRad: Math.PI * 0.8,
        minSpeed: 85,
        maxSpeed: isForwardSmash ? 270 : 180,
        minSize: 2,
        maxSize: 4,
        lifeMs: 220,
        shape: "shard",
      }
    );
    if (this.rallyCount >= 4 && this.rallyCount % 4 === 0) {
      this.juice?.spawnFloatingText(this.ball.x, this.ball.y, `${this.rallyCount}× RALLY!`, 0xfbbf24);
    }
    haptics.place();

    // Play hit audio
    try {
      soundManager.play("dropBall");
    } catch {
      // Audio fallback
    }

    // Reset shot state
    this.lastHitBy = paddle.player;
    this.hasBouncedOnReceiverSide = false;
    this.receiverBounceCount = 0;
    this.ball.zPhase = "paddle_to_bounce";
    this.ball.startY = paddle.y;
    this.ball.targetBounceY = newDirY < 0 ? NET_Y - 95 : NET_Y + 95;
    this.ball.targetPaddleY = newDirY < 0 ? TOP_PADDLE_Y : BOTTOM_PADDLE_Y;

    // Immediate bounce sync packet on Host
    if (this.mode === "online" && this.isHost) {
      const now2 = performance.now();
      if (now2 - this.lastBounceSyncTime >= 50) {
        this.lastBounceSyncTime = now2;
        this.sendBallSyncImmediate();
      }
    }
  }

  /**
   * Out of Bounds & Table Tennis Scoring:
   * - If the ball already bounced on receiver's half, receiver failed to return -> hitter scores!
   * - If the ball did NOT bounce on receiver's half, hitter hit it out -> receiver scores!
   */
  private checkOutOfBounds() {
    const isOutLeft = this.ball.x < TABLE_LEFT - 10;
    const isOutRight = this.ball.x > TABLE_RIGHT + 10;
    const isOutTop = this.ball.y < TABLE_TOP - 22;
    const isOutBottom = this.ball.y > TABLE_BOTTOM + 22;

    if (isOutLeft || isOutRight || isOutTop || isOutBottom) {
      const receiver: PlatformPlayer = this.lastHitBy === "orange" ? "blue" : "orange";
      const scorer = this.hasBouncedOnReceiverSide ? this.lastHitBy : receiver;
      this.handlePointScored(scorer);
    }
  }

  private handlePointScored(scorer: PlatformPlayer) {
    if (this.isGameOver) return;

    const goalX = Phaser.Math.Clamp(this.ball.x, TABLE_LEFT + 14, TABLE_RIGHT - 14);
    const goalY = scorer === "orange" ? TABLE_TOP : TABLE_BOTTOM;
    this.ball.active = false;
    this.juice?.clearTrail("pp-ball");
    this.rallyCount = 0;
    this.currentSpinIntensity = 0;
    this.callbacks.onRallyChange?.(0);

    this.juice?.spawnSparks(goalX, goalY, scorer === "orange" ? COLOR_ORANGE : COLOR_BLUE, 18, {
      angleRad: scorer === "orange" ? Math.PI / 2 : -Math.PI / 2,
      spreadRad: Math.PI * 0.9,
      minSpeed: 110,
      maxSpeed: 290,
      minSize: 2.4,
      maxSize: 4.8,
      lifeMs: 320,
      shape: "shard",
    });
    this.juice?.microShake(4.5, 140);
    haptics.impact();

    if (scorer === "orange") {
      this.hostScore += 1;
    } else {
      this.guestScore += 1;
    }
    this.scores.orange = this.hostScore;
    this.scores.blue = this.guestScore;
    this.scores.host = this.hostScore;
    this.scores.guest = this.guestScore;

    const registryScoreChange = this.registry.get("onScoreChange") as
      | ((hostScore: number, guestScore: number) => void)
      | undefined;
    if (typeof registryScoreChange === "function") {
      registryScoreChange(this.hostScore, this.guestScore);
    }
    this.callbacks.onScoreChange?.(this.hostScore, this.guestScore);
    this.callbacks.onScoresChange?.(this.scores);
    this.callbacks.onScoreUpdate?.(this.hostScore);

    if (this.mode === "online" && this.isHost) {
      this.onlineConfig?.sendGameEvent?.("score_update", {
        scores: this.scores,
        scorer,
      });
    }

    if (this.hostScore >= WINNING_SCORE || this.guestScore >= WINNING_SCORE) {
      const winner: PlatformPlayer = this.hostScore >= WINNING_SCORE ? "orange" : "blue";
      haptics.win();
      this.handleMatchWon(winner);
      return;
    }

    this.showFloatingNotice(
      `Point ${scorer === "orange" ? "Orange" : "Blue"}! • ${this.hostScore} - ${this.guestScore}`
    );

    this.serveDelayTimer?.remove(false);
    this.serveDelayTimer = this.time.delayedCall(1100, () => {
      this.serveDelayTimer = null;
      if (!this.isGameOver) {
        this.serveBall(scorer === "orange" ? "blue" : "orange");
      }
    });
  }

  private handleMatchWon(winner: PlatformPlayer) {
    this.isGameOver = true;
    this.ball.active = false;
    this.serveDelayTimer?.remove(false);
    this.serveDelayTimer = null;

    this.showFloatingNotice(
      `Match Point! ${winner === "orange" ? "Orange" : "Blue"} Wins ${this.hostScore} - ${this.guestScore}`
    );

    if (this.mode === "online" && this.isHost) {
      this.onlineConfig?.sendGameEvent?.("game_over", {
        winner,
        scores: this.scores,
      });
    }

    const finalResult = {
      winner,
      score: winner === "orange" ? this.hostScore : this.guestScore,
    };

    const registryGameOver = this.registry.get("onGameOver") as
      | ((result: { winner: PlatformPlayer; score: number }) => void)
      | undefined;
    if (typeof registryGameOver === "function") {
      registryGameOver(finalResult);
    }
    this.callbacks.onGameOver?.(finalResult);
    this.callbacks.onLifecycleChange?.("finished");
  }

  private updateGuestBallDeadReckoning(dt: number) {
    if (!this.ball.active) return;

    const stepRes = stepBallisticBall(this.ball, dt);
    this.ball.zHeight = Phaser.Math.Clamp(this.ball.z / 75, 0, 1);

    if (this.ball.targetX !== undefined && this.ball.targetY !== undefined) {
      this.ball.x = Phaser.Math.Linear(this.ball.x, this.ball.targetX, 0.25);
      this.ball.y = Phaser.Math.Linear(this.ball.y, this.ball.targetY, 0.25);
    }

    if (stepRes.bounced) {
      this.triggerBounceRipple(stepRes.bounceX, stepRes.bounceY);
    }
  }

  private renderBallVisuals() {
    renderBallGraphics(
      this.ball,
      this.trailEmitter,
      this.juice,
      this.currentSpinIntensity,
      this.lastHitBy
    );
  }

  private setupCanvasPointerListeners() {
    this.removeCanvasPointerListeners();

    const canvas = this.game.canvas;
    if (!canvas) return;

    canvas.style.touchAction = "none";

    this.onCanvasPointerDown = (e: PointerEvent) => this.handleNativePointerDown(e);
    this.onCanvasPointerMove = (e: PointerEvent) => this.handleNativePointerMove(e);
    this.onCanvasPointerUp = (e: PointerEvent) => this.handleNativePointerUp(e);

    canvas.addEventListener("pointerdown", this.onCanvasPointerDown, { passive: false });
    canvas.addEventListener("pointermove", this.onCanvasPointerMove, { passive: false });
    canvas.addEventListener("pointerup", this.onCanvasPointerUp, { passive: false });
    canvas.addEventListener("pointercancel", this.onCanvasPointerUp, { passive: false });

    if (typeof window !== "undefined") {
      this.onWindowPointerUp = (e: PointerEvent) => this.handleNativePointerUp(e);
      this.onWindowReset = () => {
        this.activePointers.clear();
      };

      window.addEventListener("pointerup", this.onWindowPointerUp, { passive: true });
      window.addEventListener("pointercancel", this.onWindowPointerUp, { passive: true });
      window.addEventListener("resize", this.onWindowReset, { passive: true });
    }
  }

  private removeCanvasPointerListeners() {
    const canvas = this.game.canvas;
    if (canvas) {
      if (this.onCanvasPointerDown) canvas.removeEventListener("pointerdown", this.onCanvasPointerDown);
      if (this.onCanvasPointerMove) canvas.removeEventListener("pointermove", this.onCanvasPointerMove);
      if (this.onCanvasPointerUp) {
        canvas.removeEventListener("pointerup", this.onCanvasPointerUp);
        canvas.removeEventListener("pointercancel", this.onCanvasPointerUp);
      }
    }

    if (typeof window !== "undefined") {
      if (this.onWindowPointerUp) {
        window.removeEventListener("pointerup", this.onWindowPointerUp);
        window.removeEventListener("pointercancel", this.onWindowPointerUp);
      }
      if (this.onWindowReset) {
        window.removeEventListener("resize", this.onWindowReset);
      }
    }
    this.activePointers.clear();
  }

  private getCanvasGameCoords(e: PointerEvent): { x: number; y: number } | null {
    const canvas = this.game.canvas;
    if (!canvas) return null;

    const rect = canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;

    const scaleX = GAME_WIDTH / rect.width;
    const scaleY = GAME_HEIGHT / rect.height;

    let x = (e.clientX - rect.left) * scaleX;
    let y = (e.clientY - rect.top) * scaleY;

    if (this.isFlippedPerspective) {
      x = GAME_WIDTH - x;
      y = GAME_HEIGHT - y;
    }

    return { x, y };
  }

  private handleNativePointerDown(e: PointerEvent) {
    if (this.isPaused || this.isGameOver) return;
    const coords = this.getCanvasGameCoords(e);
    if (!coords) return;

    if (this.mode === "1v1") {
      const assignedPaddle: "orange" | "blue" = coords.y > NET_Y ? "orange" : "blue";
      this.activePointers.set(e.pointerId, assignedPaddle);
      this.applyPointerMove(assignedPaddle, coords.x, coords.y);
    } else if (this.mode === "vs-bot") {
      this.activePointers.set(e.pointerId, "orange");
      this.applyPointerMove("orange", coords.x, coords.y);
    } else if (this.mode === "online") {
      this.activePointers.set(e.pointerId, this.localPlayerRole);
      this.applyPointerMove(this.localPlayerRole, coords.x, coords.y);
      this.sendOnlinePaddlePosition(coords.x);
    }
  }

  private handleNativePointerMove(e: PointerEvent) {
    if (this.isPaused || this.isGameOver) return;
    const assignedPaddle = this.activePointers.get(e.pointerId);
    if (!assignedPaddle) return;

    const coords = this.getCanvasGameCoords(e);
    if (!coords) return;

    this.applyPointerMove(assignedPaddle, coords.x, coords.y);

    if (this.mode === "online" && assignedPaddle === this.localPlayerRole) {
      this.sendOnlinePaddlePosition(coords.x);
    }
  }

  private handleNativePointerUp(e: PointerEvent) {
    this.activePointers.delete(e.pointerId);
  }

  private applyPointerMove(player: "orange" | "blue", targetX: number, targetY?: number) {
    const minX = TABLE_MARGIN_X + PADDLE_FACE_RADIUS;
    const maxX = TABLE_MARGIN_X + TABLE_WIDTH - PADDLE_FACE_RADIUS;
    const clampedX = Phaser.Math.Clamp(targetX, minX, maxX);

    if (player === "orange") {
      this.orangePaddle.x = clampedX;
      if (typeof targetY === "number") {
        this.orangePaddle.y = Phaser.Math.Clamp(
          targetY,
          NET_Y + 36,
          TABLE_MARGIN_Y + TABLE_HEIGHT - PADDLE_FACE_RADIUS - 6
        );
      }
    } else {
      this.bluePaddle.x = clampedX;
      if (typeof targetY === "number") {
        this.bluePaddle.y = Phaser.Math.Clamp(
          targetY,
          TABLE_MARGIN_Y + PADDLE_FACE_RADIUS + 6,
          NET_Y - 36
        );
      }
    }
  }

  private sendOnlinePaddlePosition(x: number) {
    if (this.mode !== "online" || !this.onlineConfig?.sendInput) return;
    const now = performance.now();
    if (now - this.lastPointerSendTime >= 50 && Math.abs(x - this.lastSentPointerX) >= 2) {
      this.lastPointerSendTime = now;
      this.lastSentPointerX = x;
      this.onlineConfig.sendInput("paddle.position", { x });
    }
  }

  private sendBallSyncImmediate() {
    if (this.mode !== "online" || !this.isHost || !this.onlineConfig?.sendBallSync) return;
    const syncData: BallSyncPayload = {
      x: this.ball.x,
      y: this.ball.y,
      vx: this.ball.vx,
      vy: this.ball.vy,
      spin: this.ball.spin,
      zHeight: this.ball.zHeight,
      scoreOrange: this.scores.orange,
      scoreBlue: this.scores.blue,
      lastBounceAt: performance.now(),
      z: this.ball.z,
      vz: this.ball.vz,
      spinAccelX: this.ball.spinAccelX,
    };
    this.onlineConfig.sendBallSync(syncData);
  }

  public handleBallSync(payload: BallSyncPayload) {
    if (this.mode !== "online" || this.isHost) return;
    if (!payload) return;

    this.ball.targetX = payload.x;
    this.ball.targetY = payload.y;

    const velDiffSq = (this.ball.vx - payload.vx) ** 2 + (this.ball.vy - payload.vy) ** 2;
    const reversedY =
      (this.ball.vy > 0 && payload.vy < 0) || (this.ball.vy < 0 && payload.vy > 0);
    if (velDiffSq > 60) {
      this.ball.vx = payload.vx;
      this.ball.vy = payload.vy;
    }

    if (reversedY) {
      const hitPaddle = payload.vy < 0 ? this.orangePaddle : this.bluePaddle;
      this.lastHitBy = hitPaddle.player;
      this.rallyCount += 1;
      this.callbacks.onRallyChange?.(this.rallyCount);
      this.currentSpinIntensity = Phaser.Math.Clamp(Math.abs(hitPaddle.vx) / 380, 0, 1);
      this.juice?.punchScale(hitPaddle.graphics, 1.12, 0.84, 120);
      this.juice?.punchScale(hitPaddle.shadowGraphics, 1.12, 0.84, 120);
      this.juice?.spawnSparks(
        payload.x,
        payload.y,
        hitPaddle.player === "orange" ? COLOR_ORANGE : COLOR_BLUE,
        6,
        {
          angleRad: payload.vy < 0 ? -Math.PI / 2 : Math.PI / 2,
          spreadRad: Math.PI * 0.8,
          minSpeed: 85,
          maxSpeed: 185,
          shape: "shard",
        }
      );
      haptics.place();
    }

    const distSq = (this.ball.x - payload.x) ** 2 + (this.ball.y - payload.y) ** 2;
    if (distSq > 3600) {
      this.ball.x = payload.x;
      this.ball.y = payload.y;
    }

    this.ball.spin = payload.spin;
    this.ball.zHeight = payload.zHeight;
    if (typeof payload.z === "number") this.ball.z = payload.z;
    if (typeof payload.vz === "number") this.ball.vz = payload.vz;
    if (typeof payload.spinAccelX === "number") this.ball.spinAccelX = payload.spinAccelX;
    this.ball.active = true;

    if (payload.scoreOrange !== this.hostScore || payload.scoreBlue !== this.guestScore) {
      this.hostScore = payload.scoreOrange;
      this.guestScore = payload.scoreBlue;
      this.scores.orange = this.hostScore;
      this.scores.blue = this.guestScore;
      this.scores.host = this.hostScore;
      this.scores.guest = this.guestScore;

      const registryScoreChange = this.registry.get("onScoreChange") as
        | ((hostScore: number, guestScore: number) => void)
        | undefined;
      if (typeof registryScoreChange === "function") {
        registryScoreChange(this.hostScore, this.guestScore);
      }
      this.callbacks.onScoreChange?.(this.hostScore, this.guestScore);
      this.callbacks.onScoresChange?.(this.scores);
    }
  }

  public handleRemoteInput(data: { input: string; data?: unknown }) {
    if (this.mode !== "online") return;
    if (
      data.input === "paddle.position" &&
      data.data &&
      typeof (data.data as Record<string, unknown>).x === "number"
    ) {
      this.opponentTargetX = (data.data as { x: number }).x;
    }
  }

  public handleRemoteEvent(data: { event: string; data?: unknown }) {
    if (this.mode !== "online") return;

    if (data.event === "score_update") {
      const d = data.data as { scores?: PingPongScore; scorer?: PlatformPlayer } | undefined;
      if (d?.scores) {
        this.hostScore = d.scores.host ?? d.scores.orange ?? this.hostScore;
        this.guestScore = d.scores.guest ?? d.scores.blue ?? this.guestScore;
        this.scores = {
          orange: this.hostScore,
          blue: this.guestScore,
          host: this.hostScore,
          guest: this.guestScore,
        };

        const registryScoreChange = this.registry.get("onScoreChange") as
          | ((hostScore: number, guestScore: number) => void)
          | undefined;
        if (typeof registryScoreChange === "function") {
          registryScoreChange(this.hostScore, this.guestScore);
        }
        this.callbacks.onScoreChange?.(this.hostScore, this.guestScore);
        this.callbacks.onScoresChange?.(this.scores);
        this.rallyCount = 0;
        this.callbacks.onRallyChange?.(0);
        this.juice?.clearTrail("pp-ball");
        const scorer = d.scorer ?? "orange";
        const goalY = scorer === "orange" ? TABLE_TOP : TABLE_BOTTOM;
        this.juice?.spawnSparks(GAME_WIDTH / 2, goalY, scorer === "orange" ? COLOR_ORANGE : COLOR_BLUE, 16, {
          minSpeed: 100,
          maxSpeed: 260,
          lifeMs: 300,
          shape: "shard",
        });
        this.juice?.microShake(4.5, 140);
        haptics.impact();
        this.showFloatingNotice(
          `Point ${d.scorer === "orange" ? "Orange" : "Blue"}! • ${this.hostScore} - ${this.guestScore}`
        );
      }
    } else if (data.event === "game_over" && !this.isGameOver) {
      const d = data.data as { winner?: PlatformPlayer; scores?: PingPongScore } | undefined;
      const winner = d?.winner ?? "orange";
      this.isGameOver = true;
      this.ball.active = false;
      this.showFloatingNotice(
        `Match Point! ${winner === "orange" ? "Orange" : "Blue"} Wins ${this.hostScore} - ${this.guestScore}`
      );
      const finalResult = {
        winner,
        score: winner === "orange" ? this.hostScore : this.guestScore,
      };
      const registryGameOver = this.registry.get("onGameOver") as
        | ((result: { winner: PlatformPlayer; score: number }) => void)
        | undefined;
      if (typeof registryGameOver === "function") {
        registryGameOver(finalResult);
      }
      this.callbacks.onGameOver?.(finalResult);
      this.callbacks.onLifecycleChange?.("finished");
    }
  }

  private showFloatingNotice(text: string) {
    this.statusText.setText(text).setAlpha(1);
    this.tweens.add({
      targets: this.statusText,
      alpha: 0,
      duration: 1600,
      ease: "Power2",
    });
  }

  public startOnlineMatch(): void {
    if (this.isOnlineMatchStarted || this.mode !== "online") return;
    this.isOnlineMatchStarted = true;
    this.isPaused = false;
    if (this.isHost && !this.ball?.active) {
      this.serveBall(this.initialServePlayer);
    }
  }

  public restartMatch(
    mode?: "1v1" | "vs-bot" | "online",
    difficulty?: "easy" | "medium" | "hard",
    online?: OnlineNetworkingCallbacks,
    startingPlayer?: PlatformPlayer
  ) {
    this.init({
      callbacks: this.callbacks,
      mode: mode || this.mode,
      difficulty: difficulty || this.difficulty,
      online: online || (this.onlineConfig ?? undefined),
      isHost: online?.isHost ?? (online?.myRole ? online.myRole === "orange" : this.isHost),
      localPlayerRole: online?.myRole ?? this.localPlayerRole,
      startingPlayer: startingPlayer || this.initialServePlayer,
    });

    if (this.isFlippedPerspective) {
      this.cameras.main.setRotation(Math.PI);
      this.statusText?.setRotation(Math.PI);
    } else {
      this.cameras.main.setRotation(0);
      this.statusText?.setRotation(0);
    }

    this.orangePaddle.x = GAME_WIDTH / 2;
    this.orangePaddle.y = BOTTOM_PADDLE_Y;
    this.bluePaddle.x = GAME_WIDTH / 2;
    this.bluePaddle.y = TOP_PADDLE_Y;
    renderPaddleGraphics(this.orangePaddle, COLOR_ORANGE);
    renderPaddleGraphics(this.bluePaddle, COLOR_BLUE);

    if (this.isHost && (this.mode !== "online" || this.isOnlineMatchStarted)) {
      this.serveBall(this.initialServePlayer);
    }

    this.hostScore = 0;
    this.guestScore = 0;
    this.scores = { orange: 0, blue: 0, host: 0, guest: 0 };
    this.rallyCount = 0;
    this.currentSpinIntensity = 0;
    this.juice?.reset();
    this.callbacks.onRallyChange?.(0);
    const registryScoreChange = this.registry.get("onScoreChange") as
      | ((hostScore: number, guestScore: number) => void)
      | undefined;
    if (typeof registryScoreChange === "function") {
      registryScoreChange(0, 0);
    }
    this.callbacks.onScoreChange?.(0, 0);
    this.callbacks.onScoreUpdate?.(0);
    this.callbacks.onScoresChange?.(this.scores);
    if (this.mode !== "online" || this.isOnlineMatchStarted) {
      this.callbacks.onLifecycleChange?.("playing");
    }
  }

  public pauseGame() {
    this.isPaused = true;
    if (this.statusText) {
      this.statusText.setText("PAUSED").setAlpha(1);
    }
    this.callbacks.onLifecycleChange?.("paused");
  }

  public resumeGame() {
    this.isPaused = false;
    if (this.statusText) {
      this.statusText.setAlpha(0);
    }
    this.callbacks.onLifecycleChange?.("playing");
  }

  public shutdown() {
    this.isSceneDestroyed = true;
    if (this.scenePostRenderCallback) {
      this.game?.events?.off(Phaser.Core.Events.POST_RENDER, this.scenePostRenderCallback);
      this.scenePostRenderCallback = undefined;
    }
    this.serveDelayTimer?.remove(false);
    this.serveDelayTimer = null;
    this.juice?.destroy();
    this.juice = null;
    this.removeCanvasPointerListeners();
    this.botController?.reset();
    this.botController = null;
    this.activePointers.clear();

    this.trailEmitter?.destroy();
    this.sparkEmitter?.destroy();
    this.ball?.graphics?.destroy();
    this.ball?.shadowGraphics?.destroy();
    this.orangePaddle?.graphics?.destroy();
    this.orangePaddle?.shadowGraphics?.destroy();
    this.bluePaddle?.graphics?.destroy();
    this.bluePaddle?.shadowGraphics?.destroy();
    this.statusText?.destroy();
  }
}