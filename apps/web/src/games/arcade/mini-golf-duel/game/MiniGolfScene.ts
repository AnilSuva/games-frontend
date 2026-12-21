import Phaser from "phaser";
import {
  COLOR_BLUE_BALL,
  COLOR_BLUE_BALL_SPECULAR,
  COLOR_ORANGE_BALL,
  COLOR_ORANGE_BALL_SPECULAR,
  GAME_HEIGHT,
  GAME_WIDTH,
  RENDER_SCALE,
  MAX_STROKES_PER_HOLE,
} from "../config/constants";
import { drawLocalRound, legacyRound, resolveCourse, type CoursePick } from "./courses";
import { simulateShot } from "./physics";
import { MiniGolfBotController } from "./botController";
import {
  createBallContainer,
  renderAimGuideGraphics,
  renderCourseStaticGraphics,
  renderDynamicCourseGraphics,
} from "./courseRenderer";
import { type ActiveShotPlayback, createShotPlayback, stepShotPlayback } from "./shotPlayback";
import { haptics } from "@/platform/haptics/haptics";
import { ArcadeJuiceController } from "@/games/arcade/common/arcadeJuice";
import {
  type AimStep,
  DEFAULT_POWER_RATIO,
  clampPowerRatio,
  computeAngleTowardPoint,
  computeDefaultHoleAngle,
  computeStrokeVector,
  normalizeAngleRad,
} from "../logic/aimControls";
import type {
  BotDifficulty,
  CourseDef,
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

const MAX_FRAME_DELTA_MS = 50;
const BOT_HESITATION_MS = 650;
const BOT_AIM_PREVIEW_MS = 550;
const NEXT_HOLE_DELAY_MS = 1300;
const MATCH_OVER_DELAY_MS = 1100;

export class MiniGolfScene extends Phaser.Scene {
  private callbacks!: MiniGolfCallbacks;
  private mode: MiniGolfGameMode = "1v1";
  private botDifficulty: BotDifficulty = "medium";
  private localPlayerRole: MiniGolfPlayer = "orange";

  private currentHoleIndex = 0;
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

  private courseTexture!: Phaser.Textures.CanvasTexture;
  private dynamicGraphics!: Phaser.GameObjects.Graphics;
  private aimGraphics!: Phaser.GameObjects.Graphics;
  private movingObstacleGraphics!: Phaser.GameObjects.Graphics;

  private orangeBallContainer!: Phaser.GameObjects.Container;
  private blueBallContainer!: Phaser.GameObjects.Container;

  private uiAimStep: AimStep = "aiming";
  private uiAimAngle = -Math.PI / 2;
  private uiPowerRatio = DEFAULT_POWER_RATIO;
  private isCanvasDraggingAim = false;
  private isPaused = false;
  private isMatchOver = false;
  private lastOnlineTurnKey: string | null = null;

  private isBotAiming = false;
  private botAimVector: Vector2 = { x: 0, y: -1 };
  private botAimPower = 0;

  private holeElapsedMs = 0;
  private holeGeneration = 0;
  private courseOrder!: CoursePick[];
  private activeCourse!: CourseDef;
  private activeShotPlayback: ActiveShotPlayback | null = null;
  private botTurnPhase: {
    stage: "hesitating" | "aiming";
    remainingMs: number;
    decision?: { aim: Vector2; power: number };
  } | null = null;
  private pendingDelayedAction: { remainingMs: number; callback: () => void; } | null = null;
  private hitBumperId: string | null = null;
  private bumperFlashTimer = 0;
  private ballSinkTweens: Phaser.Tweens.Tween[] = [];
  private juice: ArcadeJuiceController | null = null;

  private pendingAuthoritativeSync: {
    holeIndex: number;
    currentPlayer: MiniGolfPlayer;
    orangePos: Vector2;
    bluePos: Vector2;
    orangeFinished: boolean;
    blueFinished: boolean;
    turnSignature?: string;
    holeElapsedMs?: number;
    stateReceivedAtMs?: number;
  } | null = null;

  constructor() {
    super({ key: "MiniGolfScene" });
  }

  public init(data: SceneInitData): void {
    this.mode = data.mode ?? "1v1";
    this.botDifficulty = data.botDifficulty ?? "medium";
    this.callbacks = data.callbacks ?? {};
    this.localPlayerRole = data.localPlayerRole ?? "orange";
    this.courseOrder = this.mode === "online" ? data.courseOrder ?? legacyRound : drawLocalRound();
    this.currentHoleIndex = data.holeIndex ?? 0;
    this.currentPlayer = "orange";
    this.isShotInProgress = false;
    this.isMatchOver = false;
    this.isPaused = false;
    this.isCanvasDraggingAim = false;
    this.isBotAiming = false;
    this.lastOnlineTurnKey = null;
    this.pendingAuthoritativeSync = null;
    this.holeScores = { orange: [], blue: [] };
    this.holeElapsedMs = 0;
    this.holeGeneration = 0;
    this.activeShotPlayback = null;
    this.botTurnPhase = null;
    this.pendingDelayedAction = null;
    this.hitBumperId = null;
    this.bumperFlashTimer = 0;
  }

  public create(): void {
    this.cameras.main.setOrigin(0, 0).setZoom(RENDER_SCALE);
    this.courseTexture = this.textures.createCanvas(
      "fairway", GAME_WIDTH * RENDER_SCALE, GAME_HEIGHT * RENDER_SCALE
    )!;
    this.add.image(0, 0, "fairway").setOrigin(0).setScale(1 / RENDER_SCALE);
    this.movingObstacleGraphics = this.add.graphics().setDepth(5);
    this.dynamicGraphics = this.add.graphics().setDepth(8);
    this.aimGraphics = this.add.graphics().setDepth(18);
    this.juice = new ArcadeJuiceController(this, {
      trailDepth: 16,
      sparkDepth: 32,
    });

    this.orangeBallContainer = createBallContainer(
      this,
      COLOR_ORANGE_BALL,
      COLOR_ORANGE_BALL_SPECULAR
    );
    this.blueBallContainer = createBallContainer(
      this,
      COLOR_BLUE_BALL,
      COLOR_BLUE_BALL_SPECULAR
    );

    this.initHole(this.currentHoleIndex);
    this.game.events.once(Phaser.Core.Events.POST_RENDER, () => this.callbacks.onCourseReady?.());

    this.input.on("pointerdown", this.handlePointerDown, this);
    this.input.on("pointermove", this.handlePointerMove, this);
    this.input.on("pointerup", this.handlePointerUp, this);
    this.input.on("pointerupoutside", this.handlePointerUp, this);

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, this.shutdown, this);
    this.events.once(Phaser.Scenes.Events.DESTROY, this.shutdown, this);

    this.callbacks.onShotMotionChange?.(false);
    this.resetTurnAimToHole();
    this.callbacks.onTurnChange?.(this.currentPlayer);
    this.callbacks.onScoreUpdate?.(this.holeScores);

    this.checkBotTurn();
  }

  private clearHoleState(): void {
    this.clearShotTimers();
    this.activeShotPlayback = null;
    this.botTurnPhase = null;
    this.pendingDelayedAction = null;
    this.isBotAiming = false;
    this.botAimPower = 0;
    this.isCanvasDraggingAim = false;
    this.hitBumperId = null;
    this.bumperFlashTimer = 0;
    this.holeElapsedMs = 0;

    this.dynamicGraphics?.clear();
    this.aimGraphics?.clear();
    this.movingObstacleGraphics?.clear();
    this.juice?.clearTrail();
  }

  private initHole(holeIndex: number): void {
    this.holeGeneration += 1;
    this.clearHoleState();
    this.currentHoleIndex = holeIndex;
    this.activeCourse = resolveCourse(this.courseOrder[holeIndex]);

    const course = this.activeCourse;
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

    renderCourseStaticGraphics(this.courseTexture, course);
    this.tweens.add({
      targets: [this.orangeBallContainer, this.blueBallContainer],
      scale: { from: 0.4, to: 1 }, duration: 380, ease: "Back.easeOut",
    });
    this.renderDynamicFrame();

    this.callbacks.onHoleChange?.(holeIndex, course);
    this.callbacks.onHoleStrokesChange?.({ orange: 0, blue: 0 });
  }

  public setPausedState(paused: boolean): void {
    this.isPaused = paused;
    if (paused) {
      this.isCanvasDraggingAim = false;
      if (this.time) this.time.paused = true;
      this.tweens?.pauseAll();
    } else {
      if (this.time) this.time.paused = false;
      this.tweens?.resumeAll();
    }
  }

  public update(_time: number, delta: number): void {
    const rawDelta = Number.isFinite(delta) ? delta : 0;
    const dtMs = this.isPaused ? 0 : Math.min(Math.max(rawDelta, 0), MAX_FRAME_DELTA_MS);

    if (dtMs > 0) {
      this.holeElapsedMs += dtMs;

      if (this.activeShotPlayback) {
        const keepPlaying = stepShotPlayback(this.activeShotPlayback, dtMs, {
          scene: this,
          course: this.activeCourse,
          juice: this.juice,
          callbacks: this.callbacks,
          ballSinkTweens: this.ballSinkTweens,
          isGenerationValid: (gen: number) => gen === this.holeGeneration,
          onBumperHit: (id: string | null, flashMs: number) => {
            this.hitBumperId = id;
            this.bumperFlashTimer = flashMs;
          },
        });
        if (!keepPlaying) {
          this.activeShotPlayback = null;
        }
      } else if (this.botTurnPhase) {
        this.updateBotTurnPhase(dtMs);
      } else if (this.pendingDelayedAction) {
        this.updatePendingDelayedAction(dtMs);
      }

      if (this.hitBumperId && this.bumperFlashTimer > 0) {
        this.bumperFlashTimer -= dtMs;
        if (this.bumperFlashTimer <= 0) {
          this.hitBumperId = null;
        }
      }
    }

    this.renderDynamicFrame();
    this.renderAimGuide();
    this.juice?.update(_time, dtMs);
  }

  private renderDynamicFrame(): void {
    renderDynamicCourseGraphics(
      this.dynamicGraphics,
      this.movingObstacleGraphics,
      this.activeCourse,
      this.holeElapsedMs,
      this.hitBumperId,
      this.bumperFlashTimer
    );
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

    renderAimGuideGraphics(
      this.aimGraphics,
      this.activeCourse,
      previewBallPos,
      aimVec,
      previewPower,
      isPowerStep,
      maxGuidePoints,
      this.holeElapsedMs
    );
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
    const course = this.activeCourse;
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
    if (pointer.x / RENDER_SCALE < 0 || pointer.x / RENDER_SCALE > GAME_WIDTH || pointer.y / RENDER_SCALE < 0 || pointer.y / RENDER_SCALE > GAME_HEIGHT) {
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
      pointer.x / RENDER_SCALE - currentBall.ballPosition.x,
      pointer.y / RENDER_SCALE - currentBall.ballPosition.y
    );
    if (dist < 4) {
      return;
    }

    const nextAngle = computeAngleTowardPoint(
      currentBall.ballPosition.x,
      currentBall.ballPosition.y,
      pointer.x / RENDER_SCALE,
      pointer.y / RENDER_SCALE,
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

  public executePlayerShot(
    player: MiniGolfPlayer,
    aim: Vector2,
    power: number
  ): void {
    if (this.isShotInProgress) return;
    this.isShotInProgress = true;
    this.isCanvasDraggingAim = false;
    this.callbacks.onShotMotionChange?.(true);

    const course = this.activeCourse;
    const playerHole = this.holeState[player];

    this.callbacks.onAudioPlay?.("swing");
    this.callbacks.onAudioPlay?.("hit");

    const sim = simulateShot(course, playerHole.ballPosition, aim, power, this.holeElapsedMs);

    const isFirstStroke = playerHole.strokes === 0;

    this.animateShot(player, sim, () => {
      playerHole.strokes += 1;

      if (sim.waterHazard) {
        playerHole.strokes = Math.min(playerHole.strokes + 1, MAX_STROKES_PER_HOLE);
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
        this.callbacks.onAudioPlay?.("holeComplete");
        this.holeScores.orange.push(this.holeState.orange.strokes);
        this.holeScores.blue.push(this.holeState.blue.strokes);
        this.callbacks.onScoreUpdate?.(this.holeScores);
        this.callbacks.onHoleStrokesChange?.({
          orange: this.holeState.orange.strokes,
          blue: this.holeState.blue.strokes,
        });

        if (this.currentHoleIndex < this.courseOrder.length - 1) {
          this.pendingDelayedAction = {
            remainingMs: NEXT_HOLE_DELAY_MS,
            callback: () => {
              this.callbacks.onAudioPlay?.("scorecard");
              const nextHoleIndex = this.currentHoleIndex + 1;
              this.currentPlayer = nextHoleIndex % 2 === 0 ? "orange" : "blue";
              this.initHole(nextHoleIndex);
              this.isShotInProgress = false;
              this.callbacks.onShotMotionChange?.(false);
              this.resetTurnAimToHole();
              this.callbacks.onTurnChange?.(this.currentPlayer);
              this.checkBotTurn();
            },
          };
        } else {
          this.isMatchOver = true;
          this.pendingDelayedAction = {
            remainingMs: MATCH_OVER_DELAY_MS,
            callback: () => {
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
            },
          };
        }
      } else {
        this.currentPlayer = !otherHole.finished ? otherPlayer : player;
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
    const ballColor =
      player === "orange" ? COLOR_ORANGE_BALL : COLOR_BLUE_BALL;
    const trailId = `trail-${player}-${this.holeGeneration}`;

    if (sim.trajectory.length <= 1) {
      ballContainer.setPosition(sim.finalPosition.x, sim.finalPosition.y);
      this.juice?.clearTrail(trailId);
      onComplete();
      return;
    }

    this.activeShotPlayback = createShotPlayback({
      generation: this.holeGeneration,
      player,
      ballContainer,
      trailId,
      ballColor,
      sim,
      sinkLabel,
      onComplete,
    });
  }

  private checkBotTurn(): void {
    if (this.mode !== "vs-bot") return;
    if (this.currentPlayer !== "blue") return;
    if (this.isShotInProgress || this.isMatchOver) return;
    const blueHole = this.holeState.blue;
    if (blueHole.finished) return;

    this.botTurnPhase = {
      stage: "hesitating",
      remainingMs: BOT_HESITATION_MS,
    };
  }

  private updateBotTurnPhase(dtMs: number): void {
    const phase = this.botTurnPhase;
    if (!phase) return;

    phase.remainingMs -= dtMs;

    if (phase.stage === "hesitating" && phase.remainingMs <= 0) {
      const overshootMs = Math.max(0, -phase.remainingMs);
      const previewMs = Math.max(0, BOT_AIM_PREVIEW_MS - overshootMs);

      if (
        this.mode !== "vs-bot" ||
        this.currentPlayer !== "blue" ||
        this.isShotInProgress ||
        this.isMatchOver ||
        this.holeState.blue.finished
      ) {
        this.botTurnPhase = null;
        this.isBotAiming = false;
        return;
      }

      const decision = MiniGolfBotController.calculateShot(
        this.activeCourse,
        this.holeState.blue.ballPosition,
        this.botDifficulty,
        this.holeElapsedMs + previewMs
      );

      this.botAimVector = decision.aim;
      this.botAimPower = decision.power;
      this.isBotAiming = true;

      phase.stage = "aiming";
      phase.remainingMs = previewMs;
      phase.decision = decision;
      return;
    }

    if (phase.stage === "aiming" && phase.remainingMs <= 0) {
      if (
        this.mode !== "vs-bot" ||
        this.currentPlayer !== "blue" ||
        this.isShotInProgress ||
        this.isMatchOver ||
        this.holeState.blue.finished
      ) {
        this.botTurnPhase = null;
        this.isBotAiming = false;
        return;
      }

      this.isBotAiming = false;
      this.aimGraphics.clear();
      if (phase.decision) {
        this.executePlayerShot("blue", phase.decision.aim, phase.decision.power);
      }
      this.botTurnPhase = null;
    }
  }

  private updatePendingDelayedAction(dtMs: number): void {
    const action = this.pendingDelayedAction;
    if (!action) return;
    action.remainingMs -= dtMs;
    if (action.remainingMs <= 0) {
      this.pendingDelayedAction = null;
      const cb = action.callback;
      cb();
    }
  }

  public playAuthoritativeShot(
    player: MiniGolfPlayer,
    trajectory: TrajectoryPoint[],
    events: PhysicsEvent[],
    finalPosition: Vector2,
    sunk: boolean,
    waterHazard: boolean,
    onComplete?: () => void,
    initialTimeMs?: number
  ): void {
    this.isShotInProgress = true;
    this.isCanvasDraggingAim = false;
    this.callbacks.onShotMotionChange?.(true);
    this.callbacks.onAudioPlay?.("swing");
    this.callbacks.onAudioPlay?.("hit");

    if (typeof initialTimeMs === "number" && Number.isFinite(initialTimeMs)) {
      this.holeElapsedMs = Math.max(0, initialTimeMs);
      this.renderDynamicFrame();
    }

    const lastTraj = trajectory[trajectory.length - 1];
    const totalSteps = Math.max(trajectory.length, Math.round((lastTraj?.t ?? 0) * 120));

    const sim: SimulationResult = {
      trajectory,
      finalPosition,
      sunk,
      waterHazard,
      events,
      settled: true,
      totalSteps,
    };

    this.animateShot(
      player,
      sim,
      () => {
        this.isShotInProgress = false;

        if (this.pendingAuthoritativeSync) {
          const pending = this.pendingAuthoritativeSync;
          this.pendingAuthoritativeSync = null;
          this.applyAuthoritativeSyncNow(pending);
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
      },
      sunk ? "SUNK!" : ""
    );
  }

  public syncAuthoritativeState(
    holeIndex: number,
    currentPlayer: MiniGolfPlayer,
    orangePos: Vector2,
    bluePos: Vector2,
    orangeFinished: boolean,
    blueFinished: boolean,
    turnSignature?: string,
    holeElapsedMs?: number,
    stateReceivedAtMs?: number
  ): void {
    const syncData = {
      holeIndex,
      currentPlayer,
      orangePos: { ...orangePos },
      bluePos: { ...bluePos },
      orangeFinished,
      blueFinished,
      turnSignature,
      holeElapsedMs,
      stateReceivedAtMs,
    };

    if (this.isShotInProgress) {
      this.pendingAuthoritativeSync = syncData;
      return;
    }

    this.applyAuthoritativeSyncNow(syncData);
  }

  private applyAuthoritativeSyncNow(sync: {
    holeIndex: number;
    currentPlayer: MiniGolfPlayer;
    orangePos: Vector2;
    bluePos: Vector2;
    orangeFinished: boolean;
    blueFinished: boolean;
    turnSignature?: string;
    holeElapsedMs?: number;
    stateReceivedAtMs?: number;
  }): void {
    const holeChanged = this.currentHoleIndex !== sync.holeIndex;
    const isInitialSync = this.lastOnlineTurnKey === null;

    if (holeChanged) {
      this.currentHoleIndex = sync.holeIndex;
      this.initHole(sync.holeIndex);
    }

    if (typeof sync.holeElapsedMs === "number" && Number.isFinite(sync.holeElapsedMs)) {
      const sinceRecvMs =
        typeof sync.stateReceivedAtMs === "number" && sync.stateReceivedAtMs > 0
          ? Math.max(0, performance.now() - sync.stateReceivedAtMs)
          : 0;
      const targetElapsedMs = Math.max(0, sync.holeElapsedMs + sinceRecvMs);
      if (
        holeChanged ||
        isInitialSync ||
        Math.abs(targetElapsedMs - this.holeElapsedMs) > 150
      ) {
        this.holeElapsedMs = targetElapsedMs;
        this.renderDynamicFrame();
      }
    }

    this.currentPlayer = sync.currentPlayer;
    this.holeState.orange.ballPosition = { ...sync.orangePos };
    this.holeState.blue.ballPosition = { ...sync.bluePos };
    this.holeState.orange.finished = sync.orangeFinished;
    this.holeState.blue.finished = sync.blueFinished;

    this.orangeBallContainer.setPosition(sync.orangePos.x, sync.orangePos.y);
    this.orangeBallContainer.setScale(1);
    this.orangeBallContainer.setAlpha(this.holeState.orange.finished ? 0 : 1);

    this.blueBallContainer.setPosition(sync.bluePos.x, sync.bluePos.y);
    this.blueBallContainer.setScale(1);
    this.blueBallContainer.setAlpha(this.holeState.blue.finished ? 0 : 1);

    const resolvedKey =
      sync.turnSignature ??
      `${sync.holeIndex}:${sync.currentPlayer}:${Math.round(sync.orangePos.x)},${Math.round(sync.orangePos.y)}:${Math.round(sync.bluePos.x)},${Math.round(sync.bluePos.y)}`;
    if (resolvedKey !== this.lastOnlineTurnKey) {
      this.lastOnlineTurnKey = resolvedKey;
      this.resetTurnAimToHole();
    }
  }

  public restartMatch(): void {
    this.holeGeneration += 1;
    this.isPaused = false;
    if (this.time) this.time.paused = false;
    this.tweens?.resumeAll();
    this.juice?.reset();
    this.holeScores = { orange: [], blue: [] };
    this.isMatchOver = false;
    this.isShotInProgress = false;
    this.isCanvasDraggingAim = false;
    this.lastOnlineTurnKey = null;
    this.pendingAuthoritativeSync = null;
    this.activeShotPlayback = null;
    this.botTurnPhase = null;
    this.pendingDelayedAction = null;
    this.hitBumperId = null;
    this.bumperFlashTimer = 0;
    this.currentPlayer = "orange";
    this.courseOrder = drawLocalRound();
    this.initHole(0);
    this.resetTurnAimToHole();
    this.callbacks.onShotMotionChange?.(false);
    this.callbacks.onTurnChange?.(this.currentPlayer);
    this.callbacks.onScoreUpdate?.(this.holeScores);
    this.checkBotTurn();
  }

  private clearShotTimers(): void {
    this.ballSinkTweens.forEach((tween) => tween.stop());
    this.ballSinkTweens = [];
  }

  private showWaterHazardBanner(): void {
    const banner = this.add
      .text(
        GAME_WIDTH / 2,
        GAME_HEIGHT / 2 - 25,
        "WATER HAZARD! +1 PENALTY",
        {
          fontSize: "13px",
          fontStyle: "bold",
          color: "#ffffff",
          backgroundColor: "#0369a1",
          padding: { x: 12, y: 6 },
        }
      )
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

  private shutdown(): void {
    this.holeGeneration += 1;
    this.clearHoleState();
    this.juice?.destroy();
    this.juice = null;
    this.input.off("pointerdown", this.handlePointerDown, this);
    this.input.off("pointermove", this.handlePointerMove, this);
    this.input.off("pointerup", this.handlePointerUp, this);
    this.input.off("pointerupoutside", this.handlePointerUp, this);
  }
}
