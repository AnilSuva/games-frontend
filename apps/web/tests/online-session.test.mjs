import test from "node:test";
import assert from "node:assert/strict";
import {
  registerSessionSession,
  clearSessionSession,
  pushSessionScore,
  setRematchReady,
  getSessionSnapshot,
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
