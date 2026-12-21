import test from "node:test";
import assert from "node:assert/strict";
import {
  GAME_STATS_STORAGE_KEY,
  SERVER_SNAPSHOT,
  formatGameStatBadge,
  getGameStatsSnapshot,
  getRecentlyPlayedGames,
  getServerSnapshot,
  recordBotMatchResult,
  recordGameOpened,
  recordMiniGolfScore,
  recordTypingRaceScore,
  resetGameStatsStoreForTests,
  subscribeGameStats,
} from "../src/platform/storage/gameStatsStore.ts";
import { LocalStorageService } from "../src/platform/storage/localStorageService.ts";

function createMemoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem(key, defaultValue) {
      if (!map.has(key)) return defaultValue;
      return map.get(key);
    },
    setItem(key, value) {
      map.set(key, value);
    },
    removeItem(key) {
      map.delete(key);
    },
    dump() {
      return map;
    },
  };
}

test("gameStatsStore: getServerSnapshot and getGameStatsSnapshot preserve strict referential equality", () => {
  const storage = createMemoryStorage();
  resetGameStatsStoreForTests(storage);

  const s1 = getServerSnapshot();
  const s2 = getServerSnapshot();
  assert.strictEqual(s1, s2);
  assert.strictEqual(s1, SERVER_SNAPSHOT);
  assert.equal(Object.isFrozen(s1), true);
  assert.deepEqual(s1.recentGames, []);
  assert.deepEqual(s1.entries, {});

  const c1 = getGameStatsSnapshot();
  const c2 = getGameStatsSnapshot();
  assert.strictEqual(c1, c2);
  assert.equal(Object.isFrozen(c1), true);

  recordGameOpened("tic-tac-toe");
  const c3 = getGameStatsSnapshot();
  const c4 = getGameStatsSnapshot();
  assert.notStrictEqual(c1, c3);
  assert.strictEqual(c3, c4);

  resetGameStatsStoreForTests();
});

test("gameStatsStore: recordGameOpened tracks playsCount and orders getRecentlyPlayedGames(limit = 4)", () => {
  const storage = createMemoryStorage();
  resetGameStatsStoreForTests(storage);

  recordGameOpened("tic-tac-toe");
  recordGameOpened("connect-four");
  recordGameOpened("wall-maze");
  recordGameOpened("uno-no-mercy");
  recordGameOpened("spin-wheel");
  recordGameOpened("tic-tac-toe"); // re-opened -> moves to front with playsCount = 2

  const recent4 = getRecentlyPlayedGames(4);
  assert.deepEqual(
    recent4.map((e) => e.gameId),
    ["tic-tac-toe", "spin-wheel", "uno-no-mercy", "wall-maze"]
  );
  assert.equal(recent4[0].playsCount, 2);
  assert.equal(recent4[1].playsCount, 1);

  const recentDefault = getRecentlyPlayedGames();
  assert.equal(recentDefault.length, 4);
  assert.equal(getRecentlyPlayedGames(0).length, 0);

  resetGameStatsStoreForTests();
});

test("gameStatsStore: recordBotMatchResult increments win, loss, draw accurately", () => {
  const storage = createMemoryStorage();
  resetGameStatsStoreForTests(storage);

  recordBotMatchResult("checkers", "win");
  recordBotMatchResult("checkers", "win");
  recordBotMatchResult("checkers", "loss");
  recordBotMatchResult("checkers", "draw");

  const entry = getGameStatsSnapshot().entries["checkers"];
  assert.ok(entry);
  assert.equal(entry.botWins, 2);
  assert.equal(entry.botLosses, 1);
  assert.equal(entry.botDraws, 1);
  assert.ok(entry.lastPlayedAt > 0);

  resetGameStatsStoreForTests();
});

test("gameStatsStore: recordTypingRaceScore keeps highest WPM and ignores invalid values", () => {
  const storage = createMemoryStorage();
  resetGameStatsStoreForTests(storage);

  recordTypingRaceScore(0, 95);
  recordTypingRaceScore(-12, 95);
  recordTypingRaceScore(Number.NaN, 95);
  recordTypingRaceScore(70, 0);
  recordTypingRaceScore(70, 120);
  assert.equal(getGameStatsSnapshot().entries["typing-race"], undefined);

  recordTypingRaceScore(64, 94);
  assert.equal(getGameStatsSnapshot().entries["typing-race"].bestWpm, 64);
  assert.equal(getGameStatsSnapshot().entries["typing-race"].bestAccuracy, 94);

  recordTypingRaceScore(74, 98);
  assert.equal(getGameStatsSnapshot().entries["typing-race"].bestWpm, 74);
  assert.equal(getGameStatsSnapshot().entries["typing-race"].bestAccuracy, 98);

  // Slower run should NOT overwrite bestWpm or bestAccuracy
  recordTypingRaceScore(58, 100);
  assert.equal(getGameStatsSnapshot().entries["typing-race"].bestWpm, 74);
  assert.equal(getGameStatsSnapshot().entries["typing-race"].bestAccuracy, 98);

  resetGameStatsStoreForTests();
});

test("gameStatsStore: recordMiniGolfScore keeps lowest stroke count and ignores invalid values", () => {
  const storage = createMemoryStorage();
  resetGameStatsStoreForTests(storage);

  recordMiniGolfScore(0);
  recordMiniGolfScore(-4);
  recordMiniGolfScore(Number.POSITIVE_INFINITY);
  assert.equal(getGameStatsSnapshot().entries["mini-golf-duel"], undefined);

  recordMiniGolfScore(11);
  assert.equal(getGameStatsSnapshot().entries["mini-golf-duel"].bestMiniGolfStrokes, 11);

  recordMiniGolfScore(7);
  assert.equal(getGameStatsSnapshot().entries["mini-golf-duel"].bestMiniGolfStrokes, 7);

  // Higher stroke count should NOT overwrite lower personal best
  recordMiniGolfScore(9);
  recordMiniGolfScore(32, 9);
  recordMiniGolfScore(35, 9);
  const entry = getGameStatsSnapshot().entries["mini-golf-duel"];
  assert.equal(entry.bestMiniGolfStrokes, 7);
  assert.equal(entry.bestMiniGolfNineStrokes, 32);
  assert.equal(formatGameStatBadge(entry), "9-hole best · 32 strokes");

  resetGameStatsStoreForTests();
});

test("gameStatsStore: formatGameStatBadge formats Typing Race, Mini Golf, Bot games, and newly opened games", () => {
  const storage = createMemoryStorage();
  resetGameStatsStoreForTests(storage);

  // Newly opened game without personal best or bot matches -> null (no noisy badge)
  recordGameOpened("spin-wheel");
  assert.equal(
    formatGameStatBadge(getGameStatsSnapshot().entries["spin-wheel"]),
    null
  );

  // Typing Race
  recordTypingRaceScore(74, 97);
  assert.equal(
    formatGameStatBadge(getGameStatsSnapshot().entries["typing-race"]),
    "Best: 74 WPM"
  );

  // Mini Golf Duel
  recordMiniGolfScore(7);
  assert.equal(
    formatGameStatBadge(getGameStatsSnapshot().entries["mini-golf-duel"]),
    "Best: 7 strokes"
  );

  // Bot game (without draws)
  recordBotMatchResult("wall-maze", "win");
  recordBotMatchResult("wall-maze", "win");
  recordBotMatchResult("wall-maze", "win");
  recordBotMatchResult("wall-maze", "win");
  recordBotMatchResult("wall-maze", "loss");
  recordBotMatchResult("wall-maze", "loss");
  assert.equal(
    formatGameStatBadge(getGameStatsSnapshot().entries["wall-maze"]),
    "4W · 2L vs Bot"
  );

  // Bot game (with draws)
  recordBotMatchResult("wall-maze", "draw");
  assert.equal(
    formatGameStatBadge(getGameStatsSnapshot().entries["wall-maze"]),
    "4W · 2L · 1D vs Bot"
  );

  resetGameStatsStoreForTests();
});

test("gameStatsStore: degrades gracefully on corrupted JSON and throwing storage", () => {
  const corruptStorage = {
    getItem() {
      return "{not-valid-payload";
    },
    setItem() {
      throw new Error("QuotaExceededError");
    },
    removeItem() {
      throw new Error("SecurityError");
    },
  };
  resetGameStatsStoreForTests(corruptStorage);

  const snap = getGameStatsSnapshot();
  assert.deepEqual(snap.recentGames, []);
  assert.deepEqual(snap.entries, {});

  // Mutations with throwing setItem still update in-memory snapshot without throwing
  recordGameOpened("brick-blast");
  assert.equal(getRecentlyPlayedGames(4).length, 1);
  assert.equal(getRecentlyPlayedGames(4)[0].gameId, "brick-blast");

  // LocalStorageService with malformed raw JSON in window.localStorage
  const prevWindow = globalThis.window;
  globalThis.window = {
    localStorage: {
      getItem: (key) => (key === GAME_STATS_STORAGE_KEY ? "{broken-json" : null),
      setItem: () => {},
      removeItem: () => {},
    },
  };
  try {
    const svc = new LocalStorageService();
    const fallback = { ok: true };
    assert.strictEqual(svc.getItem(GAME_STATS_STORAGE_KEY, fallback), fallback);
    resetGameStatsStoreForTests(svc);
    assert.deepEqual(getGameStatsSnapshot().recentGames, []);
  } finally {
    globalThis.window = prevWindow;
    resetGameStatsStoreForTests();
  }
});

test("gameStatsStore: notifies subscribers on mutations", () => {
  const storage = createMemoryStorage();
  resetGameStatsStoreForTests(storage);

  let notifications = 0;
  const unsub = subscribeGameStats(() => {
    notifications += 1;
  });

  recordGameOpened("ping-pong");
  recordBotMatchResult("ping-pong", "win");
  assert.equal(notifications, 2);

  unsub();
  recordBotMatchResult("ping-pong", "loss");
  assert.equal(notifications, 2);

  resetGameStatsStoreForTests();
});
