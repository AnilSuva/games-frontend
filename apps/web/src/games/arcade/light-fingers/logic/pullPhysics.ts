import {
  BANKNOTE_HIT_RADIUS,
  COIN_HIT_RADIUS,
  PLAYFIELD_MAX_X,
  PLAYFIELD_MIN_X,
  VAULT_BOTTOM_Y,
  VAULT_MOUTH_MAX_X,
  VAULT_MOUTH_MIN_X,
  VAULT_TOP_Y,
  VIRTUAL_HEIGHT,
  VIRTUAL_WIDTH,
} from "../config/constants";
import type { MoneyItem, PlayerId, TouchClaw } from "./types";

export interface RectLike {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface WorldPoint {
  x: number;
  y: number;
}

export interface HitTestResult {
  hit: boolean;
  score: number;
}

export const COIN_BREAKAWAY_THRESHOLD = 135;
export const VAULT_INTAKE_PADDING_X = 24;
export const VAULT_ENTRY_DEPTH_Y = 20;

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/**
 * Maps DOM client pointer coordinates into clamped logical arena coordinates.
 * Uses identical scaling math across all DPRs and fullscreen/window resizes.
 */
export function screenToWorld(
  clientX: number,
  clientY: number,
  rect: RectLike | null | undefined,
  virtualWidth = VIRTUAL_WIDTH,
  virtualHeight = VIRTUAL_HEIGHT
): WorldPoint | null {
  if (
    !rect ||
    !Number.isFinite(clientX) ||
    !Number.isFinite(clientY) ||
    rect.width <= 0 ||
    rect.height <= 0
  ) {
    return null;
  }

  return {
    x: clamp(((clientX - rect.left) / rect.width) * virtualWidth, 0, virtualWidth),
    y: clamp(((clientY - rect.top) / rect.height) * virtualHeight, 0, virtualHeight),
  };
}

/**
 * Computes generous mobile-friendly rotated hit detection for coins, banknotes, and torn pieces.
 * Allows effortless grabbing at the center OR at either end of a banknote regardless of rotation.
 */
export function hitTestItem(item: MoneyItem, x: number, y: number): HitTestResult {
  const dx = x - item.x;
  const dy = y - item.y;

  if (item.kind === "coin") {
    const dist = Math.hypot(dx, dy);
    const hitRadius = Math.max(COIN_HIT_RADIUS, item.radius * 1.4);
    return {
      hit: dist <= hitRadius,
      score: dist,
    };
  }

  // Banknote or torn piece: oriented bounding box + rounded corner touch padding
  const cos = Math.cos(-item.rotation);
  const sin = Math.sin(-item.rotation);
  const localX = dx * cos - dy * sin;
  const localY = dx * sin + dy * cos;

  const halfW = item.width / 2;
  const halfH = item.height / 2;
  const edgeDx = Math.max(0, Math.abs(localX) - halfW);
  const edgeDy = Math.max(0, Math.abs(localY) - halfH);
  const edgeDist = Math.hypot(edgeDx, edgeDy);

  const hitPadding =
    item.kind === "banknote"
      ? Math.max(22, BANKNOTE_HIT_RADIUS - halfW + 4)
      : 20;

  return {
    hit: edgeDist <= hitPadding,
    score: edgeDist * 10 + Math.hypot(dx, dy) * 0.25,
  };
}

/**
 * Determines which player's vault an item has entered (either directly or via holding claw crossing).
 */
export function checkVaultDeposit(
  item: Pick<MoneyItem, "x" | "y" | "radius" | "grabbedBy">,
  claws: readonly TouchClaw[]
): PlayerId | null {
  const inVaultMouth =
    item.x >= VAULT_MOUTH_MIN_X - VAULT_INTAKE_PADDING_X &&
    item.x <= VAULT_MOUTH_MAX_X + VAULT_INTAKE_PADDING_X;

  if (!inVaultMouth) {
    return null;
  }

  const isContested = item.grabbedBy.length >= 2;
  let orangeHoldingInVault = false;
  let blueHoldingInVault = false;

  if (!isContested && item.grabbedBy.length === 1) {
    const grab = item.grabbedBy[0];
    const claw = claws.find(
      (c) => c.touchId === grab.touchId && c.playerId === grab.playerId
    );
    if (claw) {
      if (grab.playerId === "blue" && claw.y <= VAULT_TOP_Y + 6) {
        blueHoldingInVault = true;
      } else if (grab.playerId === "orange" && claw.y >= VAULT_BOTTOM_Y - 6) {
        orangeHoldingInVault = true;
      }
    }
  }

  if (item.y <= VAULT_TOP_Y + VAULT_ENTRY_DEPTH_Y || blueHoldingInVault) {
    return "blue";
  }

  if (item.y >= VAULT_BOTTOM_Y - VAULT_ENTRY_DEPTH_Y || orangeHoldingInVault) {
    return "orange";
  }

  return null;
}

/**
 * Clamps dragged item coordinates safely inside the horizontal playfield rails and vertical viewport.
 */
export function clampDraggedPosition(
  item: Pick<MoneyItem, "radius">,
  x: number,
  y: number
): WorldPoint {
  const halfMargin = Math.min(item.radius * 0.55, 22);
  return {
    x: clamp(x, PLAYFIELD_MIN_X + halfMargin, PLAYFIELD_MAX_X - halfMargin),
    y: clamp(y, 16, VIRTUAL_HEIGHT - 16),
  };
}
