import Phaser from "phaser";
import {
  GAME_WIDTH,
  GAME_HEIGHT,
  RENDER_SCALE,
  TRUNK_CENTER_X,
  TRUNK_CENTER_Y,
  TRUNK_RADIUS,
  RED_KNIFE_SPAWN_X,
  RED_KNIFE_SPAWN_Y,
  RED_KNIFE_DESTINY_Y,
  BLUE_KNIFE_SPAWN_X,
  BLUE_KNIFE_SPAWN_Y,
  BLUE_KNIFE_DESTINY_Y,
  KNIFE_SPEED,
  KNIFE_CLASH_ANGLE_THRESHOLD,
  WINNING_SCORE,
  RESPAWN_COOLDOWN_MS,
  ROUND_RESET_DELAY_MS,
  GAME_OVER_MODAL_DELAY_MS,
  COLOR_ORANGE,
  COLOR_BLUE,
  COLOR_TRUNK_BARK,
  COLOR_WOOD_CHIP,
} from "../config/constants";
import { createShuffledLevelDeck, type KnifeLevelConfig } from "../config/levels";
import { createKnifeThrowerTextures, TEX_SCALE } from "./knifeTextures";
import type {
  EmbeddedKnife,
  KnifeLevelInfo,
  KnifeOwner,
  KnifeThrowerCallbacks,
  KnifeThrowerInitData,
  KnifeThrowerInventory,
  KnifeThrowerScore,
  PlayerRole,
} from "./types";
import {
  calculateHitAngle,
  isAngleClashing,
  TrunkRotator,
} from "./rotationProfiles";
import { KnifeThrowerBot } from "./botController";
import { soundManager } from "@/platform/audio";
import { haptics } from "@/platform/haptics/haptics";
import { ArcadeJuiceController } from "@/games/arcade/common/arcadeJuice";

const KNIFE_SCALE = 1 / TEX_SCALE;
const TRUNK_SCALE = 1 / TEX_SCALE;

interface ImpactRingFX {
  x: number;
  y: number;
  startR: number;
  endR: number;
  color: number;
  lineWidth: number;
  timer: number;
  duration: number;
  isStarFlare?: boolean;
}

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  try {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

export class KnifeThrowerScene extends Phaser.Scene {
  private callbacks!: KnifeThrowerCallbacks;
  private mode: "1v1" | "bot" = "1v1";
  private difficulty: "easy" | "medium" | "hard" = "medium";

  // Match & Progression State
  public scores: KnifeThrowerScore = { orange: 0, blue: 0 };
  public inventories: KnifeThrowerInventory = { orange: 7, blue: 7 };
  public maxKnivesPerRound = 7;
  public currentSetIndex = 0;
  public currentSetConfig!: KnifeLevelConfig;
  private levelDeck: KnifeLevelConfig[] = [];
  private lastStartingLevelId: number | undefined = undefined;
  private isRoundOver = false;
  private isGameOver = false;
  private isPaused = false;

  // Player throw states
  private orangeCanThrow = true;
  private blueCanThrow = true;
  private readyOrangeKnife: Phaser.GameObjects.Image | null = null;
  private readyBlueKnife: Phaser.GameObjects.Image | null = null;
  private flyingOrangeKnife: Phaser.GameObjects.Image | null = null;
  private flyingBlueKnife: Phaser.GameObjects.Image | null = null;

  // Trunk & Knives
  private trunkRotator!: TrunkRotator;
  private trunkShadow!: Phaser.GameObjects.Image;
  private trunkContainer!: Phaser.GameObjects.Container;
  private trunkDisk!: Phaser.GameObjects.Image;
  private embeddedKnives: EmbeddedKnife[] = [];
  private nextKnifeId = 1;

  // AI Bot
  private botController: KnifeThrowerBot | null = null;

  // Visual Effects
  private sparkEmitter!: Phaser.GameObjects.Particles.ParticleEmitter;
  private woodChipEmitter!: Phaser.GameObjects.Particles.ParticleEmitter;
  private woodDustEmitter!: Phaser.GameObjects.Particles.ParticleEmitter;
  private impactGraphics!: Phaser.GameObjects.Graphics;
  private impactRings: ImpactRingFX[] = [];
  private roundBannerText!: Phaser.GameObjects.Text;
  private trunkRimGleam!: Phaser.GameObjects.Graphics;
  private juice: ArcadeJuiceController | null = null;
  private prevTrunkSpeed = 0;
  private sceneTimeSec = 0;
  private hitStopTimer = 0;

  // Keyboard controls
  private keySpace?: Phaser.Input.Keyboard.Key;
  private keyEnter?: Phaser.Input.Keyboard.Key;
  private keyS?: Phaser.Input.Keyboard.Key;
  private keyW?: Phaser.Input.Keyboard.Key;

  constructor() {
    super({ key: "KnifeThrowerScene" });
  }

  public init(data?: KnifeThrowerInitData): void {
    this.mode = data?.mode ?? "1v1";
    this.difficulty = data?.difficulty ?? "medium";
    this.callbacks = data?.callbacks ?? {};

    this.scores = { orange: 0, blue: 0 };
    this.currentSetIndex = 0;
    this.isRoundOver = false;
    this.isGameOver = false;
    this.isPaused = false;
    this.orangeCanThrow = true;
    this.blueCanThrow = true;
    this.embeddedKnives = [];
    this.nextKnifeId = 1;

    // Build randomized starting level deck
    this.levelDeck = createShuffledLevelDeck(
      this.mode,
      this.difficulty,
      Math.random,
      this.lastStartingLevelId
    );
    const initialConfig = this.levelDeck[0];
    this.lastStartingLevelId = initialConfig.id;
    this.currentSetConfig = initialConfig;
    this.maxKnivesPerRound = initialConfig.playerKnives;

    this.inventories = {
      orange: this.maxKnivesPerRound,
      blue: this.maxKnivesPerRound,
    };
  }

  public create(): void {
    this.cameras.main.setOrigin(0, 0).setZoom(RENDER_SCALE);
    this.sceneTimeSec = 0;
    this.hitStopTimer = 0;
    this.impactRings = [];

    // 1. High-DPI Procedural Vector Textures
    createKnifeThrowerTextures(this);

    // 2. Court Background & Arena
    this.createArenaCourt();

    // 3. Stationary Soft Shadow + Central Rotating Trunk Container
    this.trunkShadow = this.add
      .image(TRUNK_CENTER_X + 4, TRUNK_CENTER_Y + 7, "trunk_shadow")
      .setScale(TRUNK_SCALE)
      .setDepth(14);
    this.trunkContainer = this.add.container(TRUNK_CENTER_X, TRUNK_CENTER_Y);
    this.trunkContainer.setDepth(15);
    this.trunkDisk = this.add.image(0, 0, "trunk_wood").setScale(TRUNK_SCALE);
    this.trunkContainer.add(this.trunkDisk);

    // 4. Initialize Rotator & Bot
    this.trunkRotator = new TrunkRotator(this.currentSetConfig.rotationProfile);

    if (this.mode === "bot") {
      this.botController = new KnifeThrowerBot({ difficulty: this.difficulty });
    }

    // 5. Particle Systems, Impact Shockwaves & Cosmetic Juice Controller
    this.createParticleSystems();
    this.impactGraphics = this.add.graphics().setDepth(34);
    this.juice = new ArcadeJuiceController(this, { trailDepth: 19, sparkDepth: 36 });
    this.trunkRimGleam = this.add
      .graphics({ x: TRUNK_CENTER_X, y: TRUNK_CENTER_Y })
      .setDepth(16)
      .setAlpha(0);
    this.trunkRimGleam.lineStyle(3.5, 0xfef08a, 0.9);
    this.trunkRimGleam.strokeCircle(0, 0, TRUNK_RADIUS + 4);

    // 6. High-DPI Round Result Banner Text
    this.roundBannerText = this.add
      .text(GAME_WIDTH / 2, TRUNK_CENTER_Y, "", {
        fontFamily: "system-ui, -apple-system, sans-serif",
        fontSize: "19px",
        fontStyle: "bold",
        color: "#1c1917",
        backgroundColor: "#fffffffa",
        padding: { x: 16, y: 8 },
        resolution: RENDER_SCALE,
      })
      .setOrigin(0.5)
      .setAlpha(0)
      .setDepth(45);

    // 7. Input Listeners (Split Touch + Keyboard)
    this.setupInputListeners();

    // 8. Initialize First Random Level
    this.setupTrunkSet(0);

    // 9. Initial Callbacks
    this.callbacks.onScoreChange?.(this.scores);
    this.callbacks.onLifecycleChange?.("playing");

    // 10. Teardown Listeners
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, this.shutdown, this);
    this.events.once(Phaser.Scenes.Events.DESTROY, this.shutdown, this);
  }

  public update(time: number, delta: number): void {
    if (this.isPaused) return;
    this.juice?.update(time, delta);

    const deltaSec = Math.min(delta / 1000, 0.05);
    this.sceneTimeSec += deltaSec;
    this.updateImpactRings(deltaSec);

    if (this.isGameOver) return;

    if (this.hitStopTimer > 0) {
      this.hitStopTimer -= deltaSec;
      return;
    }

    // 1. Update Keyboard Input
    this.checkKeyboardInput();

    // 2. Subtle alive breathing hover on ready knives
    if (!prefersReducedMotion()) {
      const hover = Math.sin(this.sceneTimeSec * 4.8) * 1.5;
      if (this.readyOrangeKnife && !this.tweens.isTweening(this.readyOrangeKnife)) {
        this.readyOrangeKnife.y = RED_KNIFE_SPAWN_Y + hover;
      }
      if (this.readyBlueKnife && !this.tweens.isTweening(this.readyBlueKnife)) {
        this.readyBlueKnife.y = BLUE_KNIFE_SPAWN_Y - hover;
      }
    }

    // 3. Advance Trunk Rotation & Subtle Shift Rim Gleam
    if (!this.isRoundOver) {
      const dTheta = this.trunkRotator.update(deltaSec);
      this.trunkContainer.rotation += dTheta;

      const currentSpeed = this.trunkRotator.getSpeed();
      if (
        this.prevTrunkSpeed !== 0 &&
        (Math.sign(currentSpeed) !== Math.sign(this.prevTrunkSpeed) ||
          Math.abs(currentSpeed - this.prevTrunkSpeed) > 0.75)
      ) {
        this.triggerTrunkShiftGleam();
      }
      this.prevTrunkSpeed = currentSpeed;
    }

    // 4. Update Bot Controller (Blue / Top)
    if (this.mode === "bot" && this.botController && !this.isRoundOver) {
      const embeddedAngles = this.embeddedKnives.map((k) => k.angle);
      const shouldThrow = this.botController.update(
        deltaSec,
        this.trunkContainer.rotation,
        this.trunkRotator.getSpeed(),
        embeddedAngles,
        this.blueCanThrow && this.inventories.blue > 0
      );
      if (shouldThrow) {
        this.throwBlue();
      }
    }

    // 5. Update Flying Knives Physics & Motion Ribbons
    this.updateFlyingKnives(deltaSec);
  }

  private triggerTrunkShiftGleam(): void {
    if (!this.trunkRimGleam) return;
    this.tweens.killTweensOf(this.trunkRimGleam);
    this.trunkRimGleam.setAlpha(0.75).setScale(0.98);
    this.tweens.add({
      targets: this.trunkRimGleam,
      alpha: 0,
      scale: 1.04,
      duration: 240,
      ease: "Cubic.easeOut",
    });
  }

  /**
   * Sets up high-DPI background court and particle emitters
   */
  private createArenaCourt(): void {
    this.add
      .image(0, 0, "arena_court")
      .setOrigin(0, 0)
      .setScale(1 / TEX_SCALE)
      .setDepth(0);
  }

  /**
   * Creates Particle Emitters for wood splinters, sawdust mist, and clash sparks
   */
  private createParticleSystems(): void {
    this.sparkEmitter = this.add.particles(0, 0, "clash_spark", {
      speed: { min: 130, max: 360 },
      scale: { start: KNIFE_SCALE * 1.15, end: 0 },
      alpha: { start: 1, end: 0 },
      lifespan: { min: 180, max: 340 },
      gravityY: 160,
      blendMode: Phaser.BlendModes.ADD,
      emitting: false,
    });
    this.sparkEmitter.setDepth(35);

    this.woodChipEmitter = this.add.particles(0, 0, "wood_chip", {
      speed: { min: 95, max: 250 },
      scale: { start: KNIFE_SCALE * 1.35, end: KNIFE_SCALE * 0.25 },
      rotate: { min: -360, max: 360 },
      alpha: { start: 1, end: 0 },
      lifespan: { min: 240, max: 460 },
      gravityY: 280,
      emitting: false,
    });
    this.woodChipEmitter.setDepth(35);

    this.woodDustEmitter = this.add.particles(0, 0, "wood_dust", {
      speed: { min: 25, max: 90 },
      scale: { start: KNIFE_SCALE * 0.9, end: KNIFE_SCALE * 2.1 },
      alpha: { start: 0.75, end: 0 },
      lifespan: { min: 220, max: 380 },
      gravityY: 40,
      emitting: false,
    });
    this.woodDustEmitter.setDepth(33);
  }

  /**
   * Setup split-screen touch and mouse input (mapped cleanly from RENDER_SCALE to world coordinates)
   */
  private setupInputListeners(): void {
    this.input.on("pointerdown", (pointer: Phaser.Input.Pointer) => {
      if (this.isPaused || this.isGameOver || this.isRoundOver) return;

      const worldY = pointer.y / RENDER_SCALE;
      if (worldY > TRUNK_CENTER_Y) {
        // Bottom half: Player 1 (Orange)
        this.throwOrange();
      } else if (worldY <= TRUNK_CENTER_Y && this.mode === "1v1") {
        // Top half: Player 2 (Blue) in local 1v1 mode
        this.throwBlue();
      }
    });

    if (this.input.keyboard) {
      this.keySpace = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE);
      this.keyEnter = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.ENTER);
      this.keyS = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.S);
      this.keyW = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.W);
    }
  }

  private checkKeyboardInput(): void {
    if (this.isPaused || this.isGameOver || this.isRoundOver) return;

    // Orange controls: Space or KeyS
    if (
      (this.keySpace && Phaser.Input.Keyboard.JustDown(this.keySpace)) ||
      (this.keyS && Phaser.Input.Keyboard.JustDown(this.keyS))
    ) {
      this.throwOrange();
    }

    // Blue controls: Enter or KeyW (in 1v1 mode)
    if (this.mode === "1v1") {
      if (
        (this.keyEnter && Phaser.Input.Keyboard.JustDown(this.keyEnter)) ||
        (this.keyW && Phaser.Input.Keyboard.JustDown(this.keyW))
      ) {
        this.throwBlue();
      }
    }
  }

  /**
   * Spawns ready knife for a player with a crisp draw-in animation
   */
  private spawnReadyKnife(player: PlayerRole): void {
    if (this.inventories[player] <= 0) return;
    const reduced = prefersReducedMotion();

    if (player === "orange") {
      if (this.readyOrangeKnife) this.readyOrangeKnife.destroy();
      const startY = reduced ? RED_KNIFE_SPAWN_Y : RED_KNIFE_SPAWN_Y + 18;
      this.readyOrangeKnife = this.add.image(RED_KNIFE_SPAWN_X, startY, "knife_orange");
      this.readyOrangeKnife.setOrigin(0.5, 0);
      this.readyOrangeKnife.setDepth(20);
      if (reduced) {
        this.readyOrangeKnife.setScale(KNIFE_SCALE);
      } else {
        this.readyOrangeKnife.setScale(KNIFE_SCALE * 0.72).setAlpha(0.2);
        this.tweens.add({
          targets: this.readyOrangeKnife,
          y: RED_KNIFE_SPAWN_Y,
          scaleX: KNIFE_SCALE,
          scaleY: KNIFE_SCALE,
          alpha: 1,
          duration: 120,
          ease: "Back.easeOut",
        });
      }
      this.orangeCanThrow = true;
    } else {
      if (this.readyBlueKnife) this.readyBlueKnife.destroy();
      const startY = reduced ? BLUE_KNIFE_SPAWN_Y : BLUE_KNIFE_SPAWN_Y - 18;
      this.readyBlueKnife = this.add.image(BLUE_KNIFE_SPAWN_X, startY, "knife_blue");
      this.readyBlueKnife.setOrigin(0.5, 1);
      this.readyBlueKnife.setDepth(20);
      if (reduced) {
        this.readyBlueKnife.setScale(KNIFE_SCALE);
      } else {
        this.readyBlueKnife.setScale(KNIFE_SCALE * 0.72).setAlpha(0.2);
        this.tweens.add({
          targets: this.readyBlueKnife,
          y: BLUE_KNIFE_SPAWN_Y,
          scaleX: KNIFE_SCALE,
          scaleY: KNIFE_SCALE,
          alpha: 1,
          duration: 120,
          ease: "Back.easeOut",
        });
      }
      this.blueCanThrow = true;
    }
  }

  /**
   * Player 1 (Orange / Bottom) throws knife UPWARD
   */
  public throwOrange(): void {
    if (
      !this.orangeCanThrow ||
      this.flyingOrangeKnife ||
      this.isRoundOver ||
      this.isGameOver ||
      this.inventories.orange <= 0
    ) {
      return;
    }

    this.orangeCanThrow = false;
    if (this.readyOrangeKnife) {
      this.tweens.killTweensOf(this.readyOrangeKnife);
      this.readyOrangeKnife.setPosition(RED_KNIFE_SPAWN_X, RED_KNIFE_SPAWN_Y).setAlpha(1);
      if (!prefersReducedMotion()) {
        this.readyOrangeKnife.setScale(KNIFE_SCALE * 0.9, KNIFE_SCALE * 1.14);
      } else {
        this.readyOrangeKnife.setScale(KNIFE_SCALE);
      }
    }
    this.flyingOrangeKnife = this.readyOrangeKnife;
    this.readyOrangeKnife = null;

    soundManager.play("spinTick1");
  }

  /**
   * Player 2 (Blue / Top) throws knife DOWNWARD
   */
  public throwBlue(): void {
    if (
      !this.blueCanThrow ||
      this.flyingBlueKnife ||
      this.isRoundOver ||
      this.isGameOver ||
      this.inventories.blue <= 0
    ) {
      return;
    }

    this.blueCanThrow = false;
    if (this.readyBlueKnife) {
      this.tweens.killTweensOf(this.readyBlueKnife);
      this.readyBlueKnife.setPosition(BLUE_KNIFE_SPAWN_X, BLUE_KNIFE_SPAWN_Y).setAlpha(1);
      if (!prefersReducedMotion()) {
        this.readyBlueKnife.setScale(KNIFE_SCALE * 0.9, KNIFE_SCALE * 1.14);
      } else {
        this.readyBlueKnife.setScale(KNIFE_SCALE);
      }
    }
    this.flyingBlueKnife = this.readyBlueKnife;
    this.readyBlueKnife = null;

    soundManager.play("spinTick1");
  }

  /**
   * Advances knife flight physics & tapered motion trails
   */
  private updateFlyingKnives(deltaSec: number): void {
    // 1. Orange Knife moving UP
    if (this.flyingOrangeKnife) {
      this.flyingOrangeKnife.y -= KNIFE_SPEED * deltaSec;
      this.juice?.updateTrail(
        "kt-orange",
        this.flyingOrangeKnife.x,
        this.flyingOrangeKnife.y + 32,
        COLOR_ORANGE,
        7,
        3.2,
        140
      );
      if (this.flyingOrangeKnife.y <= RED_KNIFE_DESTINY_Y) {
        this.juice?.clearTrail("kt-orange");
        this.processContact("orange", this.flyingOrangeKnife);
        this.flyingOrangeKnife = null;
      }
    }

    // 2. Blue Knife moving DOWN
    if (this.flyingBlueKnife) {
      this.flyingBlueKnife.y += KNIFE_SPEED * deltaSec;
      this.juice?.updateTrail(
        "kt-blue",
        this.flyingBlueKnife.x,
        this.flyingBlueKnife.y - 32,
        COLOR_BLUE,
        7,
        3.2,
        140
      );
      if (this.flyingBlueKnife.y >= BLUE_KNIFE_DESTINY_Y) {
        this.juice?.clearTrail("kt-blue");
        this.processContact("blue", this.flyingBlueKnife);
        this.flyingBlueKnife = null;
      }
    }
  }

  /**
   * Evaluates knife contact with the central trunk
   */
  private processContact(
    player: PlayerRole,
    knifeSprite: Phaser.GameObjects.Image
  ): void {
    if (this.isRoundOver || this.isGameOver) {
      knifeSprite.destroy();
      return;
    }

    // Calculate contact angle relative to rotating trunk
    const contactAngle = calculateHitAngle(this.trunkContainer.rotation, player);

    // Check clash against ALL existing embedded knives on the trunk
    const existingAngles = this.embeddedKnives.map((k) => k.angle);
    const hasClashed = isAngleClashing(
      contactAngle,
      existingAngles,
      KNIFE_CLASH_ANGLE_THRESHOLD
    );

    if (hasClashed) {
      // CLASH / MISS!
      this.handleKnifeClash(player, knifeSprite);
    } else {
      // SUCCESSFUL EMBED!
      this.handleKnifeEmbed(player, knifeSprite, contactAngle);
    }
  }

  /**
   * Handles successful knife embed into the rotating trunk with visceral wood-bite impact
   */
  private handleKnifeEmbed(
    player: PlayerRole,
    knifeSprite: Phaser.GameObjects.Image,
    contactAngle: number
  ): void {
    knifeSprite.destroy();

    // Attach embedded knife to the rotating trunk container with blade slam & twang animation
    this.attachKnifeToTrunk(player, contactAngle, true);

    // Decrement player's knife inventory
    this.inventories[player]--;
    this.callbacks.onKnifeInventoryChange?.(this.inventories);

    // Visceral impact flash, shockwave ripples, sawdust cloud & rotating oak splinters
    const hitY =
      player === "orange"
        ? TRUNK_CENTER_Y + TRUNK_RADIUS - 8
        : TRUNK_CENTER_Y - TRUNK_RADIUS + 8;
    const accentColor = player === "orange" ? COLOR_ORANGE : COLOR_BLUE;

    this.spawnImpactRing(TRUNK_CENTER_X, hitY, 5, 34, 0xffffff, 2.8, 0.2, true);
    this.spawnImpactRing(TRUNK_CENTER_X, hitY, 6, 42, accentColor, 2.2, 0.26, false);
    this.spawnImpactRing(TRUNK_CENTER_X, TRUNK_CENTER_Y, TRUNK_RADIUS - 2, TRUNK_RADIUS + 18, 0xdca56d, 2.0, 0.26, false);

    this.woodChipEmitter.emitParticleAt(TRUNK_CENTER_X, hitY, 10);
    this.woodDustEmitter.emitParticleAt(TRUNK_CENTER_X, hitY, 7);
    this.juice?.spawnSparks(TRUNK_CENTER_X, hitY, COLOR_WOOD_CHIP, 10, {
      angleRad: player === "orange" ? Math.PI / 2 : -Math.PI / 2,
      spreadRad: Math.PI * 0.95,
      minSpeed: 95,
      maxSpeed: 240,
      minSize: 2.0,
      maxSize: 4.2,
      gravityY: 230,
      lifeMs: 300,
      shape: "shard",
    });

    // Coordinated trunk slam recoil + squash/stretch + shadow bounce
    this.trembleTrunk(player);
    haptics.place();

    // Impact thud sound
    soundManager.play("dropBall");

    // Spawn next knife for this player if inventory remains
    if (this.inventories[player] > 0 && !this.isRoundOver) {
      this.time.delayedCall(RESPAWN_COOLDOWN_MS, () => {
        if (!this.isRoundOver && !this.isGameOver) {
          this.spawnReadyKnife(player);
        }
      });
    }

    // Check if BOTH players have exhausted all knives without clashing
    if (this.inventories.orange === 0 && this.inventories.blue === 0) {
      this.handleTrunkFull();
    }
  }

  private spawnImpactRing(
    x: number,
    y: number,
    startR: number,
    endR: number,
    color: number,
    lineWidth: number,
    duration: number,
    isStarFlare = false
  ): void {
    this.impactRings.push({
      x,
      y,
      startR,
      endR,
      color,
      lineWidth,
      timer: duration,
      duration,
      isStarFlare,
    });
  }

  private updateImpactRings(deltaSec: number): void {
    if (!this.impactGraphics) return;
    this.impactGraphics.clear();

    for (let i = this.impactRings.length - 1; i >= 0; i--) {
      const ring = this.impactRings[i];
      ring.timer -= deltaSec;
      if (ring.timer <= 0) {
        this.impactRings.splice(i, 1);
        continue;
      }

      const progress = 1 - ring.timer / ring.duration;
      const eased = 1 - Math.pow(1 - progress, 2.4);
      const radius = ring.startR + (ring.endR - ring.startR) * eased;
      const alpha = Math.max(0, 1 - progress);

      if (ring.isStarFlare) {
        this.impactGraphics.lineStyle(2, ring.color, alpha * 0.9);
        const flareLen = radius * 0.65;
        this.impactGraphics.lineBetween(ring.x - flareLen, ring.y, ring.x + flareLen, ring.y);
        this.impactGraphics.lineBetween(ring.x, ring.y - flareLen * 0.65, ring.x, ring.y + flareLen * 0.65);
      }

      this.impactGraphics.lineStyle(ring.lineWidth * (1 - progress * 0.4), ring.color, alpha * 0.85);
      this.impactGraphics.strokeCircle(ring.x, ring.y, radius);
    }
  }

  /**
   * Attaches an embedded knife (player or neutral obstacle) to the rotating trunk container
   */
  public attachKnifeToTrunk(
    owner: KnifeOwner,
    angle: number,
    animateImpact = false
  ): Phaser.GameObjects.Container {
    const knifeContainer = this.add.container(0, 0);

    const texture =
      owner === "orange"
        ? "knife_orange"
        : owner === "blue"
        ? "knife_blue"
        : "knife_neutral";
    const sprite = this.add.image(0, 0, texture).setScale(KNIFE_SCALE);

    // Anchor so blade penetrates ~10px into the trunk
    if (owner === "blue") {
      sprite.setOrigin(0.5, 0.8);
      knifeContainer.rotation = angle - (Math.PI * 3) / 2;
    } else {
      sprite.setOrigin(0.5, 0.2);
      knifeContainer.rotation = angle - Math.PI / 2;
    }

    const radialDist = TRUNK_RADIUS - 8;
    const localX = Math.cos(angle) * radialDist;
    const localY = Math.sin(angle) * radialDist;

    knifeContainer.setPosition(localX, localY);
    knifeContainer.add(sprite);
    this.trunkContainer.add(knifeContainer);

    if (animateImpact && !prefersReducedMotion()) {
      // Slam deeper into bark then spring back while handle vibrates
      const slamDir = owner === "blue" ? 1 : -1;
      sprite.y = slamDir * -5;
      sprite.setScale(KNIFE_SCALE * 0.94, KNIFE_SCALE * 1.06);
      this.tweens.add({
        targets: sprite,
        y: slamDir * 3.5,
        scaleX: KNIFE_SCALE * 1.08,
        scaleY: KNIFE_SCALE * 0.92,
        duration: 42,
        ease: "Quad.easeOut",
        onComplete: () => {
          this.tweens.add({
            targets: sprite,
            y: 0,
            scaleX: KNIFE_SCALE,
            scaleY: KNIFE_SCALE,
            duration: 120,
            ease: "Back.easeOut",
          });
        },
      });

      // Handle twang vibration
      sprite.rotation = 0.095;
      this.tweens.add({
        targets: sprite,
        rotation: -0.06,
        duration: 48,
        ease: "Sine.easeInOut",
        onComplete: () => {
          this.tweens.add({
            targets: sprite,
            rotation: 0.03,
            duration: 48,
            ease: "Sine.easeInOut",
            onComplete: () => {
              this.tweens.add({
                targets: sprite,
                rotation: 0,
                duration: 60,
                ease: "Sine.easeOut",
              });
            },
          });
        },
      });
    }

    this.embeddedKnives.push({
      id: this.nextKnifeId++,
      owner,
      angle,
      container: knifeContainer,
    });

    return knifeContainer;
  }

  /**
   * Coordinated trunk slam recoil, squash-and-stretch, and shadow bounce
   */
  private trembleTrunk(player: PlayerRole): void {
    const pushY = player === "orange" ? -6.0 : 6.0;
    const reduced = prefersReducedMotion();

    this.tweens.killTweensOf(this.trunkContainer);
    this.tweens.killTweensOf(this.trunkShadow);

    if (reduced) {
      this.trunkContainer.setPosition(TRUNK_CENTER_X, TRUNK_CENTER_Y).setScale(1, 1);
      return;
    }

    this.trunkContainer.setPosition(TRUNK_CENTER_X, TRUNK_CENTER_Y + pushY);
    this.trunkContainer.setScale(1.068, 0.932);
    this.tweens.add({
      targets: this.trunkContainer,
      y: TRUNK_CENTER_Y,
      scaleX: 1,
      scaleY: 1,
      duration: 145,
      ease: "Back.easeOut",
    });

    this.trunkShadow.setPosition(TRUNK_CENTER_X + 4, TRUNK_CENTER_Y + 7 + pushY * 0.45);
    this.trunkShadow.setScale(TRUNK_SCALE * 1.04, TRUNK_SCALE * 0.96);
    this.tweens.add({
      targets: this.trunkShadow,
      y: TRUNK_CENTER_Y + 7,
      scaleX: TRUNK_SCALE,
      scaleY: TRUNK_SCALE,
      duration: 145,
      ease: "Back.easeOut",
    });

    this.juice?.microShake(2.8, 80);
  }

  /**
   * Handles knife clash with existing knife (Round Over) with hit-stop & metallic sparks
   */
  private handleKnifeClash(
    clashingPlayer: PlayerRole,
    knifeSprite: Phaser.GameObjects.Image
  ): void {
    this.isRoundOver = true;
    const winnerPlayer: PlayerRole = clashingPlayer === "orange" ? "blue" : "orange";

    // Award point to the OPPONENT
    this.scores[winnerPlayer]++;
    this.callbacks.onScoreChange?.(this.scores);
    this.callbacks.onRoundResult?.(winnerPlayer);

    // Hit-stop impact freeze frame + metallic clash sparks & ring flare
    const reduced = prefersReducedMotion();
    if (!reduced) {
      this.hitStopTimer = 0.055;
    }

    const contactY =
      clashingPlayer === "orange"
        ? TRUNK_CENTER_Y + TRUNK_RADIUS - 8
        : TRUNK_CENTER_Y - TRUNK_RADIUS + 8;

    this.spawnImpactRing(TRUNK_CENTER_X, contactY, 6, 52, 0xfef08a, 3.2, 0.28, true);
    this.spawnImpactRing(TRUNK_CENTER_X, contactY, 4, 34, 0xffffff, 2.4, 0.2, false);
    this.sparkEmitter.emitParticleAt(TRUNK_CENTER_X, contactY, 22);
    this.juice?.spawnSparks(TRUNK_CENTER_X, contactY, 0xfef08a, 18, {
      minSpeed: 130,
      maxSpeed: 330,
      minSize: 2.2,
      maxSize: 4.8,
      gravityY: 160,
      lifeMs: 320,
      shape: "shard",
    });

    // Shudder the trunk horizontally on metallic clash
    if (!reduced) {
      this.tweens.killTweensOf(this.trunkContainer);
      this.trunkContainer.setPosition(TRUNK_CENTER_X + 4, TRUNK_CENTER_Y).setScale(1, 1);
      this.tweens.add({
        targets: this.trunkContainer,
        x: TRUNK_CENTER_X,
        duration: 160,
        ease: "Elastic.easeOut",
      });
    }

    // Deflect colliding knife backwards with tumble spin
    const deflectDir = Math.random() > 0.5 ? 1 : -1;
    const targetY = clashingPlayer === "orange" ? GAME_HEIGHT + 80 : -80;

    this.tweens.add({
      targets: knifeSprite,
      x: TRUNK_CENTER_X + deflectDir * (60 + Math.random() * 40),
      y: targetY,
      rotation: deflectDir * Math.PI * 4,
      duration: 750,
      ease: "Quad.easeIn",
      onComplete: () => knifeSprite.destroy(),
    });

    // Intense camera micro-shake, error haptic & miss sound
    this.juice?.microShake(6.0, 185);
    haptics.error();
    soundManager.play("lose");

    // Check match win condition
    if (this.scores[winnerPlayer] >= WINNING_SCORE) {
      this.handleGameOver(winnerPlayer);
    } else {
      // Show round winner banner and advance to next randomized level
      const winnerName = winnerPlayer === "orange" ? "ORANGE SCORES!" : "BLUE SCORES!";
      this.showRoundBanner(winnerName);

      this.time.delayedCall(ROUND_RESET_DELAY_MS, () => {
        if (!this.isGameOver) {
          this.setupTrunkSet(this.currentSetIndex + 1);
        }
      });
    }
  }

  /**
   * Handles case where both players embed all knives safely (Level Cleared!)
   */
  private handleTrunkFull(): void {
    this.isRoundOver = true;
    this.callbacks.onRoundResult?.("tie");

    soundManager.play("victory");
    this.showRoundBanner(`LV ${this.currentSetConfig.id} CLEARED!`);

    // Shatter trunk into flying shards
    this.shatterTrunk();

    // Advance to next randomized level in shuffled deck
    this.time.delayedCall(ROUND_RESET_DELAY_MS + 200, () => {
      if (!this.isGameOver) {
        this.setupTrunkSet(this.currentSetIndex + 1);
      }
    });
  }

  /**
   * Shatters the trunk and detached knives outward
   */
  private shatterTrunk(): void {
    this.trunkDisk.setVisible(false);
    this.trunkShadow.setVisible(false);
    this.spawnImpactRing(TRUNK_CENTER_X, TRUNK_CENTER_Y, 12, TRUNK_RADIUS * 1.45, 0xfef08a, 3.5, 0.34, true);

    // Detach and explode embedded knives
    for (const item of this.embeddedKnives) {
      const worldPos = new Phaser.Math.Vector2();
      item.container.getWorldTransformMatrix().transformPoint(0, 0, worldPos);

      const vx = (worldPos.x - TRUNK_CENTER_X) * 2.6;
      const vy = (worldPos.y - TRUNK_CENTER_Y) * 2.6;

      const texture =
        item.owner === "orange"
          ? "knife_orange"
          : item.owner === "blue"
          ? "knife_blue"
          : "knife_neutral";
      const detached = this.add.image(worldPos.x, worldPos.y, texture);
      detached.setScale(KNIFE_SCALE);
      detached.setDepth(22);
      detached.rotation = item.container.rotation + this.trunkContainer.rotation;

      this.tweens.add({
        targets: detached,
        x: worldPos.x + vx,
        y: worldPos.y + vy,
        rotation: detached.rotation + (Math.random() - 0.5) * 6,
        alpha: 0,
        duration: 650,
        ease: "Quad.easeIn",
        onComplete: () => detached.destroy(),
      });
    }

    // Tapered rotating oak wood fragments
    for (let i = 0; i < 12; i++) {
      const ang = (i * Math.PI * 2) / 12 + Math.random() * 0.25;
      const shard = this.add.image(TRUNK_CENTER_X, TRUNK_CENTER_Y, "wood_chip");
      shard.setDepth(20);
      shard.setScale(KNIFE_SCALE * (1.8 + Math.random() * 0.8));
      shard.setRotation(ang);

      const speed = 135 + Math.random() * 115;
      this.tweens.add({
        targets: shard,
        x: TRUNK_CENTER_X + Math.cos(ang) * speed,
        y: TRUNK_CENTER_Y + Math.sin(ang) * speed,
        rotation: ang + (Math.random() - 0.5) * 8,
        alpha: 0,
        duration: 560,
        ease: "Quad.easeOut",
        onComplete: () => shard.destroy(),
      });
    }

    this.woodDustEmitter.emitParticleAt(TRUNK_CENTER_X, TRUNK_CENTER_Y, 14);
    this.juice?.spawnSparks(TRUNK_CENTER_X, TRUNK_CENTER_Y, COLOR_TRUNK_BARK, 22, {
      minSpeed: 120,
      maxSpeed: 310,
      minSize: 3,
      maxSize: 5.5,
      gravityY: 180,
      lifeMs: 420,
      shape: "shard",
    });
    this.juice?.microShake(5, 180);
    haptics.win();
  }

  /**
   * Configures and initializes the next level from the shuffled level deck
   */
  public setupTrunkSet(setIndex: number): void {
    this.currentSetIndex = setIndex;
    this.isRoundOver = false;
    this.hitStopTimer = 0;

    if (this.levelDeck.length === 0) {
      this.levelDeck = createShuffledLevelDeck(
        this.mode,
        this.difficulty,
        Math.random,
        this.lastStartingLevelId
      );
      this.lastStartingLevelId = this.levelDeck[0]?.id;
    }

    const deckIdx = setIndex % this.levelDeck.length;
    if (setIndex > 0 && deckIdx === 0) {
      this.levelDeck = createShuffledLevelDeck(
        this.mode,
        this.difficulty,
        Math.random,
        this.currentSetConfig?.id
      );
    }

    const config = this.levelDeck[deckIdx];
    this.currentSetConfig = config;

    // 1. Clear trunk
    this.tweens.killTweensOf(this.trunkContainer);
    this.tweens.killTweensOf(this.trunkShadow);
    this.trunkContainer.removeAll(true);
    this.embeddedKnives = [];

    // 2. Re-add disk with a fresh random starting orientation & elastic pop-in
    const reduced = prefersReducedMotion();
    this.trunkDisk = this.add.image(0, 0, "trunk_wood").setScale(TRUNK_SCALE);
    this.trunkDisk.setVisible(true);
    this.trunkContainer.add(this.trunkDisk);
    this.trunkContainer.setPosition(TRUNK_CENTER_X, TRUNK_CENTER_Y);
    this.trunkContainer.rotation = Math.random() * Math.PI * 2;
    this.trunkShadow.setVisible(true).setPosition(TRUNK_CENTER_X + 4, TRUNK_CENTER_Y + 7);

    if (reduced) {
      this.trunkContainer.setScale(1);
      this.trunkShadow.setScale(TRUNK_SCALE).setAlpha(1);
    } else {
      this.trunkContainer.setScale(0.42);
      this.tweens.add({
        targets: this.trunkContainer,
        scaleX: 1,
        scaleY: 1,
        duration: 240,
        ease: "Back.easeOut",
      });
      this.trunkShadow.setScale(TRUNK_SCALE * 0.45).setAlpha(0.2);
      this.tweens.add({
        targets: this.trunkShadow,
        scaleX: TRUNK_SCALE,
        scaleY: TRUNK_SCALE,
        alpha: 1,
        duration: 240,
        ease: "Back.easeOut",
      });
    }

    // 3. Pre-embed obstacle knives with staggered pop-in
    config.obstacleAnglesDeg.forEach((angleDeg, idx) => {
      const angleRad = (angleDeg * Math.PI) / 180;
      const kc = this.attachKnifeToTrunk("neutral", angleRad, false);
      if (!reduced) {
        kc.setScale(0);
        this.tweens.add({
          targets: kc,
          scaleX: 1,
          scaleY: 1,
          duration: 180,
          delay: 60 + idx * 24,
          ease: "Back.easeOut",
        });
      }
    });

    // 4. Configure rotation profile with randomized initial spin direction
    const spinDirection: 1 | -1 = Math.random() < 0.5 ? 1 : -1;
    this.trunkRotator.reset(config.rotationProfile, spinDirection);
    this.prevTrunkSpeed = this.trunkRotator.getSpeed();

    // 5. Replenish inventories for this level
    this.maxKnivesPerRound = config.playerKnives;
    this.inventories = {
      orange: config.playerKnives,
      blue: config.playerKnives,
    };
    this.callbacks.onKnifeInventoryChange?.(this.inventories, this.maxKnivesPerRound);
    const levelInfo: KnifeLevelInfo = {
      id: config.id,
      name: config.name,
      tier: config.tier,
      roundNumber: setIndex + 1,
      totalLevels: this.levelDeck.length,
    };
    this.callbacks.onSetChange?.(this.currentSetIndex, levelInfo);

    // 6. Reset throw states & ready knives
    this.orangeCanThrow = true;
    this.blueCanThrow = true;

    if (this.flyingOrangeKnife) {
      this.flyingOrangeKnife.destroy();
      this.flyingOrangeKnife = null;
    }
    if (this.flyingBlueKnife) {
      this.flyingBlueKnife.destroy();
      this.flyingBlueKnife = null;
    }

    this.spawnReadyKnife("orange");
    this.spawnReadyKnife("blue");

    // 7. Reset bot timer
    this.botController?.reset(this.difficulty);
  }

  /**
   * Displays round banner text
   */
  private showRoundBanner(text: string): void {
    this.roundBannerText.setText(text);
    this.roundBannerText.setAlpha(0);
    this.roundBannerText.setScale(0.8);

    this.tweens.add({
      targets: this.roundBannerText,
      alpha: 1,
      scale: 1,
      duration: 160,
      ease: "Back.easeOut",
      onComplete: () => {
        this.time.delayedCall(500, () => {
          this.tweens.add({
            targets: this.roundBannerText,
            alpha: 0,
            scale: 0.9,
            duration: 160,
          });
        });
      },
    });
  }

  /**
   * Handles Match Over (WINNING_SCORE points reached)
   */
  private handleGameOver(winner: PlayerRole): void {
    this.isGameOver = true;

    if (this.mode === "bot") {
      if (winner === "orange") {
        soundManager.playVictory();
      } else {
        soundManager.playLose();
      }
    } else {
      soundManager.playVictory();
    }

    this.time.delayedCall(GAME_OVER_MODAL_DELAY_MS, () => {
      this.callbacks.onGameOver?.({
        winner,
        score: this.scores,
      });
      this.callbacks.onLifecycleChange?.("finished");
    });
  }

  public restartGame(
    mode: "1v1" | "bot" = this.mode,
    difficulty: "easy" | "medium" | "hard" = this.difficulty
  ): void {
    this.mode = mode;
    this.difficulty = difficulty;
    this.scores = { orange: 0, blue: 0 };
    this.currentSetIndex = 0;
    this.isRoundOver = false;
    this.isGameOver = false;
    this.isPaused = false;

    if (this.flyingOrangeKnife) {
      this.flyingOrangeKnife.destroy();
      this.flyingOrangeKnife = null;
    }
    if (this.flyingBlueKnife) {
      this.flyingBlueKnife.destroy();
      this.flyingBlueKnife = null;
    }

    if (this.readyOrangeKnife) {
      this.readyOrangeKnife.destroy();
      this.readyOrangeKnife = null;
    }
    if (this.readyBlueKnife) {
      this.readyBlueKnife.destroy();
      this.readyBlueKnife = null;
    }

    this.juice?.reset();
    this.levelDeck = createShuffledLevelDeck(
      this.mode,
      this.difficulty,
      Math.random,
      this.lastStartingLevelId
    );
    this.lastStartingLevelId = this.levelDeck[0]?.id;
    this.currentSetIndex = 0;
    this.setupTrunkSet(0);
    this.callbacks.onScoreChange?.(this.scores);
    this.callbacks.onLifecycleChange?.("playing");
  }

  public pauseGame(): void {
    this.isPaused = true;
  }

  public resumeGame(): void {
    this.isPaused = false;
  }

  private shutdown(): void {
    this.juice?.destroy();
    this.juice = null;
    this.impactGraphics?.destroy();
    this.impactRings = [];
    this.trunkRimGleam?.destroy();
    this.input.off("pointerdown");
    if (this.readyOrangeKnife) this.readyOrangeKnife.destroy();
    if (this.readyBlueKnife) this.readyBlueKnife.destroy();
    if (this.flyingOrangeKnife) this.flyingOrangeKnife.destroy();
    if (this.flyingBlueKnife) this.flyingBlueKnife.destroy();
    this.embeddedKnives = [];
  }
}
