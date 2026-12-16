import test from "node:test";
import assert from "node:assert/strict";
import { RoomManager } from "../src/rooms/RoomManager.js";
import type { RoomDto } from "../src/types/index.js";

function createTwoPlayerRoom(manager: RoomManager, gameId = "tic-tac-toe") {
  const createRes = manager.createRoom("p1", gameId, {
    displayName: "Player One",
    maxPlayers: 2,
  });
  assert.equal(createRes.success, true);
  if (!createRes.success) throw new Error("createRoom failed");

  const { room, reconnectToken } = createRes.data;
  const roomCode = room.code;

  const joinRes = manager.joinRoom(roomCode, "p2", "Player Two");
  assert.equal(joinRes.success, true);
  if (!joinRes.success) throw new Error("joinRoom failed");

  return { room, roomCode, reconnectToken };
}

test("Rematch Session: sessionScore increments across consecutive matches", () => {
  const manager = new RoomManager(1000);
  const { room } = createTwoPlayerRoom(manager);

  // Match 1: game ends (protocol sets status="completed"), then record result.
  room.status = "completed";
  room.recordMatchResult("p1");
  assert.deepEqual(room.sessionScore, {
    wins: { p1: 1 },
    draws: 0,
    matchesPlayed: 1,
  });
  assert.deepEqual(room.rematchReadyPlayerIds, []);

  // Rematch: both agree -> protocol resets status to "in-progress" + clears rematch state; score preserved.
  assert.equal(room.requestRematch("p1"), false); // only P1 ready
  assert.deepEqual(room.rematchReadyPlayerIds, ["p1"]);
  assert.equal(room.requestRematch("p2"), true); // both ready
  room.clearRematchState(); // protocol would do this
  assert.deepEqual(room.rematchReadyPlayerIds, []);
  room.status = "in-progress";
  assert.deepEqual(room.sessionScore, {
    wins: { p1: 1 },
    draws: 0,
    matchesPlayed: 1,
  });

  // Match 2: P2 wins
  room.status = "completed";
  room.recordMatchResult("p2");
  assert.deepEqual(room.sessionScore, {
    wins: { p1: 1, p2: 1 },
    draws: 0,
    matchesPlayed: 2,
  });

  // Rematch: both agree again
  assert.equal(room.requestRematch("p1"), false);
  assert.equal(room.requestRematch("p2"), true);
  room.clearRematchState(); // protocol would do this
  room.status = "in-progress";
  assert.deepEqual(room.sessionScore, {
    wins: { p1: 1, p2: 1 },
    draws: 0,
    matchesPlayed: 2,
  });

  // Match 3: draw
  room.status = "completed";
  room.recordMatchResult(null);
  assert.deepEqual(room.sessionScore, {
    wins: { p1: 1, p2: 1 },
    draws: 1,
    matchesPlayed: 3,
  });
});

test("Rematch Session: recordMatchResult never double-counts the same finished match", () => {
  const manager = new RoomManager(1000);
  const { room } = createTwoPlayerRoom(manager);

  // Simulate multiple game-end events arriving after game over.
  room.status = "completed";
  room.recordMatchResult("p1");
  room.recordMatchResult("p1"); // duplicate — must be ignored
  room.recordMatchResult("p1"); // duplicate — must be ignored

  assert.deepEqual(room.sessionScore, {
    wins: { p1: 1 },
    draws: 0,
    matchesPlayed: 1,
  });

  // After a rematch reset, a new match can be recorded once.
  assert.equal(room.requestRematch("p1"), false);
  assert.equal(room.requestRematch("p2"), true);
  room.clearRematchState(); // protocol would do this (resets guard too)
  room.status = "in-progress";

  room.status = "completed";
  room.recordMatchResult("p2");
  assert.deepEqual(room.sessionScore, {
    wins: { p1: 1, p2: 1 },
    draws: 0,
    matchesPlayed: 2,
  });

  // Duplicate on the new match is ignored.
  room.recordMatchResult("p2");
  assert.deepEqual(room.sessionScore, {
    wins: { p1: 1, p2: 1 },
    draws: 0,
    matchesPlayed: 2,
  });
});

test("Rematch Session: mutual rematch end-to-end preserves sessionScore", () => {
  const manager = new RoomManager(1000);
  const { room } = createTwoPlayerRoom(manager);

  // Finish first match (P1 win).
  room.status = "completed";
  room.recordMatchResult("p1");
  assert.equal(room.status, "completed");

  // P1 requests rematch -> room stays finished, P1 in rematchReadyPlayerIds.
  const p1Ready = room.requestRematch("p1");
  assert.equal(p1Ready, false); // guest hasn't agreed yet
  assert.equal(room.status, "completed");
  assert.deepEqual(room.rematchReadyPlayerIds, ["p1"]);
  // sessionScore preserved
  assert.deepEqual(room.sessionScore, { wins: { p1: 1 }, draws: 0, matchesPlayed: 1 });

  // P2 requests rematch -> both agreed, clears rematchReadyPlayerIds; protocol resets status to "in-progress".
  const bothReady = room.requestRematch("p2");
  assert.equal(bothReady, true);
  room.clearRematchState(); // protocol would do this (resets guard too)
  assert.deepEqual(room.rematchReadyPlayerIds, []);
  room.status = "in-progress"; // protocol would do this
  // sessionScore fully preserved across the rematch
  assert.deepEqual(room.sessionScore, { wins: { p1: 1 }, draws: 0, matchesPlayed: 1 });

  // A dto snapshot reflects the sessionScore and cleared rematch state.
  const dto: RoomDto = room.toDto();
  assert.equal(dto.sessionScore?.matchesPlayed, 1);
  assert.equal(dto.sessionScore?.wins["p1"], 1);
  assert.deepEqual(dto.rematchReadyPlayerIds, []);
});
