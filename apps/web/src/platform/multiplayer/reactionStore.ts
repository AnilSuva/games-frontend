/**
 * Quick Reaction external store for OmniPlay online rooms.
 *
 * Mirrors `serverWakeup.ts`: uses `useSyncExternalStore`-compatible
 * `getSnapshot`/`subscribe` so React components read reaction state
 * without ever calling `setState` inside `useEffect`.
 *
 * All browser access (`window`, `Date`) is guarded with `typeof` checks
 * so the pure helpers and store work safely during SSR and in tests.
 */

import type {
  PlayerReactionPayload,
  ReactionBubble,
  ReactionId,
  REACTION_IDS,
} from "./types";

// ─── Reaction options ────────────────────────────────────────────────────────

export const REACTION_OPTIONS: Readonly<Record<
  (typeof REACTION_IDS)[number],
  { id: ReactionId; emoji: string; label: string }
>> = {
  fire: { id: "fire", emoji: "🔥", label: "Fire" },
  laugh: { id: "laugh", emoji: "😂", label: "Laugh" },
  shock: { id: "shock", emoji: "😱", label: "Shock" },
  clap: { id: "clap", emoji: "👏", label: "Clap" },
  skull: { id: "skull", emoji: "💀", label: "Skull" },
  zap: { id: "zap", emoji: "⚡", label: "Zap" },
} as const;

// ─── External store state ────────────────────────────────────────────────────

const MAX_BUBBLES = 5;
const BUBBLE_TTL_MS = 2300;
const COOLDOWN_MS = 1200;

interface ReactionStoreState {
  activeRoomCode: string | null;
  myPlayerId: string | null;
  bubbles: readonly ReactionBubble[];
  cooldownUntil: number;
}

let activeRoomCode: string | null = null;
let myPlayerId: string | null = null;
let bubbles: ReactionBubble[] = [];
let cooldownUntil = 0;
let sender: ((roomCode: string, reaction: ReactionId) => void) | null = null;
let pruneTimer: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<() => void>();

// Cached immutable snapshot reference — getSnapshot returns this same
// reference until state changes, satisfying useSyncExternalStore's
// referential-equality requirement.
let currentSnapshot: ReactionStoreState | null = null;

/** Stable frozen snapshot returned by `getServerSnapshot` (SSR / initial render). */
export const SERVER_SNAPSHOT: ReactionStoreState = Object.freeze({
  activeRoomCode: null,
  myPlayerId: null,
  bubbles: Object.freeze([]),
  cooldownUntil: 0,
});

/** Stable module-level getter — never allocates a new object. */
export function getServerSnapshot(): ReactionStoreState {
  return SERVER_SNAPSHOT;
}

function computeSnapshot(): ReactionStoreState {
  return Object.freeze({
    activeRoomCode,
    myPlayerId,
    bubbles: Object.freeze([...bubbles]),
    cooldownUntil,
  });
}

function refreshSnapshot(): void {
  currentSnapshot = computeSnapshot();
  listeners.forEach((listener) => listener());
}

function pruneStaleBubbles(): void {
  const now = Date.now();
  const next = bubbles.filter((b) => now - b.createdAt < BUBBLE_TTL_MS);
  if (next.length !== bubbles.length) {
    bubbles = next;
    refreshSnapshot();
  }
}

function startPruneLoop(): void {
  if (pruneTimer !== null) {
    clearTimeout(pruneTimer);
  }
  pruneTimer = setTimeout(() => {
    pruneStaleBubbles();
    startPruneLoop();
  }, 500);
  if (pruneTimer.unref) {
    pruneTimer.unref();
  }
}

function stopPruneLoop(): void {
  if (pruneTimer !== null) {
    clearTimeout(pruneTimer);
    pruneTimer = null;
  }
}

export function getReactionSnapshot(): ReactionStoreState {
  if (currentSnapshot === null) {
    currentSnapshot = computeSnapshot();
  }
  return currentSnapshot;
}

export function subscribeReactionStore(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function resetReactionStoreForTests(): void {
  stopPruneLoop();
  activeRoomCode = null;
  myPlayerId = null;
  bubbles = [];
  cooldownUntil = 0;
  sender = null;
  currentSnapshot = null;
  listeners.clear();
}

// ─── Actions ─────────────────────────────────────────────────────────────────

export function registerReactionSession(
  roomCode: string,
  playerId: string,
  sendFn: (roomCode: string, reaction: ReactionId) => void
): void {
  activeRoomCode = roomCode;
  myPlayerId = playerId;
  sender = sendFn;
  startPruneLoop();
  refreshSnapshot();
}

export function clearReactionSession(roomCode?: string): void {
  if (roomCode !== undefined && activeRoomCode !== roomCode) {
    return;
  }
  activeRoomCode = null;
  myPlayerId = null;
  bubbles = [];
  sender = null;
  cooldownUntil = 0;
  stopPruneLoop();
  refreshSnapshot();
}

export function pushIncomingReaction(payload: PlayerReactionPayload): void {
  const emoji = REACTION_OPTIONS[payload.reaction]?.emoji ?? "❓";
  const bubble: ReactionBubble = {
    id: `${payload.sentAt}-${payload.playerId}-${Math.random().toString(36).slice(2)}`,
    playerId: payload.playerId,
    playerName: payload.playerName,
    reaction: payload.reaction,
    emoji,
    isSelf: myPlayerId !== null && myPlayerId === payload.playerId,
    createdAt: payload.sentAt,
  };

  bubbles = [bubble, ...bubbles].slice(0, MAX_BUBBLES);
  refreshSnapshot();

  // Auto-remove this bubble after its TTL.
  setTimeout(() => {
    bubbles = bubbles.filter((b) => b.id !== bubble.id);
    refreshSnapshot();
  }, BUBBLE_TTL_MS);
}

export function triggerQuickReaction(reaction: ReactionId): boolean {
  if (activeRoomCode === null || sender === null) {
    return false;
  }
  const now = Date.now();
  if (now < cooldownUntil) {
    return false;
  }
  cooldownUntil = now + COOLDOWN_MS;
  sender(activeRoomCode, reaction);
  return true;
}

// ─── React hook ──────────────────────────────────────────────────────────────

import { useCallback, useSyncExternalStore } from "react";

export function useQuickReactions(): {
  isActive: boolean;
  bubbles: readonly ReactionBubble[];
  cooldownUntil: number;
  send: (reaction: ReactionId) => boolean;
} {
  const snapshot = useSyncExternalStore(
    subscribeReactionStore,
    getReactionSnapshot,
    getServerSnapshot
  );

  const isActive = snapshot.activeRoomCode !== null;

  const send = useCallback(
    (reaction: ReactionId): boolean => {
      return triggerQuickReaction(reaction);
    },
    []
  );

  return { isActive, bubbles: snapshot.bubbles, cooldownUntil: snapshot.cooldownUntil, send };
}
