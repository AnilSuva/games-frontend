import test from "node:test";
import assert from "node:assert/strict";
import {
  registerSessionSession,
  clearSessionSession,
  pushSessionScore,
  setRematchReady,
  getSessionSnapshot,
  getServerSnapshot,
  resetSessionStoreForTests,
} from "../src/platform/multiplayer/sessionStore.ts";

test.beforeEach(() => {
  resetSessionStoreForTests();
});

test.afterEach(() => {
  resetSessionStoreForTests();
});

function sessionViews(snap) {
  const { sessionScore, rematchReadyPlayerIds, myPlayerId } = snap;
  const myWins = myPlayerId ? sessionScore.wins[myPlayerId] ?? 0 : 0;
  return {
    myWins,
    opponentWins:
      sessionScore.matchesPlayed > 0
        ? Object.values(sessionScore.wins).reduce(
            (sum, w) => sum + w,
            0
          ) - myWins
        : 0,
    draws: sessionScore.draws,
    matchesPlayed: sessionScore.matchesPlayed,
    iRequestedRematch: rematchReadyPlayerIds.includes(myPlayerId ?? ""),
    opponentRequestedRematch: rematchReadyPlayerIds.some(
      (id) => id !== myPlayerId
    ),
  };
}

test("sessionStore is inactive when no room registered", () => {
  const snap = getSessionSnapshot();
  assert.equal(snap.activeRoomCode, null);
  assert.equal(snap.myPlayerId, null);
  assert.equal(snap.sessionScore.matchesPlayed, 0);
  assert.equal(snap.rematchReadyPlayerIds.length, 0);
});

// ─── Referential-equality regression tests ───────────────────────────────────

test("getServerSnapshot returns a stable frozen reference", () => {
  resetSessionStoreForTests();
  const a = getServerSnapshot();
  const b = getServerSnapshot();
  assert.strictEqual(a, b);
  assert.ok(Object.is(a, b));
  assert.equal(Object.isFrozen(a), true);
});

test("getSessionSnapshot returns the same reference when state is unchanged", () => {
  resetSessionStoreForTests();
  const first = getSessionSnapshot();
  const second = getSessionSnapshot();
  assert.strictEqual(first, second);
  assert.ok(Object.is(first, second));
});

test("getSessionSnapshot returns a new reference after a state transition", () => {
  resetSessionStoreForTests();
  const before = getSessionSnapshot();
  registerSessionSession("ABC123", "p1", { wins: {}, draws: 0, matchesPlayed: 0 });
  const after = getSessionSnapshot();
  assert.notStrictEqual(before, after);
  assert.ok(!Object.is(before, after));
  // Consecutive reads after the transition are stable again.
  const again = getSessionSnapshot();
  assert.strictEqual(after, again);
  assert.ok(Object.is(after, again));
  resetSessionStoreForTests();
});

// ─── Existing session tests (unchanged) ──────────────────────────────────────

test("registerSessionSession activates the session and sets myPlayerId", () => {
  registerSessionSession("ABC123", "p1", { wins: {}, draws: 0, matchesPlayed: 0 });

  const snap = getSessionSnapshot();
  assert.equal(snap.activeRoomCode, "ABC123");
  assert.equal(snap.myPlayerId, "p1");
});

test("pushSessionScore updates cumulative score readable via snapshot", () => {
  registerSessionSession("ABC123", "p1", { wins: {}, draws: 0, matchesPlayed: 0 });

  pushSessionScore({ wins: { p1: 2, p2: 1 }, draws: 1, matchesPlayed: 4 });

  const snap = getSessionSnapshot();
  assert.deepEqual(snap.sessionScore, {
    wins: { p1: 2, p2: 1 },
    draws: 1,
    matchesPlayed: 4,
  });
});

test("setRematchReady tracks which players requested rematch", () => {
  registerSessionSession("ABC123", "p1", { wins: {}, draws: 0, matchesPlayed: 0 });

  setRematchReady(["p1"]);
  let snap = getSessionSnapshot();
  assert.equal(snap.rematchReadyPlayerIds.length, 1);
  assert.equal(snap.rematchReadyPlayerIds[0], "p1");

  // P2 also agrees.
  setRematchReady(["p1", "p2"]);
  snap = getSessionSnapshot();
  assert.deepEqual(snap.rematchReadyPlayerIds, ["p1", "p2"]);
});

test("derived views: P1 sees own wins and opponent requested flag", () => {
  registerSessionSession("ABC123", "p1", { wins: {}, draws: 0, matchesPlayed: 0 });
  pushSessionScore({ wins: { p1: 2, p2: 1 }, draws: 1, matchesPlayed: 4 });
  setRematchReady(["p1"]);

  const views = sessionViews(getSessionSnapshot());
  assert.equal(views.myWins, 2);
  assert.equal(views.opponentWins, 1);
  assert.equal(views.draws, 1);
  assert.equal(views.matchesPlayed, 4);
  assert.equal(views.iRequestedRematch, true);
  assert.equal(views.opponentRequestedRematch, false);
});

test("derived views: P2 sees own wins and opponent requested flag", () => {
  registerSessionSession("ABC123", "p2", { wins: {}, draws: 0, matchesPlayed: 0 });
  pushSessionScore({ wins: { p1: 2, p2: 1 }, draws: 1, matchesPlayed: 4 });
  setRematchReady(["p1", "p2"]);

  const views = sessionViews(getSessionSnapshot());
  assert.equal(views.myWins, 1);
  assert.equal(views.opponentWins, 2);
  assert.equal(views.draws, 1);
  assert.equal(views.iRequestedRematch, true);
  assert.equal(views.opponentRequestedRematch, true);
});

test("clearSessionSession resets all session state", () => {
  registerSessionSession("ABC123", "p1", { wins: {}, draws: 0, matchesPlayed: 0 });
  pushSessionScore({ wins: { p1: 1 }, draws: 0, matchesPlayed: 1 });
  setRematchReady(["p1"]);

  assert.equal(getSessionSnapshot().activeRoomCode, "ABC123");
  assert.equal(getSessionSnapshot().sessionScore.matchesPlayed, 1);

  clearSessionSession("ABC123");

  const snap = getSessionSnapshot();
  assert.equal(snap.activeRoomCode, null);
  assert.equal(snap.myPlayerId, null);
  assert.equal(snap.sessionScore.matchesPlayed, 0);
  assert.equal(snap.rematchReadyPlayerIds.length, 0);
});

test("clearSessionSession with non-matching roomCode does nothing", () => {
  registerSessionSession("ABC123", "p1", { wins: {}, draws: 0, matchesPlayed: 0 });

  clearSessionSession("XYZ999");

  assert.equal(getSessionSnapshot().activeRoomCode, "ABC123");
});
