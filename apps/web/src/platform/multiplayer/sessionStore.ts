/**
 * Session score & rematch external store for OmniPlay online rooms.
 *
 * Mirrors `reactionStore.ts`: uses `useSyncExternalStore`-compatible
 * `getSnapshot`/`subscribe` so React components read session state
 * without ever calling `setState` inside `useEffect`.
 *
 * All browser access (`window`, `Date`) is guarded with `typeof` checks
 * so the pure helpers and store work safely during SSR and in tests.
 */

import type { SessionScore } from "./types";

// ─── External store state ────────────────────────────────────────────────────

interface SessionStoreState {
  activeRoomCode: string | null;
  myPlayerId: string | null;
  sessionScore: SessionScore;
  rematchReadyPlayerIds: string[];
}

let activeRoomCode: string | null = null;
let myPlayerId: string | null = null;
let sessionScore: SessionScore = { wins: {}, draws: 0, matchesPlayed: 0 };
let rematchReadyPlayerIds: string[] = [];
const listeners = new Set<() => void>();

let currentSnapshot: SessionStoreState | null = null;

/** Stable frozen snapshot returned by `getServerSnapshot` (SSR / initial render). */
export const SERVER_SNAPSHOT: SessionStoreState = Object.freeze({
  activeRoomCode: null,
  myPlayerId: null,
  sessionScore: { wins: {}, draws: 0, matchesPlayed: 0 },
  rematchReadyPlayerIds: [],
});

/** Stable module-level getter — never allocates a new object. */
export function getServerSnapshot(): SessionStoreState {
  return SERVER_SNAPSHOT;
}

function computeSnapshot(): SessionStoreState {
  return Object.freeze({
    activeRoomCode,
    myPlayerId,
    sessionScore,
    rematchReadyPlayerIds,
  });
}

function refreshSnapshot(): void {
  currentSnapshot = computeSnapshot();
  listeners.forEach((listener) => listener());
}

export function getSessionSnapshot(): SessionStoreState {
  if (currentSnapshot === null) {
    currentSnapshot = computeSnapshot();
  }
  return currentSnapshot;
}

export function subscribeSessionStore(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function resetSessionStoreForTests(): void {
  activeRoomCode = null;
  myPlayerId = null;
  sessionScore = { wins: {}, draws: 0, matchesPlayed: 0 };
  rematchReadyPlayerIds = [];
  currentSnapshot = null;
  listeners.clear();
}

// ─── Actions ─────────────────────────────────────────────────────────────────

export function registerSessionSession(
  roomCode: string,
  playerId: string,
  score: SessionScore
): void {
  activeRoomCode = roomCode;
  myPlayerId = playerId;
  sessionScore = score;
  refreshSnapshot();
}

export function clearSessionSession(roomCode?: string): void {
  if (roomCode !== undefined && activeRoomCode !== roomCode) {
    return;
  }
  activeRoomCode = null;
  myPlayerId = null;
  sessionScore = { wins: {}, draws: 0, matchesPlayed: 0 };
  rematchReadyPlayerIds = [];
  refreshSnapshot();
}

export function pushSessionScore(score: SessionScore): void {
  sessionScore = score;
  refreshSnapshot();
}

export function setRematchReady(playerIds: string[]): void {
  rematchReadyPlayerIds = playerIds;
  refreshSnapshot();
}

// ─── React hook ──────────────────────────────────────────────────────────────

import { useSyncExternalStore } from "react";

export function useSessionScore(): {
  isActive: boolean;
  activeRoomCode: string | null;
  myPlayerId: string | null;
  sessionScore: SessionScore;
  rematchReadyPlayerIds: string[];
} {
  const snapshot = useSyncExternalStore(
    subscribeSessionStore,
    getSessionSnapshot,
    getServerSnapshot
  );

  return {
    isActive: snapshot.activeRoomCode !== null,
    activeRoomCode: snapshot.activeRoomCode,
    myPlayerId: snapshot.myPlayerId,
    sessionScore: snapshot.sessionScore,
    rematchReadyPlayerIds: snapshot.rematchReadyPlayerIds,
  };
}
