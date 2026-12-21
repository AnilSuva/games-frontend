import Phaser from "phaser";
import {
  ARENA_BOTTOM,
  ARENA_CENTER_X,
  ARENA_CENTER_Y,
  ARENA_HEIGHT,
  ARENA_LEFT,
  ARENA_RIGHT,
  ARENA_TOP,
  ARENA_WIDTH,
  COLOR_ARENA_BORDER,
  COLOR_ARENA_FLOOR,
  COLOR_ARENA_GRID,
  COLOR_BG,
  COLOR_BLUE,
  COLOR_HAZARD_ACTIVE,
  COLOR_HAZARD_AMBER,
  COLOR_HAZARD_WARNING,
  COLOR_ORANGE,
  GAME_HEIGHT,
  GAME_WIDTH,
  PLAYER_MAX_SPEED,
  PLAYER_RADIUS,
} from "../config/balance";
import { DodgeArenaBotController } from "../bot/botController";
import { getCurrentWaveConfig, getLaserSegments } from "../logic/hazards";
import { DodgeArenaSimulation } from "../logic/simulation";
import type {
  BotDifficulty,
  DodgePlayerColor,
  GameMode,
  PlayerInput,
  PlayerSimState,
  SweepingLaserHazard,
} from "../logic/types";
import { dodgeAudio } from "./audio";
import { haptics } from "@/platform/haptics/haptics";
import { ArcadeJuiceController } from "@/games/arcade/common/arcadeJuice";

interface ShockRingFX {
  x: number;
  y: number;
  startRadius: number;
  endRadius: number;
  color: number;
  timer: number;
  duration: number;
  lineWidth: number;
}

interface WallFlashFX {
  edge: "top" | "bottom" | "left" | "right";
  center: number;
  span: number;
  color: number;
  timer: number;
  duration: number;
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

export interface DodgeArenaCallbacks {
  onScoreUpdate?: (score: number) => void;
  onGameOver?: (winner: DodgePlayerColor | "draw") => void;
  onLivesUpdate?: (lives: { orange: number; blue: number }) => void;
  onWaveUpdate?: (wave: number) => void;
  onSceneReady?: () => void;
}

export interface OnlineDodgeCallbacks {
  sendInput?: (dx: number, dy: number, seq: number, x?: number, y?: number) => void;
  sendGameEvent?: (event: string, data?: unknown) => void;
  myRole?: DodgePlayerColor;
  isHost?: boolean;
}

export interface SceneInitData {
  mode: GameMode;
  difficulty?: BotDifficulty;
  callbacks: DodgeArenaCallbacks;
  localPlayerRole?: DodgePlayerColor;
  isHost?: boolean;
  online?: OnlineDodgeCallbacks;
  seed?: number;
  autoStart?: boolean;
}

export class DodgeArenaScene extends Phaser.Scene {
  private mode: GameMode = "1v1";
  private difficulty: BotDifficulty = "medium";
  private callbacks!: DodgeArenaCallbacks;
  private localPlayerRole: DodgePlayerColor = "orange";
  private isHost = true;
  private onlineConfig: OnlineDodgeCallbacks | null = null;

  // Simulation & Bot
  public simulation!: DodgeArenaSimulation;
  private botController: DodgeArenaBotController | null = null;

  // Keyboard inputs
  private orangeKeyInput: PlayerInput = { dx: 0, dy: 0 };
  private blueKeyInput: PlayerInput = { dx: 0, dy: 0 };

  // Mouse inputs (Click or Click-and-Hold steering)
  private orangeMouseInput: PlayerInput = { dx: 0, dy: 0 };
  private blueMouseInput: PlayerInput = { dx: 0, dy: 0 };
  private isPointerDown = false;
  private currentPointerPos = { x: 0, y: 0 };
  private activePointerType: "mouse" | "touch" = "mouse";

  // Touch inputs (Virtual joystick)
  private orangeTouchInput: PlayerInput = { dx: 0, dy: 0 };
  private blueTouchInput: PlayerInput = { dx: 0, dy: 0 };
  private orangePointerId: number | null = null;
  private bluePointerId: number | null = null;
  private orangeTouchOrigin: { x: number; y: number } | null = null;
  private blueTouchOrigin: { x: number; y: number } | null = null;

  // Remote network input (Online mode)
  private remoteInput: PlayerInput = { dx: 0, dy: 0 };

  // Keyboard keys
  private keysWASD!: {
    w: Phaser.Input.Keyboard.Key;
    a: Phaser.Input.Keyboard.Key;
    s: Phaser.Input.Keyboard.Key;
    d: Phaser.Input.Keyboard.Key;
  };
  private keysArrows!: Phaser.Types.Input.Keyboard.CursorKeys;

  // Visual Graphics layers
  private arenaGraphics!: Phaser.GameObjects.Graphics;
  private ambientGraphics!: Phaser.GameObjects.Graphics;
  private hazardGraphics!: Phaser.GameObjects.Graphics;
  private playerGraphics!: Phaser.GameObjects.Graphics;
  private fxGraphics!: Phaser.GameObjects.Graphics;
  private touchControlsGraphics!: Phaser.GameObjects.Graphics;

  // Visual Effects state
  private juice: ArcadeJuiceController | null = null;
  private prevBouncerVels = new Map<string, { vx: number; vy: number }>();
  private prevActiveLasers = new Map<string, SweepingLaserHazard>();
  private shockRings: ShockRingFX[] = [];
  private wallFlashes: WallFlashFX[] = [];
  private sceneTimeSec = 0;
  private playerSpawnProgress = 1;
  private lastBounceAudioAt = 0;

  private damageFlashTimers: { orange: number; blue: number } = { orange: 0, blue: 0 };
  private waveBanner: { wave: number; subtitle: string; timer: number; duration: number } | null = null;
  private waveText: Phaser.GameObjects.Text | null = null;
  private waveSubText: Phaser.GameObjects.Text | null = null;

  // Online network sequence & input rate throttle
  private inputSequence = 0;
  private lastSentInput: { dx: number; dy: number } = { dx: 0, dy: 0 };
  private lastInputSendTime = 0;
  private onWindowBlur?: () => void;
  private onVisibilityChange?: () => void;
  private onScaleResize?: () => void;

  // State flags
  private isPaused = false;
  public isMatchStarted = false;

  constructor() {
    super({ key: "DodgeArenaScene" });
  }

  public init(data: SceneInitData): void {
    this.mode = data.mode ?? "1v1";
    this.difficulty = data.difficulty ?? "medium";
    this.callbacks = data.callbacks ?? {};
    this.onlineConfig = data.online ?? null;
    this.localPlayerRole = data.online?.myRole ?? data.localPlayerRole ?? "orange";
    this.isHost =
      this.mode !== "online" ||
      (data.isHost ?? data.online?.isHost ?? (this.localPlayerRole === "orange"));

    const seed = data.seed ?? Math.floor(Math.random() * 1000000);
    this.simulation = new DodgeArenaSimulation(seed);

    if (this.mode === "bot") {
      this.botController = new DodgeArenaBotController("blue", this.difficulty);
    } else {
      this.botController = null;
    }

    this.isPaused = false;
    this.isMatchStarted = Boolean(data.autoStart);
    this.orangeKeyInput = { dx: 0, dy: 0 };
    this.blueKeyInput = { dx: 0, dy: 0 };
    this.orangeMouseInput = { dx: 0, dy: 0 };
    this.blueMouseInput = { dx: 0, dy: 0 };
    this.orangeTouchInput = { dx: 0, dy: 0 };
    this.blueTouchInput = { dx: 0, dy: 0 };
    this.remoteInput = { dx: 0, dy: 0 };
    this.orangePointerId = null;
    this.bluePointerId = null;
    this.orangeTouchOrigin = null;
    this.blueTouchOrigin = null;
    this.isPointerDown = false;
    this.inputSequence = 0;
    this.lastSentInput = { dx: 0, dy: 0 };
    this.lastInputSendTime = 0;
    this.prevBouncerVels.clear();
    this.prevActiveLasers.clear();
    this.shockRings = [];
    this.wallFlashes = [];
    this.sceneTimeSec = 0;
    this.playerSpawnProgress = this.isMatchStarted ? 0 : 1;
    this.lastBounceAudioAt = 0;
    this.damageFlashTimers = { orange: 0, blue: 0 };
    this.waveBanner = null;
  }

  public create(): void {
    // 1. Setup Graphics Layers
    this.arenaGraphics = this.add.graphics().setDepth(0);
    this.ambientGraphics = this.add.graphics().setDepth(1);
    this.hazardGraphics = this.add.graphics().setDepth(10);
    this.playerGraphics = this.add.graphics().setDepth(20);
    this.fxGraphics = this.add.graphics().setDepth(25);
    this.touchControlsGraphics = this.add.graphics().setDepth(30);
    this.juice = new ArcadeJuiceController(this, {
      trailDepth: 19,
      sparkDepth: 25,
    });

    // Wave announcement banner text
    this.waveText = this.add
      .text(GAME_WIDTH / 2, GAME_HEIGHT / 2 - 8, "", {
        fontFamily: "monospace, system-ui, sans-serif",
        fontSize: "24px",
        fontStyle: "bold",
        color: "#fbbf24",
        stroke: "#0f172a",
        strokeThickness: 5,
        shadow: {
          offsetX: 0,
          offsetY: 0,
          color: "#f59e0b",
          blur: 16,
          fill: true,
        },
      })
      .setOrigin(0.5)
      .setDepth(26)
      .setVisible(false);

    this.waveSubText = this.add
      .text(GAME_WIDTH / 2, GAME_HEIGHT / 2 + 15, "", {
        fontFamily: "monospace, system-ui, sans-serif",
        fontSize: "11px",
        fontStyle: "bold",
        color: "#fed7aa",
        stroke: "#0f172a",
        strokeThickness: 3,
      })
      .setOrigin(0.5)
      .setDepth(26)
      .setVisible(false);

    // 2. Render Arena Geometry
    this.drawArena();
    this.drawAmbientArena();

    // 3. Setup Input Handlers (Keyboard, Mouse, Touch)
    this.setupInputHandlers();

    // 4. Handle Canvas Resize Events
    this.onScaleResize = () => {
      this.drawArena();
    };
    this.scale.on("resize", this.onScaleResize);

    // Notify initial state
    this.callbacks.onLivesUpdate?.({
      orange: this.simulation.state.players.orange.lives,
      blue: this.simulation.state.players.blue.lives,
    });
    this.callbacks.onWaveUpdate?.(this.simulation.state.wave);

    // Initial render of players
    this.drawPlayers();

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, this.shutdown, this);
    this.events.once(Phaser.Scenes.Events.DESTROY, this.shutdown, this);

    this.callbacks.onSceneReady?.();
  }

  public startMatch(): void {
    this.isMatchStarted = true;
    this.isPaused = false;
    this.triggerSpawnEffects();
  }

  public pauseGame(): void {
    this.isPaused = true;
  }

  public resumeGame(): void {
    this.isPaused = false;
  }

  public restartGame(
    mode?: GameMode,
    difficulty?: BotDifficulty,
    seed?: number,
    autoStart?: boolean
  ): void {
    if (mode) this.mode = mode;
    if (difficulty) {
      this.difficulty = difficulty;
      this.botController?.setDifficulty(difficulty);
    }

    this.simulation.reset(seed ?? Math.floor(Math.random() * 1000000));
    this.botController?.reset();

    this.orangeKeyInput = { dx: 0, dy: 0 };
    this.blueKeyInput = { dx: 0, dy: 0 };
    this.orangeMouseInput = { dx: 0, dy: 0 };
    this.blueMouseInput = { dx: 0, dy: 0 };
    this.orangeTouchInput = { dx: 0, dy: 0 };
    this.blueTouchInput = { dx: 0, dy: 0 };
    this.remoteInput = { dx: 0, dy: 0 };
    this.orangePointerId = null;
    this.bluePointerId = null;
    this.orangeTouchOrigin = null;
    this.blueTouchOrigin = null;
    this.isPointerDown = false;
    this.prevBouncerVels.clear();
    this.prevActiveLasers.clear();
    this.shockRings = [];
    this.wallFlashes = [];
    this.juice?.reset();
    this.damageFlashTimers = { orange: 0, blue: 0 };
    this.waveBanner = null;
    this.waveText?.setVisible(false);
    this.waveSubText?.setVisible(false);

    this.isPaused = false;
    this.isMatchStarted = autoStart ?? this.mode !== "online";
    this.playerSpawnProgress = this.isMatchStarted ? 0 : 1;
    this.inputSequence = 0;
    this.lastSentInput = { dx: 0, dy: 0 };
    this.lastInputSendTime = 0;

    if (this.isMatchStarted) {
      this.triggerSpawnEffects();
    }
    this.drawArena();
    this.drawHazards();
    this.drawPlayers();
    this.drawFX();

    this.callbacks.onLivesUpdate?.({
      orange: this.simulation.state.players.orange.lives,
      blue: this.simulation.state.players.blue.lives,
    });
    this.callbacks.onWaveUpdate?.(this.simulation.state.wave);
  }

  public update(_time: number, delta: number): void {
    const dt = Math.min(delta / 1000, 0.05); // Clamp dt to prevent tunneling on lag spike
    this.sceneTimeSec += dt;
    this.stepVisualFX(dt);

    if (this.isPaused || !this.isMatchStarted) {
      this.drawAmbientArena();
      this.drawHazards();
      this.drawPlayers();
      this.drawFX();
      this.juice?.update(_time, delta);
      return;
    }

    // 1. Poll Desktop Keyboard
    this.pollKeyboard();

    // 2. Poll Mouse Click & Hold Steering
    if (this.isPointerDown && this.activePointerType === "mouse") {
      this.updateMouseSteering(this.currentPointerPos.x, this.currentPointerPos.y);
    }

    // 3. Resolve Inputs for Orange and Blue
    const pickInput = (key: PlayerInput, touch: PlayerInput, mouse: PlayerInput): PlayerInput => ({
      dx: key.dx !== 0 ? key.dx : touch.dx !== 0 ? touch.dx : mouse.dx,
      dy: key.dy !== 0 ? key.dy : touch.dy !== 0 ? touch.dy : mouse.dy,
    });

    const combinedKeyInput: PlayerInput = {
      dx: this.orangeKeyInput.dx !== 0 ? this.orangeKeyInput.dx : this.blueKeyInput.dx,
      dy: this.orangeKeyInput.dy !== 0 ? this.orangeKeyInput.dy : this.blueKeyInput.dy,
    };

    let finalOrangeInput: PlayerInput;
    let finalBlueInput: PlayerInput;

    if (this.mode === "1v1") {
      finalOrangeInput = pickInput(this.orangeKeyInput, this.orangeTouchInput, this.orangeMouseInput);
      finalBlueInput = pickInput(this.blueKeyInput, this.blueTouchInput, this.blueMouseInput);
    } else if (this.mode === "bot") {
      finalOrangeInput = pickInput(combinedKeyInput, this.orangeTouchInput, this.orangeMouseInput);
      finalBlueInput = this.botController?.update(this.simulation.state, dt) ?? { dx: 0, dy: 0 };
    } else {
      // Online mode: Local player controls their assigned character with WASD, Arrow Keys, Touch, or Mouse
      const localTouch =
        this.localPlayerRole === "orange" ? this.orangeTouchInput : this.blueTouchInput;
      const localMouse =
        this.localPlayerRole === "orange" ? this.orangeMouseInput : this.blueMouseInput;

      const localInput = pickInput(combinedKeyInput, localTouch, localMouse);

      if (this.localPlayerRole === "orange") {
        finalOrangeInput = localInput;
        finalBlueInput = this.remoteInput;
      } else {
        finalOrangeInput = this.remoteInput;
        finalBlueInput = localInput;
      }

      // Send local input across network if player is alive (or send final stop on elimination)
      const localPlayer = this.simulation.state.players[this.localPlayerRole];
      if (localPlayer?.isAlive) {
        this.sendOnlineInput(localInput, _time);
      } else if (this.lastSentInput.dx !== 0 || this.lastSentInput.dy !== 0) {
        this.sendOnlineInput({ dx: 0, dy: 0 }, _time);
      }
    }

    // 4. Step pure simulation
    const events = this.simulation.step(dt, finalOrangeInput, finalBlueInput);

    // 5. Handle Simulation Events (Audio, Cosmetic FX & Callbacks)
    for (const ev of events) {
      if (ev.type === "player_hit") {
        dodgeAudio.playHit();
        haptics.impact();
        this.juice?.microShake(3.8, 150);
        const playerRole = ev.data.player as DodgePlayerColor;
        this.damageFlashTimers[playerRole] = 0.18;
        const hitPlayer = this.simulation.state.players[playerRole];
        if (hitPlayer) {
          this.spawnHitEffects(hitPlayer.x, hitPlayer.y, playerRole);
        }
        this.callbacks.onLivesUpdate?.({
          orange: this.simulation.state.players.orange.lives,
          blue: this.simulation.state.players.blue.lives,
        });
      } else if (ev.type === "player_eliminated") {
        dodgeAudio.playEliminated();
        haptics.error();
        this.juice?.microShake(5.5, 190);
        const playerRole = ev.data.player as DodgePlayerColor;
        this.juice?.clearTrail(playerRole === "orange" ? "da-orange" : "da-blue");
        const elimPlayer = this.simulation.state.players[playerRole];
        if (elimPlayer) {
          this.spawnEliminationEffects(elimPlayer.x, elimPlayer.y, playerRole);
        }
      } else if (ev.type === "hazard_spawned") {
        dodgeAudio.playWarning();
      } else if (ev.type === "hazard_activated") {
        dodgeAudio.playImpact();
        const hazard = ev.data.hazard as import("../logic/types").Hazard | undefined;
        if (hazard?.type === "sweeping-laser") {
          const segs = getLaserSegments(hazard);
          for (const seg of segs) {
            this.juice?.spawnSparks(seg.x1, seg.y1, COLOR_HAZARD_ACTIVE, 5, {
              minSpeed: 55,
              maxSpeed: 140,
              lifeMs: 240,
              shape: "spark",
            });
            this.juice?.spawnSparks(seg.x2, seg.y2, 0xffffff, 5, {
              minSpeed: 55,
              maxSpeed: 140,
              lifeMs: 240,
              shape: "spark",
            });
          }
          if (hazard.orientation === "horizontal") {
            this.spawnWallFlash(
              hazard.direction === 1 ? "top" : "bottom",
              ARENA_CENTER_X,
              ARENA_WIDTH * 0.78,
              COLOR_HAZARD_ACTIVE,
              0.28
            );
          } else {
            this.spawnWallFlash(
              hazard.direction === 1 ? "left" : "right",
              ARENA_CENTER_Y,
              ARENA_HEIGHT * 0.78,
              COLOR_HAZARD_ACTIVE,
              0.28
            );
          }
          this.juice?.microShake(2.2, 85);
        } else if (hazard?.type === "falling-strike") {
          this.spawnShockRing(
            hazard.x,
            hazard.y,
            hazard.radius * 0.4,
            hazard.radius * 1.25,
            COLOR_HAZARD_ACTIVE,
            0.34,
            3
          );
          this.juice?.spawnSparks(hazard.x, hazard.y, COLOR_HAZARD_ACTIVE, 14, {
            minSpeed: 90,
            maxSpeed: 220,
            lifeMs: 320,
            shape: "shard",
          });
          this.juice?.spawnSparks(hazard.x, hazard.y, 0xfef08a, 8, {
            minSpeed: 70,
            maxSpeed: 165,
            lifeMs: 250,
            shape: "spark",
          });
          this.juice?.microShake(2.8, 95);
        } else if (hazard?.type === "bouncing-hazard") {
          const moveAngle = Math.atan2(hazard.vy, hazard.vx);
          this.spawnShockRing(hazard.x, hazard.y, 6, 26, 0xfbbf24, 0.25, 2);
          this.juice?.spawnSparks(hazard.x, hazard.y, 0xfbbf24, 9, {
            angleRad: moveAngle,
            spreadRad: Math.PI * 0.65,
            minSpeed: 65,
            maxSpeed: 160,
            lifeMs: 260,
            shape: "spark",
          });
        }
      } else if (ev.type === "wave_advanced") {
        const wave = ev.data.wave as number;
        const rawName = (ev.data.name as string | undefined) ?? getCurrentWaveConfig(this.simulation.state.matchTimeMs).name;
        const subtitle = rawName.includes(" - ") ? rawName.split(" - ")[1].toUpperCase() : rawName.toUpperCase();
        this.waveBanner = { wave, subtitle, timer: 1.6, duration: 1.6 };
        dodgeAudio.playWaveAdvance();
        this.callbacks.onWaveUpdate?.(wave);
      } else if (ev.type === "game_over") {
        const winner = ev.data.winner as DodgePlayerColor | "draw";
        if (winner === "draw") {
          haptics.error();
          dodgeAudio.playDefeat();
        } else if (this.mode === "online") {
          if (winner === this.localPlayerRole) {
            haptics.win();
            dodgeAudio.playVictory();
          } else {
            haptics.error();
            dodgeAudio.playDefeat();
          }
        } else if (this.mode === "bot") {
          if (winner === "orange") {
            haptics.win();
            dodgeAudio.playVictory();
          } else {
            haptics.error();
            dodgeAudio.playDefeat();
          }
        } else {
          haptics.win();
          dodgeAudio.playVictory();
        }
        this.callbacks.onGameOver?.(winner);
      }
    }

    // 6. Update Visual Effects, Bouncer Wall-Bounce Sparks, Laser Completion & Player Trails
    const activeBouncerIds = new Set<string>();
    const activeLaserIds = new Set<string>();
    for (const h of this.simulation.state.hazards) {
      if (h.type === "bouncing-hazard" && h.phase === "active") {
        activeBouncerIds.add(h.id);
        const prev = this.prevBouncerVels.get(h.id);
        if (prev && (prev.vx * h.vx < 0 || prev.vy * h.vy < 0)) {
          if (this.sceneTimeSec - this.lastBounceAudioAt > 0.08) {
            dodgeAudio.playBounce();
            this.lastBounceAudioAt = this.sceneTimeSec;
          }
          if (prev.vx * h.vx < 0) {
            this.spawnWallFlash(h.vx > 0 ? "left" : "right", h.y, 44, 0xfef08a, 0.24);
          }
          if (prev.vy * h.vy < 0) {
            this.spawnWallFlash(h.vy > 0 ? "top" : "bottom", h.x, 44, 0xfef08a, 0.24);
          }
          this.juice?.spawnSparks(h.x, h.y, 0xfef08a, 8, {
            minSpeed: 55,
            maxSpeed: 145,
            lifeMs: 240,
            shape: "spark",
          });
        }
        this.prevBouncerVels.set(h.id, { vx: h.vx, vy: h.vy });
      } else if (h.type === "sweeping-laser" && h.phase === "active") {
        activeLaserIds.add(h.id);
        this.prevActiveLasers.set(h.id, { ...h });
      }
    }
    for (const id of Array.from(this.prevBouncerVels.keys())) {
      if (!activeBouncerIds.has(id)) {
        this.prevBouncerVels.delete(id);
      }
    }
    for (const [id, lastLaser] of Array.from(this.prevActiveLasers.entries())) {
      if (!activeLaserIds.has(id)) {
        // Laser finished its sweep at the last tile: flash exit wall & dissipate sparks
        const finalSegs = getLaserSegments(lastLaser, lastLaser.targetCoord);
        for (const seg of finalSegs) {
          this.juice?.spawnSparks((seg.x1 + seg.x2) / 2, (seg.y1 + seg.y2) / 2, COLOR_HAZARD_AMBER, 4, {
            minSpeed: 40,
            maxSpeed: 110,
            lifeMs: 200,
            shape: "spark",
          });
        }
        if (lastLaser.orientation === "horizontal") {
          this.spawnWallFlash(
            lastLaser.direction === 1 ? "bottom" : "top",
            ARENA_CENTER_X,
            ARENA_WIDTH * 0.78,
            COLOR_HAZARD_AMBER,
            0.24
          );
        } else {
          this.spawnWallFlash(
            lastLaser.direction === 1 ? "right" : "left",
            ARENA_CENTER_Y,
            ARENA_HEIGHT * 0.78,
            COLOR_HAZARD_AMBER,
            0.24
          );
        }
        this.prevActiveLasers.delete(id);
      }
    }

    if (this.damageFlashTimers.orange > 0) {
      this.damageFlashTimers.orange -= dt;
    }
    if (this.damageFlashTimers.blue > 0) {
      this.damageFlashTimers.blue -= dt;
    }

    const orangePlayer = this.simulation.state.players.orange;
    if (orangePlayer.isAlive && Math.hypot(orangePlayer.vx, orangePlayer.vy) > 20) {
      this.juice?.updateTrail("da-orange", orangePlayer.x, orangePlayer.y, COLOR_ORANGE, 9, PLAYER_RADIUS * 0.72, 220);
    }
    const bluePlayer = this.simulation.state.players.blue;
    if (bluePlayer.isAlive && Math.hypot(bluePlayer.vx, bluePlayer.vy) > 20) {
      this.juice?.updateTrail("da-blue", bluePlayer.x, bluePlayer.y, COLOR_BLUE, 9, PLAYER_RADIUS * 0.72, 220);
    }

    if (this.waveBanner) {
      this.waveBanner.timer -= dt;
      if (this.waveBanner.timer <= 0) {
        this.waveBanner = null;
        this.waveText?.setVisible(false);
        this.waveSubText?.setVisible(false);
      } else {
        const progress = 1 - this.waveBanner.timer / this.waveBanner.duration;
        const alpha = Math.sin(progress * Math.PI);
        const scalePop = 0.92 + 0.14 * Math.sin(Math.min(1, progress * 2.2) * Math.PI * 0.5);
        this.waveText?.setText(`WAVE ${this.waveBanner.wave}`);
        this.waveText?.setAlpha(alpha);
        this.waveText?.setScale(scalePop);
        this.waveText?.setVisible(true);

        this.waveSubText?.setText(this.waveBanner.subtitle);
        this.waveSubText?.setAlpha(alpha * 0.92);
        this.waveSubText?.setScale(scalePop);
        this.waveSubText?.setVisible(true);
      }
    }

    // 7. Render Updated Frame
    this.drawAmbientArena();
    this.drawHazards();
    this.drawPlayers();
    this.drawFX();
    this.drawTouchControls();
    this.juice?.update(_time, delta);
  }

  public applyRemoteInput(
    role: DodgePlayerColor,
    input: PlayerInput & { x?: number; y?: number }
  ): void {
    if (this.mode !== "online") return;
    if (role === this.localPlayerRole) return;
    this.remoteInput = { dx: input.dx, dy: input.dy };

    if (typeof input.x === "number" && typeof input.y === "number") {
      const remotePlayer = this.simulation.state.players[role];
      if (remotePlayer && remotePlayer.isAlive) {
        const clampedX = Phaser.Math.Clamp(
          input.x,
          ARENA_LEFT + PLAYER_RADIUS,
          ARENA_RIGHT - PLAYER_RADIUS
        );
        const clampedY = Phaser.Math.Clamp(
          input.y,
          ARENA_TOP + PLAYER_RADIUS,
          ARENA_BOTTOM - PLAYER_RADIUS
        );
        const dist = Math.hypot(clampedX - remotePlayer.x, clampedY - remotePlayer.y);
        if (dist > 48) {
          remotePlayer.x = clampedX;
          remotePlayer.y = clampedY;
        } else if (dist > 4) {
          remotePlayer.x += (clampedX - remotePlayer.x) * 0.25;
          remotePlayer.y += (clampedY - remotePlayer.y) * 0.25;
        }
      }
    }
  }

  private sendOnlineInput(input: PlayerInput, now: number): void {
    if (!this.onlineConfig?.sendInput) return;

    const timeSinceLast = now - this.lastInputSendTime;
    const hasChanged =
      Math.abs(input.dx - this.lastSentInput.dx) > 0.05 ||
      Math.abs(input.dy - this.lastSentInput.dy) > 0.05;
    const isStopping =
      input.dx === 0 &&
      input.dy === 0 &&
      (this.lastSentInput.dx !== 0 || this.lastSentInput.dy !== 0);
    const isMoving = input.dx !== 0 || input.dy !== 0;

    // Cap continuous updates at ~25Hz (40ms) to stay safely below server rate limit (35/s),
    // allow quick stop transitions (>=16ms), and avoid sending {0,0} spam when idle.
    const shouldSend =
      (isStopping && timeSinceLast >= 16) ||
      (hasChanged && timeSinceLast >= 40) ||
      (isMoving && timeSinceLast >= 150);

    if (shouldSend) {
      this.inputSequence++;
      this.lastSentInput = { dx: input.dx, dy: input.dy };
      this.lastInputSendTime = now;
      const localPlayer = this.simulation.state.players[this.localPlayerRole];
      this.onlineConfig.sendInput(
        input.dx,
        input.dy,
        this.inputSequence,
        localPlayer?.x,
        localPlayer?.y
      );
    }
  }

  private pollKeyboard(): void {
    // Orange WASD
    let odx = 0;
    let ody = 0;
    if (this.keysWASD) {
      if (this.keysWASD.w.isDown) ody -= 1;
      if (this.keysWASD.s.isDown) ody += 1;
      if (this.keysWASD.a.isDown) odx -= 1;
      if (this.keysWASD.d.isDown) odx += 1;
    }
    this.orangeKeyInput = { dx: odx, dy: ody };

    // Blue Arrow keys
    let bdx = 0;
    let bdy = 0;
    if (this.keysArrows) {
      if (this.keysArrows.up.isDown) bdy -= 1;
      if (this.keysArrows.down.isDown) bdy += 1;
      if (this.keysArrows.left.isDown) bdx -= 1;
      if (this.keysArrows.right.isDown) bdx += 1;
    }
    this.blueKeyInput = { dx: bdx, dy: bdy };
  }

  private updateMouseSteering(px: number, py: number): void {
    const clampedX = Phaser.Math.Clamp(px, ARENA_LEFT + PLAYER_RADIUS, ARENA_RIGHT - PLAYER_RADIUS);
    const clampedY = Phaser.Math.Clamp(py, ARENA_TOP + PLAYER_RADIUS, ARENA_BOTTOM - PLAYER_RADIUS);

    if (this.mode === "1v1") {
      // Split arena: bottom half steers Orange, top half steers Blue
      if (py > GAME_HEIGHT / 2) {
        const orange = this.simulation.state.players.orange;
        if (orange.isAlive) {
          const dx = clampedX - orange.x;
          const dy = clampedY - orange.y;
          const dist = Math.hypot(dx, dy);
          if (dist > 8) {
            const speed = Math.min(1.0, dist / 40);
            this.orangeMouseInput = { dx: (dx / dist) * speed, dy: (dy / dist) * speed };
          } else {
            this.orangeMouseInput = { dx: 0, dy: 0 };
          }
        }
      } else {
        const blue = this.simulation.state.players.blue;
        if (blue.isAlive) {
          const dx = clampedX - blue.x;
          const dy = clampedY - blue.y;
          const dist = Math.hypot(dx, dy);
          if (dist > 8) {
            const speed = Math.min(1.0, dist / 40);
            this.blueMouseInput = { dx: (dx / dist) * speed, dy: (dy / dist) * speed };
          } else {
            this.blueMouseInput = { dx: 0, dy: 0 };
          }
        }
      }
    } else if (this.mode === "bot") {
      // Human controls Orange
      const orange = this.simulation.state.players.orange;
      if (orange.isAlive) {
        const dx = clampedX - orange.x;
        const dy = clampedY - orange.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 8) {
          const speed = Math.min(1.0, dist / 40);
          this.orangeMouseInput = { dx: (dx / dist) * speed, dy: (dy / dist) * speed };
        } else {
          this.orangeMouseInput = { dx: 0, dy: 0 };
        }
      }
    } else {
      // Online mode: controls assigned role
      const targetRole = this.localPlayerRole;
      const target = this.simulation.state.players[targetRole];
      if (target && target.isAlive) {
        const dx = clampedX - target.x;
        const dy = clampedY - target.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 8) {
          const speed = Math.min(1.0, dist / 40);
          const input = { dx: (dx / dist) * speed, dy: (dy / dist) * speed };
          if (targetRole === "orange") {
            this.orangeMouseInput = input;
          } else {
            this.blueMouseInput = input;
          }
        } else {
          if (targetRole === "orange") {
            this.orangeMouseInput = { dx: 0, dy: 0 };
          } else {
            this.blueMouseInput = { dx: 0, dy: 0 };
          }
        }
      }
    }
  }

  private setupInputHandlers(): void {
    // 1. Keyboard
    if (this.input.keyboard) {
      this.keysWASD = {
        w: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.W),
        a: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.A),
        s: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.S),
        d: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.D),
      };
      this.keysArrows = this.input.keyboard.createCursorKeys();
    }

    // 2. Mouse & Multi-touch Pointers
    const maxRadius = 45;

    this.input.on("pointerdown", (pointer: Phaser.Input.Pointer) => {
      this.activePointerType = pointer.wasTouch ? "touch" : "mouse";
      this.currentPointerPos = { x: pointer.x, y: pointer.y };

      if (this.activePointerType === "touch") {
        if (this.mode === "1v1") {
          if (pointer.y > GAME_HEIGHT / 2 && this.orangePointerId === null) {
            this.orangePointerId = pointer.id;
            this.orangeTouchOrigin = { x: pointer.x, y: pointer.y };
            this.orangeTouchInput = { dx: 0, dy: 0 };
          } else if (pointer.y <= GAME_HEIGHT / 2 && this.bluePointerId === null) {
            this.bluePointerId = pointer.id;
            this.blueTouchOrigin = { x: pointer.x, y: pointer.y };
            this.blueTouchInput = { dx: 0, dy: 0 };
          }
        } else if (this.mode === "online" && this.localPlayerRole === "blue") {
          if (this.bluePointerId === null) {
            this.bluePointerId = pointer.id;
            this.blueTouchOrigin = { x: pointer.x, y: pointer.y };
            this.blueTouchInput = { dx: 0, dy: 0 };
          }
        } else {
          if (this.orangePointerId === null) {
            this.orangePointerId = pointer.id;
            this.orangeTouchOrigin = { x: pointer.x, y: pointer.y };
            this.orangeTouchInput = { dx: 0, dy: 0 };
          }
        }
      } else {
        this.isPointerDown = true;
        this.updateMouseSteering(pointer.x, pointer.y);
      }
    });

    this.input.on("pointermove", (pointer: Phaser.Input.Pointer) => {
      this.currentPointerPos = { x: pointer.x, y: pointer.y };

      if (pointer.wasTouch) {
        if (pointer.id === this.orangePointerId && this.orangeTouchOrigin) {
          const deltaX = pointer.x - this.orangeTouchOrigin.x;
          const deltaY = pointer.y - this.orangeTouchOrigin.y;
          const dist = Math.hypot(deltaX, deltaY);
          if (dist > 6) {
            const clampedDist = Math.min(dist, maxRadius);
            this.orangeTouchInput = {
              dx: (deltaX / dist) * (clampedDist / maxRadius),
              dy: (deltaY / dist) * (clampedDist / maxRadius),
            };
          } else {
            this.orangeTouchInput = { dx: 0, dy: 0 };
          }
        } else if (pointer.id === this.bluePointerId && this.blueTouchOrigin) {
          const deltaX = pointer.x - this.blueTouchOrigin.x;
          const deltaY = pointer.y - this.blueTouchOrigin.y;
          const dist = Math.hypot(deltaX, deltaY);
          if (dist > 6) {
            const clampedDist = Math.min(dist, maxRadius);
            this.blueTouchInput = {
              dx: (deltaX / dist) * (clampedDist / maxRadius),
              dy: (deltaY / dist) * (clampedDist / maxRadius),
            };
          } else {
            this.blueTouchInput = { dx: 0, dy: 0 };
          }
        }
      } else if (this.isPointerDown) {
        this.updateMouseSteering(pointer.x, pointer.y);
      }
    });

    const endPointer = (pointer: Phaser.Input.Pointer) => {
      let clearedTouch = false;
      if (pointer.id === this.orangePointerId) {
        this.orangePointerId = null;
        this.orangeTouchOrigin = null;
        this.orangeTouchInput = { dx: 0, dy: 0 };
        clearedTouch = true;
      }
      if (pointer.id === this.bluePointerId) {
        this.bluePointerId = null;
        this.blueTouchOrigin = null;
        this.blueTouchInput = { dx: 0, dy: 0 };
        clearedTouch = true;
      }
      if (!pointer.wasTouch && !clearedTouch) {
        this.isPointerDown = false;
        this.orangeMouseInput = { dx: 0, dy: 0 };
        this.blueMouseInput = { dx: 0, dy: 0 };
      }
    };

    this.input.on("pointerup", endPointer);
    this.input.on("pointerupoutside", endPointer);
    this.input.on("pointercancel", endPointer);

    if (typeof window !== "undefined") {
      this.onWindowBlur = () => this.resetAllLocalInputs();
      this.onVisibilityChange = () => {
        if (document.hidden) {
          this.resetAllLocalInputs();
        }
      };
      window.addEventListener("blur", this.onWindowBlur);
      document.addEventListener("visibilitychange", this.onVisibilityChange);
    }
  }

  private resetAllLocalInputs(): void {
    this.orangeKeyInput = { dx: 0, dy: 0 };
    this.blueKeyInput = { dx: 0, dy: 0 };
    this.orangeMouseInput = { dx: 0, dy: 0 };
    this.blueMouseInput = { dx: 0, dy: 0 };
    this.orangeTouchInput = { dx: 0, dy: 0 };
    this.blueTouchInput = { dx: 0, dy: 0 };
    this.orangePointerId = null;
    this.bluePointerId = null;
    this.orangeTouchOrigin = null;
    this.blueTouchOrigin = null;
    this.isPointerDown = false;
  }

  private shutdown(): void {
    if (this.onScaleResize) {
      this.scale.off("resize", this.onScaleResize);
      this.onScaleResize = undefined;
    }
    if (typeof window !== "undefined") {
      if (this.onWindowBlur) {
        window.removeEventListener("blur", this.onWindowBlur);
        this.onWindowBlur = undefined;
      }
      if (this.onVisibilityChange) {
        document.removeEventListener("visibilitychange", this.onVisibilityChange);
        this.onVisibilityChange = undefined;
      }
    }
    this.resetAllLocalInputs();
    this.prevBouncerVels.clear();
    this.prevActiveLasers.clear();
    this.shockRings = [];
    this.wallFlashes = [];
    this.juice?.destroy();
    this.juice = null;
  }

  private triggerSpawnEffects(): void {
    this.playerSpawnProgress = 0;
    const orange = this.simulation.state.players.orange;
    const blue = this.simulation.state.players.blue;
    this.spawnShockRing(orange.x, orange.y, 6, PLAYER_RADIUS + 18, COLOR_ORANGE, 0.36, 2.5);
    this.spawnShockRing(blue.x, blue.y, 6, PLAYER_RADIUS + 18, COLOR_BLUE, 0.36, 2.5);
  }

  private spawnShockRing(
    x: number,
    y: number,
    startRadius: number,
    endRadius: number,
    color: number,
    duration = 0.32,
    lineWidth = 2.5
  ): void {
    this.shockRings.push({
      x,
      y,
      startRadius,
      endRadius,
      color,
      timer: duration,
      duration,
      lineWidth,
    });
  }

  private spawnWallFlash(
    edge: "top" | "bottom" | "left" | "right",
    center: number,
    span: number,
    color: number,
    duration = 0.24
  ): void {
    this.wallFlashes.push({ edge, center, span, color, timer: duration, duration });
  }

  private stepVisualFX(dt: number): void {
    if (this.playerSpawnProgress < 1) {
      this.playerSpawnProgress = Math.min(1, this.playerSpawnProgress + dt / 0.34);
    }
    for (let i = this.shockRings.length - 1; i >= 0; i--) {
      this.shockRings[i].timer -= dt;
      if (this.shockRings[i].timer <= 0) {
        this.shockRings.splice(i, 1);
      }
    }
    for (let i = this.wallFlashes.length - 1; i >= 0; i--) {
      this.wallFlashes[i].timer -= dt;
      if (this.wallFlashes[i].timer <= 0) {
        this.wallFlashes.splice(i, 1);
      }
    }
  }

  private spawnHitEffects(x: number, y: number, role: DodgePlayerColor): void {
    const color = role === "orange" ? COLOR_ORANGE : COLOR_BLUE;
    this.spawnShockRing(x, y, PLAYER_RADIUS * 0.85, PLAYER_RADIUS + 28, 0xffffff, 0.3, 3);
    this.spawnShockRing(x, y, PLAYER_RADIUS * 0.65, PLAYER_RADIUS + 20, color, 0.26, 2);
    this.juice?.spawnFloatingText(x, Math.max(ARENA_TOP + 18, y - 22), "-1 ♥", color, {
      fontSize: "14px",
      risePx: 26,
      durationMs: 620,
      uprightForFlippedCamera: false,
    });
    this.juice?.spawnSparks(x, y, color, 8, {
      minSpeed: 75,
      maxSpeed: 175,
      lifeMs: 320,
      shape: "shard",
    });
    this.juice?.spawnSparks(x, y, 0xffffff, 5, {
      minSpeed: 80,
      maxSpeed: 165,
      lifeMs: 260,
      shape: "spark",
    });
  }

  private spawnEliminationEffects(x: number, y: number, role: DodgePlayerColor): void {
    const color = role === "orange" ? COLOR_ORANGE : COLOR_BLUE;
    this.spawnShockRing(x, y, PLAYER_RADIUS * 0.5, PLAYER_RADIUS * 3.1, color, 0.52, 3.5);
    this.spawnShockRing(x, y, PLAYER_RADIUS * 0.4, PLAYER_RADIUS * 2.1, 0xffffff, 0.38, 2.5);
    this.juice?.spawnFloatingText(x, Math.max(ARENA_TOP + 22, y - 24), "OUT!", color, {
      fontSize: "15px",
      risePx: 30,
      durationMs: 720,
      uprightForFlippedCamera: false,
    });
    this.juice?.spawnSparks(x, y, color, 16, {
      minSpeed: 90,
      maxSpeed: 245,
      lifeMs: 560,
      shape: "shard",
    });
    this.juice?.spawnSparks(x, y, 0xffffff, 10, {
      minSpeed: 85,
      maxSpeed: 220,
      lifeMs: 420,
      shape: "spark",
    });
  }

  private getWaveAccentColor(): number {
    const wave = this.simulation?.state?.wave ?? 1;
    if (wave >= 5) return 0xef4444;
    if (wave === 4) return 0xf97316;
    if (wave === 3) return 0xf59e0b;
    if (wave === 2) return 0x60a5fa;
    return 0x38bdf8;
  }

  private drawAmbientArena(): void {
    this.ambientGraphics.clear();
    const reduced = prefersReducedMotion();
    const waveAccent = this.getWaveAccentColor();
    const pulse = reduced ? 0.65 : 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(this.sceneTimeSec * 3.2));

    // Subtle sweeping tactical scanline on floor
    if (!reduced) {
      const scanY = ARENA_TOP + 8 + ((this.sceneTimeSec * 56) % (ARENA_HEIGHT - 16));
      this.ambientGraphics.lineStyle(2, waveAccent, 0.055);
      this.ambientGraphics.lineBetween(ARENA_LEFT + 10, scanY, ARENA_RIGHT - 10, scanY);
    }

    // Pulsing Corner Beacon Nodes
    const cornerOffsets = [
      { x: ARENA_LEFT + 12, y: ARENA_TOP + 12 },
      { x: ARENA_RIGHT - 12, y: ARENA_TOP + 12 },
      { x: ARENA_LEFT + 12, y: ARENA_BOTTOM - 12 },
      { x: ARENA_RIGHT - 12, y: ARENA_BOTTOM - 12 },
    ];
    for (const c of cornerOffsets) {
      this.ambientGraphics.fillStyle(waveAccent, 0.14 * pulse);
      this.ambientGraphics.fillCircle(c.x, c.y, 7);
      this.ambientGraphics.fillStyle(waveAccent, 0.72 * pulse);
      this.ambientGraphics.fillCircle(c.x, c.y, 2.2);
    }

    // Reactive Wall Impact Flashes
    for (const wf of this.wallFlashes) {
      const alpha = Math.max(0, wf.timer / wf.duration);
      const halfSpan = wf.span / 2;
      this.ambientGraphics.lineStyle(4, wf.color, alpha * 0.45);
      if (wf.edge === "top" || wf.edge === "bottom") {
        const y = wf.edge === "top" ? ARENA_TOP : ARENA_BOTTOM;
        const x1 = Math.max(ARENA_LEFT + 12, wf.center - halfSpan);
        const x2 = Math.min(ARENA_RIGHT - 12, wf.center + halfSpan);
        this.ambientGraphics.lineBetween(x1, y, x2, y);
        this.ambientGraphics.lineStyle(1.8, 0xffffff, alpha * 0.9);
        this.ambientGraphics.lineBetween(x1, y, x2, y);
      } else {
        const x = wf.edge === "left" ? ARENA_LEFT : ARENA_RIGHT;
        const y1 = Math.max(ARENA_TOP + 12, wf.center - halfSpan);
        const y2 = Math.min(ARENA_BOTTOM - 12, wf.center + halfSpan);
        this.ambientGraphics.lineBetween(x, y1, x, y2);
        this.ambientGraphics.lineStyle(1.8, 0xffffff, alpha * 0.9);
        this.ambientGraphics.lineBetween(x, y1, x, y2);
      }
    }
  }

  private drawFX(): void {
    this.fxGraphics.clear();

    // Expanding shockwaves & spawn rings
    for (const ring of this.shockRings) {
      const progress = 1 - ring.timer / ring.duration;
      const eased = 1 - Math.pow(1 - progress, 2.2);
      const radius = ring.startRadius + (ring.endRadius - ring.startRadius) * eased;
      const alpha = Math.max(0, 1 - progress);

      this.fxGraphics.lineStyle(ring.lineWidth * (1 - progress * 0.35), ring.color, alpha * 0.85);
      this.fxGraphics.strokeCircle(ring.x, ring.y, radius);
    }

    // Draw In-Arena Wave Announcement Pill Banner
    if (this.waveBanner) {
      const progress = 1 - this.waveBanner.timer / this.waveBanner.duration;
      const alpha = Math.sin(progress * Math.PI);
      const slideY = (1 - Math.min(1, progress * 3)) * 10;
      const bannerW = 224;
      const bannerH = 60;
      const bx = GAME_WIDTH / 2 - bannerW / 2;
      const by = GAME_HEIGHT / 2 - bannerH / 2 + slideY;
      const accent = this.getWaveAccentColor();

      this.fxGraphics.fillStyle(0x090f1d, alpha * 0.94);
      this.fxGraphics.fillRoundedRect(bx, by, bannerW, bannerH, 16);

      this.fxGraphics.lineStyle(2, accent, alpha * 0.95);
      this.fxGraphics.strokeRoundedRect(bx, by, bannerW, bannerH, 16);

      this.fxGraphics.lineStyle(1.5, 0xfef08a, alpha * 0.5);
      this.fxGraphics.lineBetween(bx + 18, by + 4, bx + bannerW - 18, by + 4);
      this.fxGraphics.lineBetween(bx + 18, by + bannerH - 4, bx + bannerW - 18, by + bannerH - 4);
    }
  }

  private drawArena(): void {
    this.arenaGraphics.clear();

    // Background Canvas
    this.arenaGraphics.fillStyle(COLOR_BG, 1);
    this.arenaGraphics.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);

    // Arena Floor
    this.arenaGraphics.fillStyle(COLOR_ARENA_FLOOR, 1);
    this.arenaGraphics.fillRoundedRect(ARENA_LEFT, ARENA_TOP, ARENA_WIDTH, ARENA_HEIGHT, 16);

    // Uniform 9x12 Tactical Tile Grid (edge-to-edge from first tile to last tile)
    const cols = 9;
    const rows = 12;
    const tileW = ARENA_WIDTH / cols;
    const tileH = ARENA_HEIGHT / rows;

    // Subtle alternating tile panels inside arena
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if ((r + c) % 2 !== 0) continue;
        const isCornerTile =
          (r === 0 || r === rows - 1) && (c === 0 || c === cols - 1);
        const pad = isCornerTile ? 6 : 3;
        const rx = ARENA_LEFT + c * tileW + pad;
        const ry = ARENA_TOP + r * tileH + pad;
        this.arenaGraphics.fillStyle(0x162136, 0.34);
        this.arenaGraphics.fillRoundedRect(
          rx,
          ry,
          tileW - pad * 2,
          tileH - pad * 2,
          isCornerTile ? 10 : 5
        );
      }
    }

    // Crisp Grid Lines
    this.arenaGraphics.lineStyle(1, COLOR_ARENA_GRID, 0.42);
    for (let c = 1; c < cols; c++) {
      const x = ARENA_LEFT + c * tileW;
      this.arenaGraphics.lineBetween(x, ARENA_TOP + 2, x, ARENA_BOTTOM - 2);
    }
    for (let r = 1; r < rows; r++) {
      const y = ARENA_TOP + r * tileH;
      this.arenaGraphics.lineBetween(ARENA_LEFT + 2, y, ARENA_RIGHT - 2, y);
    }

    // Subtle Grid Node Crosshairs
    this.arenaGraphics.lineStyle(1, 0x334155, 0.42);
    for (let r = 1; r < rows; r++) {
      for (let c = 1; c < cols; c++) {
        const nx = ARENA_LEFT + c * tileW;
        const ny = ARENA_TOP + r * tileH;
        this.arenaGraphics.lineBetween(nx - 2.5, ny, nx + 2.5, ny);
        this.arenaGraphics.lineBetween(nx, ny - 2.5, nx, ny + 2.5);
      }
    }

    // Territory / Tactical Center Markings
    const cx = GAME_WIDTH / 2;
    const centerY = GAME_HEIGHT / 2;
    if (this.mode === "1v1") {
      this.arenaGraphics.lineStyle(1.5, 0x334155, 0.58);
      for (let x = ARENA_LEFT + 14; x < ARENA_RIGHT - 14; x += 22) {
        this.arenaGraphics.lineBetween(x, centerY, x + 11, centerY);
      }

      // Blue (top) & Orange (bottom) subtle edge territory accents
      this.arenaGraphics.lineStyle(2, COLOR_BLUE, 0.28);
      this.arenaGraphics.lineBetween(ARENA_LEFT + 32, ARENA_TOP + 3, ARENA_RIGHT - 32, ARENA_TOP + 3);
      this.arenaGraphics.lineStyle(2, COLOR_ORANGE, 0.28);
      this.arenaGraphics.lineBetween(ARENA_LEFT + 32, ARENA_BOTTOM - 3, ARENA_RIGHT - 32, ARENA_BOTTOM - 3);
    } else {
      this.arenaGraphics.lineStyle(1.2, 0x334155, 0.35);
      this.arenaGraphics.strokeCircle(cx, centerY, 44);
    }

    // Center tactical diamond
    this.arenaGraphics.lineStyle(1.5, 0x64748b, 0.65);
    this.arenaGraphics.beginPath();
    this.arenaGraphics.moveTo(cx, centerY - 7);
    this.arenaGraphics.lineTo(cx + 7, centerY);
    this.arenaGraphics.lineTo(cx, centerY + 7);
    this.arenaGraphics.lineTo(cx - 7, centerY);
    this.arenaGraphics.closePath();
    this.arenaGraphics.strokePath();

    // Outer Boundary Glow & Border
    this.arenaGraphics.lineStyle(4, 0x1e293b, 0.75);
    this.arenaGraphics.strokeRoundedRect(ARENA_LEFT - 1, ARENA_TOP - 1, ARENA_WIDTH + 2, ARENA_HEIGHT + 2, 17);

    this.arenaGraphics.lineStyle(3, COLOR_ARENA_BORDER, 0.95);
    this.arenaGraphics.strokeRoundedRect(ARENA_LEFT, ARENA_TOP, ARENA_WIDTH, ARENA_HEIGHT, 16);

    // Inner Perimeter Safety Border
    this.arenaGraphics.lineStyle(1, 0x334155, 0.45);
    this.arenaGraphics.strokeRoundedRect(
      ARENA_LEFT + 6,
      ARENA_TOP + 6,
      ARENA_WIDTH - 12,
      ARENA_HEIGHT - 12,
      12
    );

    // Corner Tactical Brackets
    const bracketSize = 16;
    this.arenaGraphics.lineStyle(2, 0x94a3b8, 0.75);
    // Top-Left
    this.arenaGraphics.lineBetween(ARENA_LEFT + 8, ARENA_TOP + 8, ARENA_LEFT + 8 + bracketSize, ARENA_TOP + 8);
    this.arenaGraphics.lineBetween(ARENA_LEFT + 8, ARENA_TOP + 8, ARENA_LEFT + 8, ARENA_TOP + 8 + bracketSize);
    // Top-Right
    this.arenaGraphics.lineBetween(ARENA_RIGHT - 8, ARENA_TOP + 8, ARENA_RIGHT - 8 - bracketSize, ARENA_TOP + 8);
    this.arenaGraphics.lineBetween(ARENA_RIGHT - 8, ARENA_TOP + 8, ARENA_RIGHT - 8, ARENA_TOP + 8 + bracketSize);
    // Bottom-Left
    this.arenaGraphics.lineBetween(ARENA_LEFT + 8, ARENA_BOTTOM - 8, ARENA_LEFT + 8 + bracketSize, ARENA_BOTTOM - 8);
    this.arenaGraphics.lineBetween(ARENA_LEFT + 8, ARENA_BOTTOM - 8, ARENA_LEFT + 8, ARENA_BOTTOM - 8 - bracketSize);
    // Bottom-Right
    this.arenaGraphics.lineBetween(ARENA_RIGHT - 8, ARENA_BOTTOM - 8, ARENA_RIGHT - 8 - bracketSize, ARENA_BOTTOM - 8);
    this.arenaGraphics.lineBetween(ARENA_RIGHT - 8, ARENA_BOTTOM - 8, ARENA_RIGHT - 8, ARENA_BOTTOM - 8 - bracketSize);
  }

  private drawHazards(): void {
    this.hazardGraphics.clear();

    for (const h of this.simulation.state.hazards) {
      if (h.phase === "expired") continue;

      if (h.type === "falling-strike") {
        this.renderFallingStrike(h);
      } else if (h.type === "sweeping-laser") {
        this.renderSweepingLaser(h);
      } else if (h.type === "bouncing-hazard") {
        this.renderBouncingHazard(h);
      }
    }
  }

  private renderFallingStrike(h: import("../logic/types").FallingStrikeHazard): void {
    if (h.phase === "warning") {
      const progress = Math.min(1, h.elapsedMs / h.warningDurationMs);
      const imminent = progress > 0.7;
      const ringColor = imminent ? COLOR_HAZARD_ACTIVE : COLOR_HAZARD_WARNING;

      // Outer Danger Circle with accelerating pulse
      const pulseAlpha = 0.16 + 0.18 * progress + 0.14 * Math.sin(progress * Math.PI * 5);
      this.hazardGraphics.fillStyle(ringColor, pulseAlpha);
      this.hazardGraphics.fillCircle(h.x, h.y, h.radius);

      // Rotating outer corner target-lock arcs
      const rot = prefersReducedMotion() ? 0 : progress * Math.PI * 1.8;
      this.hazardGraphics.lineStyle(2.5, ringColor, 0.92);
      for (let i = 0; i < 4; i++) {
        const startA = rot + (i * Math.PI) / 2 + 0.16;
        const endA = startA + Math.PI / 2 - 0.32;
        this.hazardGraphics.beginPath();
        this.hazardGraphics.arc(h.x, h.y, h.radius, startA, endA);
        this.hazardGraphics.strokePath();
      }

      // Inner contracting timing reticle (precise visual countdown to impact)
      const contractRadius = Math.max(4, h.radius * (1 - progress));
      this.hazardGraphics.lineStyle(2, imminent ? 0xfef08a : COLOR_HAZARD_AMBER, 0.95);
      this.hazardGraphics.strokeCircle(h.x, h.y, contractRadius);

      // Center crosshair
      this.hazardGraphics.lineStyle(1.5, COLOR_HAZARD_AMBER, 0.85);
      this.hazardGraphics.lineBetween(h.x - h.radius * 0.32, h.y, h.x + h.radius * 0.32, h.y);
      this.hazardGraphics.lineBetween(h.x, h.y - h.radius * 0.32, h.x, h.y + h.radius * 0.32);

      // Descending meteor energy core dot right before impact
      const dropRatio = Math.max(0, (progress - 0.45) / 0.55);
      const coreRadius = 3.5 + (1 - dropRatio) * 7 * (progress > 0.45 ? 1 : 0);
      this.hazardGraphics.fillStyle(imminent ? 0xffffff : 0xfbbf24, 0.95);
      this.hazardGraphics.fillCircle(h.x, h.y, progress > 0.45 ? coreRadius : 3.5);
    } else if (h.phase === "active") {
      // Active Impact Strike
      const progress = Math.min(1, h.elapsedMs / h.activeDurationMs);
      const alpha = Math.max(0, 1 - progress);

      // Blazing blast epicenter
      this.hazardGraphics.fillStyle(COLOR_HAZARD_ACTIVE, alpha * 0.82);
      this.hazardGraphics.fillCircle(h.x, h.y, h.radius);

      this.hazardGraphics.fillStyle(0xf97316, alpha * 0.65);
      this.hazardGraphics.fillCircle(h.x, h.y, h.radius * 0.65);

      // Sharp radiating geometric blast rays (without expanding circular ring borders)
      const rayInner = h.radius * 0.45;
      const rayOuter = h.radius * (0.95 + progress * 0.38);
      this.hazardGraphics.lineStyle(2.5, 0xfef08a, alpha * 0.92);
      for (let i = 0; i < 8; i++) {
        const rayAngle = (Math.PI * 2 * i) / 8 + progress * 0.45;
        this.hazardGraphics.lineBetween(
          h.x + Math.cos(rayAngle) * rayInner,
          h.y + Math.sin(rayAngle) * rayInner,
          h.x + Math.cos(rayAngle) * rayOuter,
          h.y + Math.sin(rayAngle) * rayOuter
        );
      }

      // Bright Core
      this.hazardGraphics.fillStyle(0xffffff, alpha);
      this.hazardGraphics.fillCircle(h.x, h.y, h.radius * 0.38);
    }
  }

  private drawDashedLine(
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    dashLen: number,
    gapLen: number,
    color: number,
    alpha: number,
    lineWidth = 1.5
  ): void {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const total = Math.hypot(dx, dy);
    if (total <= 0.5) return;

    const ux = dx / total;
    const uy = dy / total;
    const step = dashLen + gapLen;
    this.hazardGraphics.lineStyle(lineWidth, color, alpha);

    for (let d = 0; d < total; d += step) {
      const end = Math.min(total, d + dashLen);
      this.hazardGraphics.lineBetween(
        x1 + ux * d,
        y1 + uy * d,
        x1 + ux * end,
        y1 + uy * end
      );
    }
  }

  private drawLaserCapsuleSegment(
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    thickness: number,
    color: number,
    alpha: number
  ): void {
    const isHoriz = Math.abs(y2 - y1) <= Math.abs(x2 - x1);
    const len = isHoriz ? Math.abs(x2 - x1) : Math.abs(y2 - y1);
    if (len <= 0.5 || thickness <= 0.5) return;

    const w = isHoriz ? len : thickness;
    const h = isHoriz ? thickness : len;
    const rx = isHoriz ? Math.min(x1, x2) : x1 - thickness / 2;
    const ry = isHoriz ? y1 - thickness / 2 : Math.min(y1, y2);
    const r = Math.min(thickness / 2, w / 2, h / 2);

    this.hazardGraphics.fillStyle(color, alpha);
    this.hazardGraphics.fillRoundedRect(rx, ry, w, h, r);
  }

  private drawLaserEmitterPod(
    orientation: "horizontal" | "vertical",
    wallSide: "start" | "end",
    coord: number,
    glowColor: number,
    chargeRatio: number,
    isActive: boolean
  ): void {
    const podLen = 11;
    const podThickness = 20;
    let bx: number;
    let by: number;
    let bw: number;
    let bh: number;
    let nozzleX: number;
    let nozzleY: number;

    if (orientation === "horizontal") {
      bw = podLen;
      bh = podThickness;
      bx = wallSide === "start" ? ARENA_LEFT : ARENA_RIGHT - podLen;
      by = coord - podThickness / 2;
      nozzleX = wallSide === "start" ? ARENA_LEFT + podLen - 1 : ARENA_RIGHT - podLen + 1;
      nozzleY = coord;
    } else {
      bw = podThickness;
      bh = podLen;
      bx = coord - podThickness / 2;
      by = wallSide === "start" ? ARENA_TOP : ARENA_BOTTOM - podLen;
      nozzleX = coord;
      nozzleY = wallSide === "start" ? ARENA_TOP + podLen - 1 : ARENA_BOTTOM - podLen + 1;
    }

    // Metallic rail mount seated flush against inner arena border
    this.hazardGraphics.fillStyle(0x1e293b, 0.96);
    this.hazardGraphics.fillRoundedRect(bx, by, bw, bh, 4);
    this.hazardGraphics.lineStyle(1.4, 0x64748b, 0.9);
    this.hazardGraphics.strokeRoundedRect(bx, by, bw, bh, 4);

    // Emitter aperture core
    const lensAlpha = isActive ? 1 : 0.45 + 0.55 * chargeRatio;
    this.hazardGraphics.fillStyle(glowColor, lensAlpha * 0.45);
    this.hazardGraphics.fillCircle(nozzleX, nozzleY, isActive ? 6.5 : 4 + 2.5 * chargeRatio);
    this.hazardGraphics.fillStyle(isActive ? 0xffffff : glowColor, lensAlpha);
    this.hazardGraphics.fillCircle(nozzleX, nozzleY, isActive ? 3.2 : 2 + 1.2 * chargeRatio);
  }

  private renderSweepingLaser(h: SweepingLaserHazard): void {
    const segments = getLaserSegments(h);
    const gaps = h.safeGaps ?? [];
    const reduced = prefersReducedMotion();
    const isHoriz = h.orientation === "horizontal";

    if (h.phase === "warning") {
      const progress = Math.min(1, h.elapsedMs / h.warningDurationMs);
      const imminent = progress > 0.72;
      const pulseWave = 0.5 + 0.5 * Math.sin(progress * Math.PI * (imminent ? 10 : 6));
      const telegraphColor = imminent ? COLOR_HAZARD_ACTIVE : COLOR_HAZARD_AMBER;
      const startCoord = isHoriz ? h.startY : h.startX;
      const minAxis = isHoriz ? ARENA_TOP : ARENA_LEFT;
      const maxAxis = isHoriz ? ARENA_BOTTOM : ARENA_RIGHT;
      const warningSegments = getLaserSegments(h, startCoord);

      // 1. Subtle safe-gap lane guides (crisp dashed emerald rails instead of muddy floor blocks)
      for (const gap of gaps) {
        const gapMid = (gap.start + gap.end) / 2;
        if (isHoriz) {
          this.hazardGraphics.fillStyle(0x10b981, 0.045);
          this.hazardGraphics.fillRect(gap.start, ARENA_TOP, gap.end - gap.start, ARENA_HEIGHT);
          this.drawDashedLine(gap.start, ARENA_TOP + 4, gap.start, ARENA_BOTTOM - 4, 8, 8, 0x10b981, 0.55, 1.4);
          this.drawDashedLine(gap.end, ARENA_TOP + 4, gap.end, ARENA_BOTTOM - 4, 8, 8, 0x10b981, 0.55, 1.4);

          // Glowing emerald gate bar on the start line
          this.drawLaserCapsuleSegment(gap.start + 3, startCoord, gap.end - 3, startCoord, 6, 0x10b981, 0.35 + 0.2 * pulseWave);
          this.hazardGraphics.lineStyle(2, 0x34d399, 0.9);
          this.hazardGraphics.lineBetween(gap.start, startCoord - 7, gap.start, startCoord + 7);
          this.hazardGraphics.lineBetween(gap.end, startCoord - 7, gap.end, startCoord + 7);

          const chevY = startCoord + h.direction * 19;
          this.hazardGraphics.lineBetween(gapMid - 7, chevY, gapMid, chevY + h.direction * 6);
          this.hazardGraphics.lineBetween(gapMid + 7, chevY, gapMid, chevY + h.direction * 6);
        } else {
          this.hazardGraphics.fillStyle(0x10b981, 0.045);
          this.hazardGraphics.fillRect(ARENA_LEFT, gap.start, ARENA_WIDTH, gap.end - gap.start);
          this.drawDashedLine(ARENA_LEFT + 4, gap.start, ARENA_RIGHT - 4, gap.start, 8, 8, 0x10b981, 0.55, 1.4);
          this.drawDashedLine(ARENA_LEFT + 4, gap.end, ARENA_RIGHT - 4, gap.end, 8, 8, 0x10b981, 0.55, 1.4);

          this.drawLaserCapsuleSegment(startCoord, gap.start + 3, startCoord, gap.end - 3, 6, 0x10b981, 0.35 + 0.2 * pulseWave);
          this.hazardGraphics.lineStyle(2, 0x34d399, 0.9);
          this.hazardGraphics.lineBetween(startCoord - 7, gap.start, startCoord + 7, gap.start);
          this.hazardGraphics.lineBetween(startCoord - 7, gap.end, startCoord + 7, gap.end);

          const chevX = startCoord + h.direction * 19;
          this.hazardGraphics.lineBetween(chevX, gapMid - 7, chevX + h.direction * 6, gapMid);
          this.hazardGraphics.lineBetween(chevX, gapMid + 7, chevX + h.direction * 6, gapMid);
        }
      }

      // 2. Ghostly sweeping scanline preview from startCoord -> targetCoord (first tile to last tile)
      const previewProgress = reduced ? 0.35 : (progress * 1.45) % 1;
      const previewCoord = startCoord + (h.targetCoord - startCoord) * previewProgress;
      const previewAlpha = 0.22 * (1 - previewProgress * 0.45);
      const previewSegs = getLaserSegments(h, previewCoord);
      for (const pseg of previewSegs) {
        this.drawDashedLine(pseg.x1, pseg.y1, pseg.x2, pseg.y2, 10, 8, telegraphColor, previewAlpha, 1.5);
      }

      // Subtle arena edge track ticks showing full first-to-last tile sweep span
      if (isHoriz) {
        this.drawDashedLine(ARENA_LEFT + 3, minAxis + 2, ARENA_LEFT + 3, maxAxis - 2, 6, 10, telegraphColor, 0.22, 1.5);
        this.drawDashedLine(ARENA_RIGHT - 3, minAxis + 2, ARENA_RIGHT - 3, maxAxis - 2, 6, 10, telegraphColor, 0.22, 1.5);
      } else {
        this.drawDashedLine(minAxis + 2, ARENA_TOP + 3, maxAxis - 2, ARENA_TOP + 3, 6, 10, telegraphColor, 0.22, 1.5);
        this.drawDashedLine(minAxis + 2, ARENA_BOTTOM - 3, maxAxis - 2, ARENA_BOTTOM - 3, 6, 10, telegraphColor, 0.22, 1.5);
      }

      // 3. Localized charging targeting laser at startCoord + directional sweep indicators
      for (const seg of warningSegments) {
        const segLen = Math.hypot(seg.x2 - seg.x1, seg.y2 - seg.y1);
        this.drawLaserCapsuleSegment(
          seg.x1,
          seg.y1,
          seg.x2,
          seg.y2,
          h.beamWidth * (0.55 + 0.35 * progress),
          telegraphColor,
          0.14 + 0.14 * pulseWave + 0.12 * progress
        );
        this.drawLaserCapsuleSegment(
          seg.x1,
          seg.y1,
          seg.x2,
          seg.y2,
          2.2 + 1.4 * progress,
          0xffffff,
          0.65 + 0.35 * pulseWave
        );

        // Directional arrow marker just ahead of solid beam segments
        if (segLen >= 34) {
          const mid = isHoriz ? (seg.x1 + seg.x2) / 2 : (seg.y1 + seg.y2) / 2;
          this.hazardGraphics.lineStyle(1.8, telegraphColor, 0.55 + 0.35 * pulseWave);
          if (isHoriz) {
            const ay = startCoord + h.direction * 19;
            this.hazardGraphics.lineBetween(mid - 7, ay, mid, ay + h.direction * 6);
            this.hazardGraphics.lineBetween(mid + 7, ay, mid, ay + h.direction * 6);
          } else {
            const ax = startCoord + h.direction * 19;
            this.hazardGraphics.lineBetween(ax, mid - 7, ax + h.direction * 6, mid);
            this.hazardGraphics.lineBetween(ax, mid + 7, ax + h.direction * 6, mid);
          }
        }
      }

      // 4. Charging wall-mounted emitter pods
      this.drawLaserEmitterPod(h.orientation, "start", startCoord, telegraphColor, progress, false);
      this.drawLaserEmitterPod(h.orientation, "end", startCoord, telegraphColor, progress, false);
    } else if (h.phase === "active") {
      const flicker = reduced ? 0 : 0.06 * Math.sin(this.sceneTimeSec * 40);
      const startCoord = isHoriz ? h.startY : h.startX;
      const distFromStart = Math.abs(h.currentCoord - startCoord);

      // 1. Faint dashed emerald lane guides ahead of the moving beam
      for (const gap of gaps) {
        if (isHoriz) {
          this.drawDashedLine(gap.start, h.currentCoord, gap.start, h.targetCoord, 6, 9, 0x10b981, 0.28, 1.2);
          this.drawDashedLine(gap.end, h.currentCoord, gap.end, h.targetCoord, 6, 9, 0x10b981, 0.28, 1.2);
        } else {
          this.drawDashedLine(h.currentCoord, gap.start, h.targetCoord, gap.start, 6, 9, 0x10b981, 0.28, 1.2);
          this.drawDashedLine(h.currentCoord, gap.end, h.targetCoord, gap.end, 6, 9, 0x10b981, 0.28, 1.2);
        }
      }

      // 2. Smooth tapered heat-trail wake behind the sweeping beam
      if (!reduced && distFromStart > 10) {
        const wake1 = getLaserSegments(h, h.currentCoord - h.direction * 9);
        for (const wseg of wake1) {
          this.drawLaserCapsuleSegment(wseg.x1, wseg.y1, wseg.x2, wseg.y2, h.beamWidth * 0.62, 0xf97316, 0.16);
        }
        if (distFromStart > 20) {
          const wake2 = getLaserSegments(h, h.currentCoord - h.direction * 18);
          for (const wseg of wake2) {
            this.drawLaserCapsuleSegment(wseg.x1, wseg.y1, wseg.x2, wseg.y2, h.beamWidth * 0.36, COLOR_HAZARD_ACTIVE, 0.08);
          }
        }
      }

      // 3. Multi-layered rounded-capsule plasma beam + traveling plasma pulses
      for (const seg of segments) {
        this.drawLaserCapsuleSegment(seg.x1, seg.y1, seg.x2, seg.y2, h.beamWidth + 10, COLOR_HAZARD_ACTIVE, 0.16 + flicker);
        this.drawLaserCapsuleSegment(seg.x1, seg.y1, seg.x2, seg.y2, h.beamWidth + 4, 0xef4444, 0.34);
        this.drawLaserCapsuleSegment(seg.x1, seg.y1, seg.x2, seg.y2, h.beamWidth * 0.84, COLOR_HAZARD_ACTIVE, 0.92);
        this.drawLaserCapsuleSegment(seg.x1, seg.y1, seg.x2, seg.y2, h.beamWidth * 0.44, 0xfca5a5, 0.95);
        this.drawLaserCapsuleSegment(seg.x1, seg.y1, seg.x2, seg.y2, h.beamWidth * 0.2, 0xffffff, 1.0);

        // Animated energy bolts traveling along the laser core
        const segLen = Math.hypot(seg.x2 - seg.x1, seg.y2 - seg.y1);
        if (!reduced && segLen > 28) {
          const boltLen = Math.min(18, segLen * 0.25);
          const travel = (this.sceneTimeSec * 220) % segLen;
          const bStart = Math.max(0, travel - boltLen / 2);
          const bEnd = Math.min(segLen, travel + boltLen / 2);
          if (bEnd - bStart > 4) {
            const ux = (seg.x2 - seg.x1) / segLen;
            const uy = (seg.y2 - seg.y1) / segLen;
            this.drawLaserCapsuleSegment(
              seg.x1 + ux * bStart,
              seg.y1 + uy * bStart,
              seg.x1 + ux * bEnd,
              seg.y1 + uy * bEnd,
              h.beamWidth * 0.34,
              0xffffff,
              0.95
            );
          }
        }
      }

      // 4. Emerald containment gate shields at safe gaps
      for (const gap of gaps) {
        if (isHoriz) {
          const cy = h.currentCoord;
          this.drawLaserCapsuleSegment(gap.start + 2, cy, gap.end - 2, cy, 12, 0x10b981, 0.14);
          this.hazardGraphics.lineStyle(2.2, 0x34d399, 0.95);
          this.hazardGraphics.lineBetween(gap.start, cy - 9, gap.start, cy + 9);
          this.hazardGraphics.lineBetween(gap.start, cy - 9, gap.start + 6, cy - 9);
          this.hazardGraphics.lineBetween(gap.start, cy + 9, gap.start + 6, cy + 9);
          this.hazardGraphics.lineBetween(gap.end, cy - 9, gap.end, cy + 9);
          this.hazardGraphics.lineBetween(gap.end, cy - 9, gap.end - 6, cy - 9);
          this.hazardGraphics.lineBetween(gap.end, cy + 9, gap.end - 6, cy + 9);
        } else {
          const cx = h.currentCoord;
          this.drawLaserCapsuleSegment(cx, gap.start + 2, cx, gap.end - 2, 12, 0x10b981, 0.14);
          this.hazardGraphics.lineStyle(2.2, 0x34d399, 0.95);
          this.hazardGraphics.lineBetween(cx - 9, gap.start, cx + 9, gap.start);
          this.hazardGraphics.lineBetween(cx - 9, gap.start, cx - 9, gap.start + 6);
          this.hazardGraphics.lineBetween(cx + 9, gap.start, cx + 9, gap.start + 6);
          this.hazardGraphics.lineBetween(cx - 9, gap.end, cx + 9, gap.end);
          this.hazardGraphics.lineBetween(cx - 9, gap.end, cx - 9, gap.end - 6);
          this.hazardGraphics.lineBetween(cx + 9, gap.end, cx + 9, gap.end - 6);
        }
      }

      // 5. Sliding wall emitter carriages
      this.drawLaserEmitterPod(h.orientation, "start", h.currentCoord, COLOR_HAZARD_ACTIVE, 1, true);
      this.drawLaserEmitterPod(h.orientation, "end", h.currentCoord, COLOR_HAZARD_ACTIVE, 1, true);
    }
  }

  private renderBouncingHazard(h: import("../logic/types").BouncingHazard): void {
    const speed = Math.hypot(h.vx, h.vy) || 1;
    const dirX = h.vx / speed;
    const dirY = h.vy / speed;

    if (h.phase === "warning") {
      const progress = Math.min(1, h.elapsedMs / h.warningDurationMs);
      const pulse = 0.45 + 0.55 * Math.sin(h.elapsedMs * 0.024);

      this.hazardGraphics.fillStyle(COLOR_HAZARD_AMBER, pulse * 0.78);
      this.hazardGraphics.fillCircle(h.x, h.y, h.radius);

      this.hazardGraphics.lineStyle(2, 0xffffff, 0.9);
      this.hazardGraphics.strokeCircle(h.x, h.y, h.radius + 3 + (1 - progress) * 5);

      // Animated dotted launch trajectory preview
      for (let i = 1; i <= 3; i++) {
        const dotDist = 18 + i * 13;
        const dotAlpha = Math.max(0.2, 0.95 - i * 0.22) * (0.6 + 0.4 * pulse);
        this.hazardGraphics.fillStyle(0xfef08a, dotAlpha);
        this.hazardGraphics.fillCircle(h.x + dirX * dotDist, h.y + dirY * dotDist, 3.2 - i * 0.5);
      }

      this.hazardGraphics.lineStyle(2.5, 0xfef08a, 0.95);
      this.hazardGraphics.lineBetween(h.x, h.y, h.x + dirX * 19, h.y + dirY * 19);
    } else if (h.phase === "active") {
      const reduced = prefersReducedMotion();

      // Trailing motion particles
      this.hazardGraphics.fillStyle(0xf59e0b, 0.36);
      this.hazardGraphics.fillCircle(h.x - dirX * 11, h.y - dirY * 11, h.radius * 0.68);
      this.hazardGraphics.fillStyle(0xf59e0b, 0.2);
      this.hazardGraphics.fillCircle(h.x - dirX * 20, h.y - dirY * 20, h.radius * 0.46);
      this.hazardGraphics.fillStyle(0xf59e0b, 0.1);
      this.hazardGraphics.fillCircle(h.x - dirX * 28, h.y - dirY * 28, h.radius * 0.28);

      // Spinning 6-blade kinetic energy star orb
      const spinAngle = reduced ? 0 : this.sceneTimeSec * 7.5;
      this.hazardGraphics.save();
      this.hazardGraphics.translateCanvas(h.x, h.y);
      this.hazardGraphics.rotateCanvas(spinAngle);

      this.hazardGraphics.fillStyle(0xf59e0b, 0.32);
      this.hazardGraphics.fillCircle(0, 0, h.radius + 4);

      // 6 outer kinetic blades
      this.hazardGraphics.fillStyle(0xfbbf24, 0.95);
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI * 2 * i) / 6;
        const tipX = Math.cos(a) * (h.radius + 3.5);
        const tipY = Math.sin(a) * (h.radius + 3.5);
        const leftX = Math.cos(a - 0.35) * (h.radius * 0.72);
        const leftY = Math.sin(a - 0.35) * (h.radius * 0.72);
        const rightX = Math.cos(a + 0.35) * (h.radius * 0.72);
        const rightY = Math.sin(a + 0.35) * (h.radius * 0.72);
        this.hazardGraphics.fillTriangle(tipX, tipY, leftX, leftY, rightX, rightY);
      }

      // Main orb body & bright core
      this.hazardGraphics.fillStyle(0xd97706, 0.96);
      this.hazardGraphics.fillCircle(0, 0, h.radius * 0.88);
      this.hazardGraphics.lineStyle(2, 0xfef08a, 0.95);
      this.hazardGraphics.strokeCircle(0, 0, h.radius * 0.88);
      this.hazardGraphics.fillStyle(0xffffff, 0.96);
      this.hazardGraphics.fillCircle(0, 0, h.radius * 0.4);

      this.hazardGraphics.restore();
    }
  }

  private drawPlayers(): void {
    this.playerGraphics.clear();

    // Render Player Characters (movement trails handled smoothly by ArcadeJuiceController at depth 19)
    this.renderPlayer(this.simulation.state.players.orange);
    this.renderPlayer(this.simulation.state.players.blue);
  }

  private renderPlayer(p: PlayerSimState): void {
    const isOrange = p.color === "orange";
    const primaryColor = isOrange ? COLOR_ORANGE : COLOR_BLUE;
    const accentColor = isOrange ? 0xfdba74 : 0x93c5fd;

    if (!p.isAlive) {
      // Subtle defeated ghost marker
      this.playerGraphics.fillStyle(primaryColor, 0.08);
      this.playerGraphics.fillCircle(p.x, p.y, PLAYER_RADIUS);
      this.playerGraphics.lineStyle(1.8, 0x64748b, 0.5);
      this.playerGraphics.strokeCircle(p.x, p.y, PLAYER_RADIUS);
      this.playerGraphics.lineBetween(p.x - 7, p.y - 7, p.x + 7, p.y + 7);
      this.playerGraphics.lineBetween(p.x + 7, p.y - 7, p.x - 7, p.y + 7);
      return;
    }

    const reduced = prefersReducedMotion();
    const isFlashing = this.damageFlashTimers[p.color] > 0;

    // Invulnerability Flashing & Rotating Segmented Shield Bubble
    let alpha = 1.0;
    if (p.isInvulnerable) {
      alpha = Math.floor(p.invulnerableTimeRemainingMs / 70) % 2 === 0 ? 0.38 : 0.96;

      const pulseRadius = PLAYER_RADIUS + 6 + Math.sin(p.invulnerableTimeRemainingMs * 0.015) * 1.8;
      this.playerGraphics.fillStyle(accentColor, 0.12);
      this.playerGraphics.fillCircle(p.x, p.y, pulseRadius);

      const shieldRot = reduced ? 0 : this.sceneTimeSec * 4.5;
      this.playerGraphics.lineStyle(2.5, accentColor, 0.9);
      for (let i = 0; i < 3; i++) {
        const startA = shieldRot + (i * Math.PI * 2) / 3 + 0.18;
        const endA = startA + (Math.PI * 2) / 3 - 0.36;
        this.playerGraphics.beginPath();
        this.playerGraphics.arc(p.x, p.y, pulseRadius, startA, endA);
        this.playerGraphics.strokePath();
      }
    }

    // Spawn materialize pop-in & subtle idle breathing + velocity squash-and-stretch
    const t = this.playerSpawnProgress;
    const spawnScale =
      t >= 1 ? 1 : 1 + 2.7 * Math.pow(t - 1, 3) + 1.7 * Math.pow(t - 1, 2);
    const breath = reduced
      ? 1
      : 1 + 0.025 * Math.sin(this.sceneTimeSec * 4.4 + (isOrange ? 0 : Math.PI));
    const speed = Math.hypot(p.vx, p.vy);
    const speedNorm = Math.min(1, speed / PLAYER_MAX_SPEED);
    const stretchX = (1 + (reduced ? 0 : 0.14 * speedNorm)) * spawnScale * breath;
    const stretchY = (1 - (reduced ? 0 : 0.1 * speedNorm)) * spawnScale * breath;

    this.playerGraphics.save();
    this.playerGraphics.translateCanvas(p.x, p.y);
    this.playerGraphics.rotateCanvas(p.facingAngle);
    this.playerGraphics.scaleCanvas(stretchX, stretchY);

    // Kinetic thruster flare behind character when moving
    if (speedNorm > 0.12 && !isFlashing) {
      this.playerGraphics.fillStyle(accentColor, 0.38 * speedNorm * alpha);
      this.playerGraphics.fillTriangle(
        -PLAYER_RADIUS - 7 * speedNorm,
        0,
        -PLAYER_RADIUS * 0.55,
        -6,
        -PLAYER_RADIUS * 0.55,
        6
      );
    }

    // Soft Ambient Glow Halo
    this.playerGraphics.fillStyle(primaryColor, 0.2 * alpha);
    this.playerGraphics.fillCircle(0, 0, PLAYER_RADIUS + 4);

    // Player Body (flashes pure white on hit)
    const bodyColor = isFlashing ? 0xffffff : primaryColor;
    this.playerGraphics.fillStyle(bodyColor, alpha);
    this.playerGraphics.fillCircle(0, 0, PLAYER_RADIUS);

    // Subtle Inner Highlight Crescent
    if (!isFlashing) {
      this.playerGraphics.fillStyle(accentColor, alpha * 0.42);
      this.playerGraphics.fillCircle(-3, -3, PLAYER_RADIUS * 0.62);
    }

    // Crisp Rim Outline
    this.playerGraphics.lineStyle(2, 0xffffff, alpha * 0.95);
    this.playerGraphics.strokeCircle(0, 0, PLAYER_RADIUS);

    // Directional Dual-Eye Cyber Visor (local +X is facing direction)
    const eyeForward = PLAYER_RADIUS * 0.44;
    const eyeSpread = 4.5;
    for (const ey of [-eyeSpread, eyeSpread]) {
      this.playerGraphics.fillStyle(0xffffff, alpha);
      this.playerGraphics.fillCircle(eyeForward, ey, 3.4);
      this.playerGraphics.fillStyle(0x0f172a, alpha);
      this.playerGraphics.fillCircle(eyeForward + 1.2, ey, 1.7);
    }

    this.playerGraphics.restore();
  }

  private drawTouchControls(): void {
    this.touchControlsGraphics.clear();

    if (this.orangeTouchOrigin) {
      this.renderVirtualStick(
        this.orangeTouchOrigin.x,
        this.orangeTouchOrigin.y,
        this.orangeTouchInput.dx,
        this.orangeTouchInput.dy,
        COLOR_ORANGE
      );
    }

    if (this.blueTouchOrigin) {
      this.renderVirtualStick(
        this.blueTouchOrigin.x,
        this.blueTouchOrigin.y,
        this.blueTouchInput.dx,
        this.blueTouchInput.dy,
        COLOR_BLUE
      );
    }
  }

  private renderVirtualStick(
    originX: number,
    originY: number,
    dx: number,
    dy: number,
    color: number
  ): void {
    const maxRadius = 45;

    // Base ring
    this.touchControlsGraphics.lineStyle(2, color, 0.4);
    this.touchControlsGraphics.strokeCircle(originX, originY, maxRadius);

    this.touchControlsGraphics.fillStyle(color, 0.08);
    this.touchControlsGraphics.fillCircle(originX, originY, maxRadius);

    // Thumb stick knob
    const knobX = originX + dx * maxRadius;
    const knobY = originY + dy * maxRadius;

    this.touchControlsGraphics.fillStyle(color, 0.7);
    this.touchControlsGraphics.fillCircle(knobX, knobY, 18);

    this.touchControlsGraphics.lineStyle(2, 0xffffff, 0.9);
    this.touchControlsGraphics.strokeCircle(knobX, knobY, 18);
  }
}
