import { useSyncExternalStore } from "react";
import { localStorageService } from "./localStorageService";
import type { IStorageService } from "./types";

export const GAME_STATS_STORAGE_KEY = "omniplay_game_stats_v1";

export type BotMatchOutcome = "win" | "loss" | "draw";

export interface GameStatEntry {
  gameId: string;
  lastPlayedAt: number;
  playsCount: number;
  botWins: number;
  botLosses: number;
  botDraws: number;
  bestWpm: number | null; // Typing Race
  bestAccuracy: number | null; // Typing Race
  bestMiniGolfNineStrokes: number | null;
  bestMiniGolfStrokes: number | null; // Mini Golf Duel (lower is better!)
}

export interface GameStatsSnapshot {
  readonly entries: Readonly<Record<string, GameStatEntry>>;
  readonly recentGames: readonly GameStatEntry[];
}

interface PersistedStatsPayloadV1 {
  version: 1;
  entries: Record<string, GameStatEntry>;
}

const EMPTY_ENTRIES: Readonly<Record<string, GameStatEntry>> = Object.freeze({});
const EMPTY_RECENT_GAMES: readonly GameStatEntry[] = Object.freeze([]);

/** Stable frozen snapshot returned by `getServerSnapshot` (SSR / initial render). */
export const SERVER_SNAPSHOT: GameStatsSnapshot = Object.freeze({
  entries: EMPTY_ENTRIES,
  recentGames: EMPTY_RECENT_GAMES,
});

/** Stable module-level getter — never allocates a new object. */
export function getServerSnapshot(): GameStatsSnapshot {
  return SERVER_SNAPSHOT;
}

// ─── Module-level external store state ───────────────────────────────────────

let activeStorage: IStorageService = localStorageService;
let hasHydrated = false;
let entriesById: Record<string, GameStatEntry> = {};
let currentSnapshot: GameStatsSnapshot | null = null;
const listeners = new Set<() => void>();
let isWindowStorageListenerAttached = false;

function createEmptyEntry(gameId: string): GameStatEntry {
  return {
    gameId,
    lastPlayedAt: 0,
    playsCount: 0,
    botWins: 0,
    botLosses: 0,
    botDraws: 0,
    bestWpm: null,
    bestAccuracy: null,
    bestMiniGolfNineStrokes: null,
    bestMiniGolfStrokes: null,
  };
}

function toNonNegativeInt(value: unknown, fallback = 0): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    return fallback;
  }
  return Math.floor(value);
}

function toNullablePositiveNumber(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    return null;
  }
  return value;
}

function toNullableAccuracy(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 100) {
    return null;
  }
  return value;
}

function sanitizeEntry(gameId: string, raw: unknown): GameStatEntry | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return null;
  }
  const obj = raw as Record<string, unknown>;
  const resolvedId =
    typeof obj.gameId === "string" && obj.gameId.trim().length > 0
      ? obj.gameId.trim()
      : gameId;
  if (!resolvedId) {
    return null;
  }

  return Object.freeze({
    gameId: resolvedId,
    lastPlayedAt: toNonNegativeInt(obj.lastPlayedAt, 0),
    playsCount: toNonNegativeInt(obj.playsCount, 0),
    botWins: toNonNegativeInt(obj.botWins, 0),
    botLosses: toNonNegativeInt(obj.botLosses, 0),
    botDraws: toNonNegativeInt(obj.botDraws, 0),
    bestWpm: toNullablePositiveNumber(obj.bestWpm),
    bestAccuracy: toNullableAccuracy(obj.bestAccuracy),
    bestMiniGolfNineStrokes: toNullablePositiveNumber(obj.bestMiniGolfNineStrokes),
    bestMiniGolfStrokes: toNullablePositiveNumber(obj.bestMiniGolfStrokes),
  });
}

function parseStoredPayload(raw: unknown): Record<string, GameStatEntry> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return {};
  }

  const obj = raw as Record<string, unknown>;
  const rawEntries =
    obj.version === 1 && obj.entries && typeof obj.entries === "object" && !Array.isArray(obj.entries)
      ? (obj.entries as Record<string, unknown>)
      : !("version" in obj)
      ? obj
      : null;

  if (!rawEntries) {
    return {};
  }

  const sanitized: Record<string, GameStatEntry> = {};
  for (const [key, value] of Object.entries(rawEntries)) {
    const clean = sanitizeEntry(key, value);
    if (clean) {
      sanitized[clean.gameId] = clean;
    }
  }
  return sanitized;
}

function readEntriesFromStorage(): Record<string, GameStatEntry> {
  try {
    const raw = activeStorage.getItem<unknown>(GAME_STATS_STORAGE_KEY, null);
    return parseStoredPayload(raw);
  } catch {
    return {};
  }
}

function writeEntriesToStorage(nextEntries: Record<string, GameStatEntry>): void {
  try {
    const payload: PersistedStatsPayloadV1 = {
      version: 1,
      entries: nextEntries,
    };
    activeStorage.setItem(GAME_STATS_STORAGE_KEY, payload);
  } catch {
    // Ignore storage write failures cleanly.
  }
}

function buildFrozenSnapshot(entries: Record<string, GameStatEntry>): GameStatsSnapshot {
  const frozenEntries: Record<string, GameStatEntry> = {};
  const sortedList: GameStatEntry[] = [];

  for (const [id, entry] of Object.entries(entries)) {
    const frozenEntry = Object.isFrozen(entry) ? entry : Object.freeze({ ...entry });
    frozenEntries[id] = frozenEntry;
    sortedList.push(frozenEntry);
  }

  sortedList.sort((a, b) => b.lastPlayedAt - a.lastPlayedAt);

  return Object.freeze({
    entries: Object.freeze(frozenEntries),
    recentGames: Object.freeze(sortedList),
  });
}

function ensureHydrated(): void {
  if (!hasHydrated) {
    entriesById = readEntriesFromStorage();
    currentSnapshot = buildFrozenSnapshot(entriesById);
    hasHydrated = true;
  } else if (currentSnapshot === null) {
    currentSnapshot = buildFrozenSnapshot(entriesById);
  }
}

function notifyListeners(): void {
  listeners.forEach((listener) => listener());
}

function commitMutation(nextEntries: Record<string, GameStatEntry>): void {
  entriesById = nextEntries;
  hasHydrated = true;
  writeEntriesToStorage(nextEntries);
  currentSnapshot = buildFrozenSnapshot(nextEntries);
  notifyListeners();
}

function handleWindowStorageEvent(event: StorageEvent): void {
  if (event.key !== null && event.key !== GAME_STATS_STORAGE_KEY) {
    return;
  }
  entriesById = readEntriesFromStorage();
  hasHydrated = true;
  currentSnapshot = buildFrozenSnapshot(entriesById);
  notifyListeners();
}

function attachWindowStorageListener(): void {
  if (
    isWindowStorageListenerAttached ||
    typeof window === "undefined" ||
    typeof window.addEventListener !== "function"
  ) {
    return;
  }
  window.addEventListener("storage", handleWindowStorageEvent);
  isWindowStorageListenerAttached = true;
}

function detachWindowStorageListener(): void {
  if (
    !isWindowStorageListenerAttached ||
    typeof window === "undefined" ||
    typeof window.removeEventListener !== "function"
  ) {
    return;
  }
  window.removeEventListener("storage", handleWindowStorageEvent);
  isWindowStorageListenerAttached = false;
}

// ─── External Store Snapshot & Subscription ──────────────────────────────────

export function getGameStatsSnapshot(): GameStatsSnapshot {
  ensureHydrated();
  return currentSnapshot ?? SERVER_SNAPSHOT;
}

export function subscribeGameStats(listener: () => void): () => void {
  listeners.add(listener);
  attachWindowStorageListener();

  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      detachWindowStorageListener();
    }
  };
}

export function resetGameStatsStoreForTests(storage?: IStorageService): void {
  detachWindowStorageListener();
  listeners.clear();
  activeStorage = storage ?? localStorageService;
  hasHydrated = false;
  entriesById = {};
  currentSnapshot = null;
  monotonicTimestamp = 0;
}

// ─── Store Mutations & Selectors ─────────────────────────────────────────────

let monotonicTimestamp = 0;
function getNowTimestamp(): number {
  const now = Date.now();
  if (now <= monotonicTimestamp) {
    monotonicTimestamp += 1;
    return monotonicTimestamp;
  }
  monotonicTimestamp = now;
  return now;
}

/**
 * Records that a user opened a game, updating `lastPlayedAt` and `playsCount`.
 */
export function recordGameOpened(gameId: string): void {
  if (typeof gameId !== "string" || gameId.trim().length === 0) {
    return;
  }
  const id = gameId.trim();
  ensureHydrated();

  const existing = entriesById[id] ?? createEmptyEntry(id);
  const updated: GameStatEntry = Object.freeze({
    ...existing,
    gameId: id,
    lastPlayedAt: getNowTimestamp(),
    playsCount: existing.playsCount + 1,
  });

  commitMutation({
    ...entriesById,
    [id]: updated,
  });
}

/**
 * Records the outcome of a completed `vs Bot` match.
 */
export function recordBotMatchResult(gameId: string, outcome: BotMatchOutcome): void {
  if (typeof gameId !== "string" || gameId.trim().length === 0) {
    return;
  }
  const id = gameId.trim();
  ensureHydrated();

  const existing = entriesById[id] ?? createEmptyEntry(id);
  const updated: GameStatEntry = Object.freeze({
    ...existing,
    gameId: id,
    lastPlayedAt: getNowTimestamp(),
    botWins: existing.botWins + (outcome === "win" ? 1 : 0),
    botLosses: existing.botLosses + (outcome === "loss" ? 1 : 0),
    botDraws: existing.botDraws + (outcome === "draw" ? 1 : 0),
  });

  commitMutation({
    ...entriesById,
    [id]: updated,
  });
}

/**
 * Updates personal-best WPM (and the accuracy from that best run) for Typing Race.
 */
export function recordTypingRaceScore(wpm: number, accuracy: number): void {
  if (
    typeof wpm !== "number" ||
    !Number.isFinite(wpm) ||
    wpm <= 0 ||
    typeof accuracy !== "number" ||
    !Number.isFinite(accuracy) ||
    accuracy <= 0 ||
    accuracy > 100
  ) {
    return;
  }

  ensureHydrated();
  const id = "typing-race";
  const existing = entriesById[id] ?? createEmptyEntry(id);

  const prevWpm = existing.bestWpm;
  let nextBestWpm = prevWpm ?? wpm;
  let nextBestAccuracy = existing.bestAccuracy;

  if (prevWpm === null || wpm > prevWpm) {
    nextBestWpm = wpm;
    nextBestAccuracy = accuracy;
  } else if (wpm === prevWpm) {
    nextBestAccuracy = Math.max(existing.bestAccuracy ?? 0, accuracy);
  }

  const updated: GameStatEntry = Object.freeze({
    ...existing,
    gameId: id,
    lastPlayedAt: getNowTimestamp(),
    bestWpm: nextBestWpm,
    bestAccuracy: nextBestAccuracy,
  });

  commitMutation({
    ...entriesById,
    [id]: updated,
  });
}

/**
 * Keep the original three-hole best independent of the new nine-hole score.
 */
export function recordMiniGolfScore(totalStrokes: number, holes: 3 | 9 = 3): void {
  if (typeof totalStrokes !== "number" || !Number.isFinite(totalStrokes) || totalStrokes <= 0) {
    return;
  }

  ensureHydrated();
  const id = "mini-golf-duel";
  const existing = entriesById[id] ?? createEmptyEntry(id);
  const key = holes === 9 ? "bestMiniGolfNineStrokes" : "bestMiniGolfStrokes";
  const nextBest = Math.min(existing[key] ?? Infinity, totalStrokes);

  const updated: GameStatEntry = Object.freeze({
    ...existing,
    gameId: id,
    lastPlayedAt: getNowTimestamp(),
    [key]: nextBest,
  });

  commitMutation({
    ...entriesById,
    [id]: updated,
  });
}

/**
 * Returns a concise, scannable stat badge string for a game entry, or null when
 * no meaningful personal best or bot record exists yet.
 */
export function formatGameStatBadge(entry: GameStatEntry | null | undefined): string | null {
  if (!entry) {
    return null;
  }

  if (entry.gameId === "typing-race" && entry.bestWpm !== null && entry.bestWpm > 0) {
    return `Best: ${Math.round(entry.bestWpm)} WPM`;
  }

  if (entry.gameId === "mini-golf-duel" && entry.bestMiniGolfNineStrokes) {
    return `9-hole best · ${entry.bestMiniGolfNineStrokes} strokes`;
  }

  if (
    entry.gameId === "mini-golf-duel" &&
    entry.bestMiniGolfStrokes !== null &&
    entry.bestMiniGolfStrokes > 0
  ) {
    const strokes = Math.round(entry.bestMiniGolfStrokes);
    return `Best: ${strokes} ${strokes === 1 ? "stroke" : "strokes"}`;
  }

  const totalBotMatches = entry.botWins + entry.botLosses + entry.botDraws;
  if (totalBotMatches > 0) {
    if (entry.botDraws > 0) {
      return `${entry.botWins}W · ${entry.botLosses}L · ${entry.botDraws}D vs Bot`;
    }
    return `${entry.botWins}W · ${entry.botLosses}L vs Bot`;
  }

  return null;
}

/**
 * Returns up to `limit` games sorted descending by `lastPlayedAt`.
 */
export function getRecentlyPlayedGames(limit = 4): GameStatEntry[] {
  if (limit <= 0) {
    return [];
  }
  const snapshot = getGameStatsSnapshot();
  return snapshot.recentGames.slice(0, limit);
}

// ─── React Hook ──────────────────────────────────────────────────────────────

/**
 * Subscribes to persisted OmniPlay game statistics via React 19 `useSyncExternalStore`.
 */
export function useGameStats(): GameStatsSnapshot {
  return useSyncExternalStore(
    subscribeGameStats,
    getGameStatsSnapshot,
    getServerSnapshot
  );
}
