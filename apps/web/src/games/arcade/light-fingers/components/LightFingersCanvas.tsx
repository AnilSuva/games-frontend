"use client";

import React, { useRef, useEffect, useCallback } from "react";
import { haptics } from "@/platform/haptics/haptics";
import type {
  GameEvent,
  LightFingersState,
  PlayerId,
  MoneyItem,
  TouchClaw,
} from "../logic/types";
import {
  VIRTUAL_WIDTH,
  VIRTUAL_HEIGHT,
  WINNING_SCORE,
  PLAYFIELD_MIN_X,
  PLAYFIELD_MAX_X,
  VAULT_TOP_Y,
  VAULT_BOTTOM_Y,
  VAULT_MOUTH_MIN_X,
  VAULT_MOUTH_MAX_X,
} from "../config/constants";
import { hitTestItem, screenToWorld } from "../logic/pullPhysics";

interface LightFingersCanvasProps {
  state: LightFingersState;
  stateRef?: React.RefObject<LightFingersState>;
  pendingEventsRef?: React.MutableRefObject<GameEvent[]>;
  onPointerDown: (playerId: PlayerId, touchId: number, x: number, y: number) => void;
  onPointerMove: (playerId: PlayerId, touchId: number, x: number, y: number) => void;
  onPointerUp: (playerId: PlayerId, touchId: number) => void;
}

interface FloatingText {
  id: number;
  text: string;
  x: number;
  y: number;
  color: string;
  alpha: number;
  scale: number;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  size: number;
  alpha: number;
  life: number;
  maxLife: number;
  shape: "spark" | "confetti";
  rot: number;
  vRot: number;
}

const MAX_CANVAS_PARTICLES = 90;

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export const LightFingersCanvas: React.FC<LightFingersCanvasProps> = ({
  state,
  stateRef: externalStateRef,
  pendingEventsRef,
  onPointerDown,
  onPointerMove,
  onPointerUp,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const internalStateRef = useRef<LightFingersState>(state);
  useEffect(() => {
    internalStateRef.current = state;
  }, [state]);

  const activeStateRef = externalStateRef ?? internalStateRef;

  // Mutable active touch/mouse assignments keyed by pointerId
  const touchPlayerMap = useRef<Map<number, PlayerId>>(new Map());

  // Visual effects state
  const floatingTexts = useRef<FloatingText[]>([]);
  const particles = useRef<Particle[]>([]);
  const nextParticleId = useRef<number>(1);

  // Vault animation flash timers
  const blueVaultFlash = useRef<number>(0);
  const orangeVaultFlash = useRef<number>(0);

  // Screen shake on banknote rip
  const screenShake = useRef<number>(0);

  const enqueueVisualEvents = useCallback((events: readonly GameEvent[]) => {
    if (!events || events.length === 0) return;
    const reducedMotion = prefersReducedMotion();

    for (const ev of events) {
      if (ev.kind === "coin_collected" || ev.kind === "banknote_collected") {
        const isBlue = ev.playerId === "blue";
        const color = isBlue ? "#3b82f6" : "#f97316";
        const val = ev.value || (ev.kind === "coin_collected" ? 1 : 3);

        if (isBlue) blueVaultFlash.current = 0.35;
        else orangeVaultFlash.current = 0.35;

        haptics.place();

        floatingTexts.current.push({
          id: nextParticleId.current++,
          text: `+${val}`,
          x: ev.x || VIRTUAL_WIDTH / 2,
          y: isBlue ? VAULT_TOP_Y + 50 : VAULT_BOTTOM_Y - 50,
          color,
          alpha: 1.0,
          scale: val === 3 ? 1.5 : 1.15,
        });

        const burstColor = ev.kind === "coin_collected" ? "#fbbf24" : "#4ade80";
        const burstCount = reducedMotion ? 6 : 16;
        for (let p = 0; p < burstCount; p++) {
          const angle = Math.random() * Math.PI * 2;
          const speed = 90 + Math.random() * 180;
          particles.current.push({
            x: ev.x || VIRTUAL_WIDTH / 2,
            y: isBlue ? VAULT_TOP_Y + 20 : VAULT_BOTTOM_Y - 20,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            color: p % 3 === 0 ? "#ffffff" : burstColor,
            size: 3.5 + Math.random() * 4,
            alpha: 1.0,
            life: 0,
            maxLife: 0.42 + Math.random() * 0.24,
            shape: "spark",
            rot: angle,
            vRot: (Math.random() - 0.5) * 6,
          });
        }
        if (particles.current.length > MAX_CANVAS_PARTICLES) {
          particles.current.splice(0, particles.current.length - MAX_CANVAS_PARTICLES);
        }
      } else if (ev.kind === "banknote_ripped") {
        screenShake.current = 0.25;
        haptics.impact();

        const ripCount = reducedMotion ? 10 : 28;
        for (let p = 0; p < ripCount; p++) {
          const angle = Math.random() * Math.PI * 2;
          const speed = 140 + Math.random() * 260;
          particles.current.push({
            x: ev.x || VIRTUAL_WIDTH / 2,
            y: ev.y || VIRTUAL_HEIGHT / 2,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            color: Math.random() > 0.35 ? "#dcfce7" : "#22c55e",
            size: 4.5 + Math.random() * 4.5,
            alpha: 1.0,
            life: 0,
            maxLife: 0.55 + Math.random() * 0.3,
            shape: "confetti",
            rot: Math.random() * Math.PI * 2,
            vRot: (Math.random() - 0.5) * 14,
          });
        }
        if (particles.current.length > MAX_CANVAS_PARTICLES) {
          particles.current.splice(0, particles.current.length - MAX_CANVAS_PARTICLES);
        }
      }
    }
  }, []);

  // Standalone fallback if external pendingEventsRef is not supplied
  useEffect(() => {
    if (pendingEventsRef) return;
    if (state.recentEvents && state.recentEvents.length > 0) {
      enqueueVisualEvents(state.recentEvents);
    }
  }, [pendingEventsRef, state.recentEvents, enqueueVisualEvents]);

  // Clear local pointer map cleanly on mode switch or restart when claws empty
  useEffect(() => {
    if (state.status !== "playing" || state.claws.length === 0) {
      touchPlayerMap.current.clear();
    }
  }, [state.status, state.claws.length, state.mode]);

  const getWorldCoords = useCallback((clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    return screenToWorld(clientX, clientY, canvas.getBoundingClientRect());
  }, []);

  const resolvePlayerForPointer = useCallback(
    (x: number, y: number, currentState: LightFingersState): PlayerId => {
      if (currentState.mode === "bot") {
        return "orange";
      }

      const defaultPlayer: PlayerId = y < VIRTUAL_HEIGHT / 2 ? "blue" : "orange";

      // If two players grab the same middle-arena item (even across center line),
      // allow the second distinct pointer to oppose the existing holder in tug-of-war!
      for (const item of currentState.items) {
        if (item.grabbedBy.length === 1 && hitTestItem(item, x, y).hit) {
          const holder = item.grabbedBy[0].playerId;
          if (holder === defaultPlayer) {
            return holder === "blue" ? "orange" : "blue";
          }
        }
      }

      return defaultPlayer;
    },
    []
  );

  const releasePointer = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      const playerId = touchPlayerMap.current.get(e.pointerId);
      if (!playerId) return;

      touchPlayerMap.current.delete(e.pointerId);

      try {
        if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {
        // Browsers can throw if capture already ended implicitly
      }

      onPointerUp(playerId, e.pointerId);
    },
    [onPointerUp]
  );

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      e.preventDefault();

      const coords = getWorldCoords(e.clientX, e.clientY);
      if (!coords) return;

      try {
        e.currentTarget.setPointerCapture?.(e.pointerId);
      } catch {
        // Ignore capture failure on synthetic or restricted events
      }

      const playerId = resolvePlayerForPointer(coords.x, coords.y, activeStateRef.current);
      touchPlayerMap.current.set(e.pointerId, playerId);
      onPointerDown(playerId, e.pointerId, coords.x, coords.y);
    },
    [activeStateRef, getWorldCoords, onPointerDown, resolvePlayerForPointer]
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      const playerId = touchPlayerMap.current.get(e.pointerId);
      if (!playerId) return;

      // Guard desktop mouse drags that released outside window bounds
      if (e.pointerType === "mouse" && (e.buttons & 1) === 0) {
        releasePointer(e);
        return;
      }

      e.preventDefault();
      const coords = getWorldCoords(e.clientX, e.clientY);
      if (!coords) return;

      onPointerMove(playerId, e.pointerId, coords.x, coords.y);
    },
    [getWorldCoords, onPointerMove, releasePointer]
  );

  // Continuous 60fps Canvas Render Loop & Responsive DPR Backing Store
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let animId = 0;
    let lastTime = performance.now();
    let activeDpr = 1;

    const syncCanvasResolution = () => {
      activeDpr =
        typeof window !== "undefined" ? Math.min(window.devicePixelRatio || 1, 2) : 1;
      const targetW = Math.round(VIRTUAL_WIDTH * activeDpr);
      const targetH = Math.round(VIRTUAL_HEIGHT * activeDpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
    };

    syncCanvasResolution();

    const resizeObserver =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(() => syncCanvasResolution())
        : null;
    if (resizeObserver && containerRef.current) {
      resizeObserver.observe(containerRef.current);
    }
    window.addEventListener("resize", syncCanvasResolution);
    document.addEventListener("fullscreenchange", syncCanvasResolution);

    const render = (currentTime: number) => {
      const rawDt = (currentTime - lastTime) / 1000;
      const dt = Math.min(Math.max(rawDt, 0), 0.05);
      lastTime = currentTime;
      const reducedMotion = prefersReducedMotion();
      const currentState = activeStateRef.current;

      if (pendingEventsRef && pendingEventsRef.current.length > 0) {
        const queued = pendingEventsRef.current.splice(0, pendingEventsRef.current.length);
        enqueueVisualEvents(queued);
      }

      if (blueVaultFlash.current > 0) blueVaultFlash.current = Math.max(0, blueVaultFlash.current - dt);
      if (orangeVaultFlash.current > 0) orangeVaultFlash.current = Math.max(0, orangeVaultFlash.current - dt);
      if (screenShake.current > 0) screenShake.current = Math.max(0, screenShake.current - dt);

      ctx.setTransform(activeDpr, 0, 0, activeDpr, 0, 0);
      ctx.clearRect(0, 0, VIRTUAL_WIDTH, VIRTUAL_HEIGHT);

      ctx.save();

      if (screenShake.current > 0 && !reducedMotion) {
        const shakeMag = screenShake.current * 14;
        const sx = (Math.random() - 0.5) * shakeMag;
        const sy = (Math.random() - 0.5) * shakeMag;
        ctx.translate(sx, sy);
      }

      // Check vault hover illumination for grabbed items
      let blueHover = false;
      let orangeHover = false;
      for (const item of currentState.items) {
        if (item.grabbedBy.length > 0) {
          if (item.y <= VAULT_TOP_Y + 95) blueHover = true;
          if (item.y >= VAULT_BOTTOM_Y - 95) orangeHover = true;
        }
      }

      // 1. Draw Table Surface & Rails
      drawBackground(ctx);

      // 2. Draw Vaults (Blue top, Orange bottom)
      drawVaults(
        ctx,
        currentState,
        blueVaultFlash.current > 0,
        orangeVaultFlash.current > 0,
        blueHover,
        orangeHover
      );

      // 3. Draw Money Items (Coins, Banknotes, Torn Pieces) with grab lift & tug stretch
      drawItems(ctx, currentState.items, currentState.claws, reducedMotion);

      // 4. Draw Elastic Arms & Cat Paws
      drawClaws(ctx, currentState.claws);

      // 5. Draw Spark & Confetti Particles
      drawParticles(ctx, particles.current, dt);

      // 6. Draw Floating Score Texts
      drawFloatingTexts(ctx, floatingTexts.current, dt);

      ctx.restore();

      animId = requestAnimationFrame(render);
    };

    animId = requestAnimationFrame(render);
    return () => {
      cancelAnimationFrame(animId);
      resizeObserver?.disconnect();
      window.removeEventListener("resize", syncCanvasResolution);
      document.removeEventListener("fullscreenchange", syncCanvasResolution);
    };
  }, [activeStateRef, pendingEventsRef, enqueueVisualEvents]);

  return (
    <div
      ref={containerRef}
      className="relative w-full h-full flex items-center justify-center select-none touch-none"
      style={{ containerType: "size", touchAction: "none" }}
    >
      <div
        className="relative select-none touch-none flex items-center justify-center shadow-2xl rounded-2xl overflow-hidden border-2 border-[#1c1917] bg-[#0c120c]"
        style={{
          aspectRatio: `${VIRTUAL_WIDTH} / ${VIRTUAL_HEIGHT}`,
          width: "min(100cqw, calc(100cqh * 0.75), 560px)",
          maxHeight: "100%",
          touchAction: "none",
        }}
      >
        <canvas
          ref={canvasRef}
          className="w-full h-full block cursor-grab active:cursor-grabbing select-none touch-none"
          style={{ touchAction: "none" }}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={releasePointer}
          onPointerCancel={releasePointer}
          onLostPointerCapture={releasePointer}
          onContextMenu={(e) => e.preventDefault()}
        />
      </div>
    </div>
  );
};

/**
 * Draws the tactile tabletop felt with guide lines and wooden side rails.
 */
function drawBackground(ctx: CanvasRenderingContext2D): void {
  const bgGrad = ctx.createRadialGradient(
    VIRTUAL_WIDTH / 2,
    VIRTUAL_HEIGHT / 2,
    50,
    VIRTUAL_WIDTH / 2,
    VIRTUAL_HEIGHT / 2,
    450
  );
  bgGrad.addColorStop(0, "#1b4d3e");
  bgGrad.addColorStop(0.7, "#143a2f");
  bgGrad.addColorStop(1, "#0d261e");
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, VIRTUAL_WIDTH, VIRTUAL_HEIGHT);

  ctx.fillStyle = "rgba(255, 255, 255, 0.035)";
  for (let x = PLAYFIELD_MIN_X; x <= PLAYFIELD_MAX_X; x += 36) {
    for (let y = VAULT_TOP_Y + 40; y <= VAULT_BOTTOM_Y - 40; y += 36) {
      ctx.fillRect(x - 1, y - 1, 2, 2);
    }
  }

  ctx.strokeStyle = "rgba(255, 255, 255, 0.1)";
  ctx.lineWidth = 2;
  ctx.setLineDash([8, 8]);
  ctx.beginPath();
  ctx.moveTo(PLAYFIELD_MIN_X, VIRTUAL_HEIGHT / 2);
  ctx.lineTo(PLAYFIELD_MAX_X, VIRTUAL_HEIGHT / 2);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.beginPath();
  ctx.arc(VIRTUAL_WIDTH / 2, VIRTUAL_HEIGHT / 2, 54, 0, Math.PI * 2);
  ctx.strokeStyle = "rgba(255, 255, 255, 0.08)";
  ctx.lineWidth = 3;
  ctx.stroke();

  const leftRailWidth = PLAYFIELD_MIN_X;
  const rightRailX = PLAYFIELD_MAX_X;
  const rightRailWidth = VIRTUAL_WIDTH - PLAYFIELD_MAX_X;

  const woodGradLeft = ctx.createLinearGradient(0, 0, leftRailWidth, 0);
  woodGradLeft.addColorStop(0, "#2c1810");
  woodGradLeft.addColorStop(0.7, "#4a2818");
  woodGradLeft.addColorStop(1, "#1e100a");
  ctx.fillStyle = woodGradLeft;
  ctx.fillRect(0, 0, leftRailWidth, VIRTUAL_HEIGHT);

  const woodGradRight = ctx.createLinearGradient(rightRailX, 0, VIRTUAL_WIDTH, 0);
  woodGradRight.addColorStop(0, "#1e100a");
  woodGradRight.addColorStop(0.3, "#4a2818");
  woodGradRight.addColorStop(1, "#2c1810");
  ctx.fillStyle = woodGradRight;
  ctx.fillRect(rightRailX, 0, rightRailWidth, VIRTUAL_HEIGHT);

  ctx.strokeStyle = "#854d0e";
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(leftRailWidth, 0);
  ctx.lineTo(leftRailWidth, VIRTUAL_HEIGHT);
  ctx.moveTo(rightRailX, 0);
  ctx.lineTo(rightRailX, VIRTUAL_HEIGHT);
  ctx.stroke();
}

/**
 * Draws the high-security Steel Safe Vaults at top and bottom.
 */
function drawVaults(
  ctx: CanvasRenderingContext2D,
  state: LightFingersState,
  blueFlash: boolean,
  orangeFlash: boolean,
  blueHover: boolean,
  orangeHover: boolean
): void {
  const topVaultHeight = VAULT_TOP_Y;

  if (blueHover) {
    const hoverGlow = ctx.createLinearGradient(0, topVaultHeight, 0, topVaultHeight + 70);
    hoverGlow.addColorStop(0, "rgba(56, 189, 248, 0.26)");
    hoverGlow.addColorStop(1, "rgba(56, 189, 248, 0)");
    ctx.fillStyle = hoverGlow;
    ctx.fillRect(VAULT_MOUTH_MIN_X, topVaultHeight, VAULT_MOUTH_MAX_X - VAULT_MOUTH_MIN_X, 70);
  }

  const blueGrad = ctx.createLinearGradient(0, 0, 0, topVaultHeight);
  blueGrad.addColorStop(0, blueFlash ? "#3b82f6" : "#1e293b");
  blueGrad.addColorStop(1, blueFlash ? "#1d4ed8" : "#0f172a");
  ctx.fillStyle = blueGrad;
  ctx.fillRect(0, 0, VIRTUAL_WIDTH, topVaultHeight);

  ctx.fillStyle = blueHover ? "#60a5fa" : "#2563eb";
  ctx.fillRect(0, topVaultHeight - 6, VIRTUAL_WIDTH, 6);

  ctx.fillStyle = "#020617";
  ctx.fillRect(VAULT_MOUTH_MIN_X, topVaultHeight - 16, VAULT_MOUTH_MAX_X - VAULT_MOUTH_MIN_X, 16);

  ctx.fillStyle = blueFlash || blueHover ? "#bae6fd" : "#38bdf8";
  ctx.fillRect(
    VAULT_MOUTH_MIN_X + 20,
    topVaultHeight - 6,
    VAULT_MOUTH_MAX_X - VAULT_MOUTH_MIN_X - 40,
    blueHover ? 6 : 4
  );

  drawVaultDial(ctx, 60, topVaultHeight / 2 - 3, "#3b82f6");

  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 18px ui-sans-serif, system-ui, sans-serif";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(
    state.mode === "bot" ? "CPU BOT (BLUE)" : "PLAYER 2 (BLUE)",
    105,
    topVaultHeight / 2 - 3
  );

  drawScoreDisplay(ctx, VIRTUAL_WIDTH - 65, topVaultHeight / 2 - 3, state.score.blue, "#60a5fa");

  const orangeY = VAULT_BOTTOM_Y;
  const bottomVaultHeight = VIRTUAL_HEIGHT - VAULT_BOTTOM_Y;

  if (orangeHover) {
    const hoverGlow = ctx.createLinearGradient(0, orangeY, 0, orangeY - 70);
    hoverGlow.addColorStop(0, "rgba(251, 146, 60, 0.28)");
    hoverGlow.addColorStop(1, "rgba(251, 146, 60, 0)");
    ctx.fillStyle = hoverGlow;
    ctx.fillRect(VAULT_MOUTH_MIN_X, orangeY - 70, VAULT_MOUTH_MAX_X - VAULT_MOUTH_MIN_X, 70);
  }

  const orangeGrad = ctx.createLinearGradient(0, orangeY, 0, VIRTUAL_HEIGHT);
  orangeGrad.addColorStop(0, orangeFlash ? "#ea580c" : "#0f172a");
  orangeGrad.addColorStop(1, orangeFlash ? "#c2410c" : "#1e293b");
  ctx.fillStyle = orangeGrad;
  ctx.fillRect(0, orangeY, VIRTUAL_WIDTH, bottomVaultHeight);

  ctx.fillStyle = orangeHover ? "#fb923c" : "#ea580c";
  ctx.fillRect(0, orangeY, VIRTUAL_WIDTH, 6);

  ctx.fillStyle = "#020617";
  ctx.fillRect(VAULT_MOUTH_MIN_X, orangeY, VAULT_MOUTH_MAX_X - VAULT_MOUTH_MIN_X, 16);

  ctx.fillStyle = orangeFlash || orangeHover ? "#fed7aa" : "#fb923c";
  ctx.fillRect(
    VAULT_MOUTH_MIN_X + 20,
    orangeHover ? orangeY : orangeY + 2,
    VAULT_MOUTH_MAX_X - VAULT_MOUTH_MIN_X - 40,
    orangeHover ? 6 : 4
  );

  drawVaultDial(ctx, 60, orangeY + bottomVaultHeight / 2 + 3, "#f97316");

  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 18px ui-sans-serif, system-ui, sans-serif";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(
    state.mode === "bot" ? "YOU (ORANGE)" : "PLAYER 1 (ORANGE)",
    105,
    orangeY + bottomVaultHeight / 2 + 3
  );

  drawScoreDisplay(ctx, VIRTUAL_WIDTH - 65, orangeY + bottomVaultHeight / 2 + 3, state.score.orange, "#fb923c");
}

function drawVaultDial(ctx: CanvasRenderingContext2D, x: number, y: number, accentColor: string): void {
  ctx.save();
  ctx.translate(x, y);

  ctx.fillStyle = "#334155";
  ctx.beginPath();
  ctx.arc(0, 0, 26, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#475569";
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = "#0f172a";
  ctx.beginPath();
  ctx.arc(0, 0, 20, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = "#94a3b8";
  ctx.lineWidth = 1.5;
  for (let i = 0; i < 8; i++) {
    const angle = (i * Math.PI) / 4;
    ctx.beginPath();
    ctx.moveTo(Math.cos(angle) * 14, Math.sin(angle) * 14);
    ctx.lineTo(Math.cos(angle) * 19, Math.sin(angle) * 19);
    ctx.stroke();
  }

  ctx.fillStyle = accentColor;
  ctx.beginPath();
  ctx.arc(0, 0, 8, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawScoreDisplay(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  score: number,
  glowColor: string
): void {
  ctx.save();
  ctx.translate(x, y);

  ctx.fillStyle = "#020617";
  ctx.strokeStyle = "#334155";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(-45, -20, 90, 40, [8]);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = glowColor;
  ctx.font = "bold 24px ui-monospace, SFMono-Regular, Menlo, monospace";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(`${score}/${WINNING_SCORE}`, 0, 1);

  ctx.restore();
}

function drawClaws(ctx: CanvasRenderingContext2D, claws: TouchClaw[]): void {
  for (const claw of claws) {
    const isBlue = claw.playerId === "blue";
    const primaryColor = isBlue ? "#2563eb" : "#ea580c";
    const padColor = isBlue ? "#bfdbfe" : "#fed7aa";
    const shadowColor = "rgba(0, 0, 0, 0.35)";

    const originX = claw.originX;
    const originY = claw.originY;
    const dx = claw.x - originX;
    const dy = claw.y - originY;
    const dist = Math.hypot(dx, dy);
    const angle = Math.atan2(dy, dx);

    ctx.save();
    ctx.strokeStyle = shadowColor;
    ctx.lineWidth = 8;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(originX, originY + 6);
    ctx.lineTo(claw.x, claw.y + 6);
    ctx.stroke();

    ctx.strokeStyle = "#0f172a";
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.moveTo(originX, originY);
    ctx.lineTo(claw.x, claw.y);
    ctx.stroke();

    ctx.strokeStyle = primaryColor;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(originX, originY);
    ctx.lineTo(claw.x, claw.y);
    ctx.stroke();

    const numStripes = Math.floor(dist / 22);
    ctx.strokeStyle = padColor;
    ctx.lineWidth = 3;
    for (let s = 1; s < numStripes; s++) {
      const t = s / numStripes;
      const px = originX + dx * t;
      const py = originY + dy * t;
      const perpAngle = angle + Math.PI / 2;
      ctx.beginPath();
      ctx.moveTo(px - Math.cos(perpAngle) * 4, py - Math.sin(perpAngle) * 4);
      ctx.lineTo(px + Math.cos(perpAngle) * 4, py + Math.sin(perpAngle) * 4);
      ctx.stroke();
    }

    ctx.fillStyle = "#334155";
    ctx.beginPath();
    ctx.arc(originX, originY, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = primaryColor;
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.restore();

    ctx.save();
    ctx.strokeStyle = padColor;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(claw.x, claw.y, 22, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = padColor;
    ctx.beginPath();
    ctx.arc(claw.x, claw.y, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.translate(claw.x, claw.y);
    ctx.rotate(angle - Math.PI / 2);
    drawCatPaw(ctx, primaryColor, padColor, claw.isGrabbing);
    ctx.restore();
  }
}

function drawCatPaw(
  ctx: CanvasRenderingContext2D,
  pawColor: string,
  padColor: string,
  isGrabbing: boolean
): void {
  ctx.fillStyle = "rgba(0, 0, 0, 0.25)";
  ctx.beginPath();
  ctx.ellipse(2, 6, 26, 22, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "#ffffff";
  ctx.strokeStyle = "#1e293b";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.ellipse(0, 0, 26, 22, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = pawColor;
  ctx.beginPath();
  ctx.roundRect(-14, -28, 28, 20, [6]);
  ctx.fill();
  ctx.strokeStyle = "#1e293b";
  ctx.lineWidth = 2.5;
  ctx.stroke();

  const toeCurl = isGrabbing ? 2 : 7;
  const toeSpread = [
    { x: -17, y: toeCurl - 2, r: 7 },
    { x: -7, y: toeCurl + 3, r: 8 },
    { x: 7, y: toeCurl + 3, r: 8 },
    { x: 17, y: toeCurl - 2, r: 7 },
  ];

  for (const toe of toeSpread) {
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(toe.x, toe.y, toe.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#1e293b";
    ctx.lineWidth = 2.5;
    ctx.stroke();

    ctx.fillStyle = padColor;
    ctx.beginPath();
    ctx.arc(toe.x, toe.y, toe.r - 2.5, 0, Math.PI * 2);
    ctx.fill();

    if (isGrabbing) {
      ctx.fillStyle = "#f8fafc";
      ctx.beginPath();
      ctx.moveTo(toe.x - 2, toe.y + toe.r);
      ctx.lineTo(toe.x, toe.y + toe.r + 6);
      ctx.lineTo(toe.x + 2, toe.y + toe.r);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "#0f172a";
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
  }

  ctx.fillStyle = pawColor;
  ctx.beginPath();
  ctx.ellipse(0, -6, 13, 10, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#0f172a";
  ctx.lineWidth = 2;
  ctx.stroke();
}

function drawItems(
  ctx: CanvasRenderingContext2D,
  items: MoneyItem[],
  claws: TouchClaw[],
  reducedMotion: boolean
): void {
  for (const item of items) {
    const isGrabbed = item.grabbedBy.length > 0;
    const isContested = item.grabbedBy.length >= 2;
    const tension = item.tension ?? 0;

    // Subtle opposing tug-of-war tension tether between contested claws
    if (isContested) {
      const orangeGrab = item.grabbedBy.find((g) => g.playerId === "orange");
      const blueGrab = item.grabbedBy.find((g) => g.playerId === "blue");
      const oClaw = orangeGrab
        ? claws.find((c) => c.touchId === orangeGrab.touchId && c.playerId === "orange")
        : undefined;
      const bClaw = blueGrab
        ? claws.find((c) => c.touchId === blueGrab.touchId && c.playerId === "blue")
        : undefined;
      if (oClaw && bClaw) {
        ctx.save();
        ctx.strokeStyle = `rgba(254, 240, 138, ${0.3 + tension * 0.55})`;
        ctx.lineWidth = 2 + tension * 2;
        ctx.setLineDash([5, 5]);
        ctx.beginPath();
        ctx.moveTo(oClaw.x, oClaw.y);
        ctx.lineTo(bClaw.x, bClaw.y);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      }
    }

    ctx.save();
    const jitterX =
      isContested && tension > 0.3 && !reducedMotion ? (Math.random() - 0.5) * tension * 3 : 0;
    const jitterY =
      isContested && tension > 0.3 && !reducedMotion ? (Math.random() - 0.5) * tension * 3 : 0;

    ctx.translate(item.x + jitterX, item.y + (isGrabbed ? -4 : 0) + jitterY);
    ctx.rotate(item.rotation);

    if (isGrabbed) {
      const liftScaleX = isContested && item.kind === "banknote" ? 1.12 + tension * 0.14 : 1.12;
      const liftScaleY = isContested && item.kind === "banknote" ? 1.12 - tension * 0.08 : 1.12;

      ctx.fillStyle = "rgba(0, 0, 0, 0.24)";
      if (item.kind === "coin") {
        ctx.beginPath();
        ctx.arc(4, 10, item.radius * 1.12, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.roundRect(
          (-item.width * liftScaleX) / 2 + 4,
          (-item.height * liftScaleY) / 2 + 10,
          item.width * liftScaleX,
          item.height * liftScaleY,
          [6]
        );
        ctx.fill();
      }
      ctx.scale(liftScaleX, liftScaleY);
    }

    if (item.kind === "coin") {
      drawCoin(ctx, item);
    } else if (item.kind === "banknote") {
      drawBanknote(ctx, item, tension);
    } else if (item.kind === "torn_piece") {
      drawTornPiece(ctx, item);
    }

    ctx.restore();
  }
}

function drawCoin(ctx: CanvasRenderingContext2D, item: MoneyItem): void {
  const r = item.radius;

  ctx.fillStyle = "rgba(0, 0, 0, 0.3)";
  ctx.beginPath();
  ctx.arc(3, 5, r, 0, Math.PI * 2);
  ctx.fill();

  const rimGrad = ctx.createLinearGradient(-r, -r, r, r);
  rimGrad.addColorStop(0, "#fde047");
  rimGrad.addColorStop(0.5, "#d97706");
  rimGrad.addColorStop(1, "#92400e");

  ctx.fillStyle = rimGrad;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#78350f";
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = "#f59e0b";
  ctx.beginPath();
  ctx.arc(0, 0, r - 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#fef08a";
  ctx.lineWidth = 1.2;
  ctx.stroke();

  ctx.fillStyle = "#78350f";
  ctx.font = "bold 22px ui-sans-serif, system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("1", 0, 1);

  ctx.fillStyle = "rgba(255, 255, 255, 0.4)";
  ctx.beginPath();
  ctx.arc(-r * 0.35, -r * 0.35, r * 0.28, 0, Math.PI * 2);
  ctx.fill();
}

function drawBanknote(ctx: CanvasRenderingContext2D, item: MoneyItem, tension: number): void {
  const w = item.width;
  const h = item.height;

  ctx.fillStyle = "rgba(0, 0, 0, 0.28)";
  ctx.beginPath();
  ctx.roundRect(-w / 2 + 3, -h / 2 + 5, w, h, [6]);
  ctx.fill();

  ctx.fillStyle = "#15803d";
  ctx.strokeStyle = "#14532d";
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.roundRect(-w / 2, -h / 2, w, h, [6]);
  ctx.fill();
  ctx.stroke();

  ctx.strokeStyle = "#bbf7d0";
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.roundRect(-w / 2 + 4, -h / 2 + 4, w - 8, h - 8, [4]);
  ctx.stroke();

  ctx.fillStyle = "#166534";
  ctx.beginPath();
  ctx.ellipse(0, 0, 22, 16, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#86efac";
  ctx.lineWidth = 1.2;
  ctx.stroke();

  ctx.fillStyle = "#f0fdf4";
  ctx.font = "bold 16px ui-sans-serif, system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("$", 0, 1);

  ctx.fillStyle = "#bbf7d0";
  ctx.font = "bold 11px ui-sans-serif, system-ui, sans-serif";
  ctx.fillText("3", -w / 2 + 10, -h / 2 + 11);
  ctx.fillText("3", w / 2 - 10, -h / 2 + 11);
  ctx.fillText("3", -w / 2 + 10, h / 2 - 9);
  ctx.fillText("3", w / 2 - 10, h / 2 - 9);

  if (item.grabbedBy.length >= 2) {
    ctx.strokeStyle = `rgba(239, 68, 68, ${0.65 + tension * 0.35})`;
    ctx.lineWidth = 2 + tension * 2;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.moveTo(-w / 2 + 5, 0);
    ctx.lineTo(w / 2 - 5, 0);
    ctx.stroke();
    ctx.setLineDash([]);
  }
}

function drawTornPiece(ctx: CanvasRenderingContext2D, item: MoneyItem): void {
  const w = item.width;
  const h = item.height;

  ctx.fillStyle = "rgba(0, 0, 0, 0.25)";
  ctx.beginPath();
  ctx.roundRect(-w / 2 + 2, -h / 2 + 4, w, h, [4]);
  ctx.fill();

  ctx.fillStyle = "#16a34a";
  ctx.strokeStyle = "#14532d";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(-w / 2, -h / 2, w, h, [4]);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  const tearX = item.half === "top" ? -w / 2 : w / 2;
  const step = h / 6;
  ctx.moveTo(tearX, -h / 2);
  for (let i = 0; i <= 6; i++) {
    const offsetX = i % 2 === 0 ? 4 : -4;
    ctx.lineTo(tearX + offsetX, -h / 2 + i * step);
  }
  ctx.strokeStyle = "#dcfce7";
  ctx.lineWidth = 2.5;
  ctx.stroke();

  ctx.fillStyle = "#f0fdf4";
  ctx.font = "bold 15px ui-sans-serif, system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("+1", 0, 1);
}

function drawFloatingTexts(
  ctx: CanvasRenderingContext2D,
  texts: FloatingText[],
  dt: number
): void {
  for (let i = texts.length - 1; i >= 0; i--) {
    const ft = texts[i];
    ft.y -= 50 * dt;
    ft.alpha -= 1.5 * dt;

    if (ft.alpha <= 0) {
      texts.splice(i, 1);
      continue;
    }

    ctx.save();
    ctx.globalAlpha = Math.max(0, ft.alpha);
    ctx.fillStyle = ft.color;
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 3.5;
    ctx.font = `bold ${Math.round(26 * ft.scale)}px ui-sans-serif, system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.strokeText(ft.text, ft.x, ft.y);
    ctx.fillText(ft.text, ft.x, ft.y);
    ctx.restore();
  }
}

function drawParticles(
  ctx: CanvasRenderingContext2D,
  parts: Particle[],
  dt: number
): void {
  for (let i = parts.length - 1; i >= 0; i--) {
    const p = parts[i];
    p.life += dt;
    if (p.life >= p.maxLife) {
      parts.splice(i, 1);
      continue;
    }

    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vx *= 0.94;
    p.vy *= 0.94;
    p.rot += p.vRot * dt;
    p.alpha = 1 - p.life / p.maxLife;

    ctx.save();
    ctx.globalAlpha = Math.max(0, p.alpha);
    ctx.translate(p.x, p.y);
    ctx.rotate(p.rot);
    ctx.fillStyle = p.color;
    if (p.shape === "confetti") {
      const w = p.size * 1.5;
      const h = Math.max(2, p.size * 0.65);
      ctx.fillRect(-w / 2, -h / 2, w, h);
    } else {
      const r = p.size * (0.4 + p.alpha * 0.7);
      ctx.beginPath();
      ctx.moveTo(0, -r * 1.25);
      ctx.lineTo(r * 0.65, 0);
      ctx.lineTo(0, r * 1.25);
      ctx.lineTo(-r * 0.65, 0);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }
}
