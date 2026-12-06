import test from "node:test";
import assert from "node:assert/strict";
import { WebSocket } from "ws";
import { buildApp } from "../src/index.js";
import { DodgeArenaAdapter } from "../src/games/dodge-arena/DodgeArenaAdapter.js";
import type { DodgeArenaGameState } from "../src/games/dodge-arena/types.js";
import type {
  ClientEnvelope,
  RoomCreatedPayload,
  RoomJoinedPayload,
  ServerEnvelope,
  SessionReadyPayload,
} from "../src/types/index.js";

test("Dodge Arena Adapter: Pure unit tests for game logic, authority, scoring, and forfeits", async (t) => {
  const adapter = new DodgeArenaAdapter();

  await t.test("Initial state creation: maps host to orange and guest to blue", () => {
    const state = adapter.createInitialState({
      hostPlayerId: "host-1",
      guestPlayerId: "guest-2",
    });

    assert.equal(state.status, "in_progress");
    assert.equal(state.playerRoles["host-1"], "orange");
    assert.equal(state.playerRoles["guest-2"], "blue");
    assert.equal(state.lives.orange, 3);
    assert.equal(state.lives.blue, 3);
    assert.equal(state.winner, null);
    assert.equal(state.wave, 1);
    assert.ok(typeof state.seed === "number");
  });

  await t.test("Action validation: rejects non-participants", () => {
    const state = adapter.createInitialState({
      hostPlayerId: "host-1",
      guestPlayerId: "guest-2",
    });

    const res = adapter.validateAction(
      state,
      { type: "INPUT", input: "move", data: { directionX: 1, directionY: 0 } },
      "intruder-3"
    );

    assert.equal(res.valid, false);
    assert.equal(res.error, "Player is not a participant in this game");
  });

  await t.test("Action validation: rejects invalid direction values", () => {
    const state = adapter.createInitialState({
      hostPlayerId: "host-1",
      guestPlayerId: "guest-2",
    });

    const resInfinite = adapter.validateAction(
      state,
      { type: "INPUT", input: "move", data: { directionX: Infinity, directionY: 0 } },
      "host-1"
    );
    assert.equal(resInfinite.valid, false);

    const resOutOfRange = adapter.validateAction(
      state,
      { type: "INPUT", input: "move", data: { directionX: 2.5, directionY: 0 } },
      "host-1"
    );
    assert.equal(resOutOfRange.valid, false);
  });

  await t.test("Action validation: rejects movement from eliminated player", () => {
    const state = adapter.createInitialState({
      hostPlayerId: "host-1",
      guestPlayerId: "guest-2",
    });
    state.lives.orange = 0; // Orange is eliminated

    const res = adapter.validateAction(
      state,
      { type: "INPUT", input: "move", data: { directionX: 0, directionY: 1 } },
      "host-1"
    );

    assert.equal(res.valid, false);
    assert.equal(res.error, "Eliminated player cannot send movement input");
  });

  await t.test("Action validation: host-authoritative countdown_start restriction", () => {
    const state = adapter.createInitialState({
      hostPlayerId: "host-1",
      guestPlayerId: "guest-2",
    });

    // Host can send countdown_start
    const hostRes = adapter.validateAction(
      state,
      { type: "EVENT", event: "countdown_start" },
      "host-1"
    );
    assert.equal(hostRes.valid, true);

    // Guest cannot send countdown_start
    const guestRes = adapter.validateAction(
      state,
      { type: "EVENT", event: "countdown_start" },
      "guest-2"
    );
    assert.equal(guestRes.valid, false);
    assert.equal(guestRes.error, "Only host can broadcast countdown_start");
  });

  await t.test("Input application: forwards player input event for both host and guest roles", () => {
    const state = adapter.createInitialState({
      hostPlayerId: "host-1",
      guestPlayerId: "guest-2",
    });

    const hostRes = adapter.applyAction(
      state,
      {
        type: "INPUT",
        input: "move",
        data: { directionX: 0.5, directionY: -0.5, x: 250, y: 400, sequence: 1 },
      },
      "host-1"
    );

    assert.ok(hostRes.events && hostRes.events.length === 1);
    const hostEv = hostRes.events[0] as { type: string; playerRole: string; playerId: string };
    assert.equal(hostEv.type, "player_input");
    assert.equal(hostEv.playerRole, "orange");
    assert.equal(hostEv.playerId, "host-1");

    const guestRes = adapter.applyAction(
      state,
      {
        type: "INPUT",
        input: "move",
        data: { directionX: -0.8, directionY: 0.2, x: 200, y: 120, sequence: 1 },
      },
      "guest-2"
    );

    assert.ok(guestRes.events && guestRes.events.length === 1);
    const guestEv = guestRes.events[0] as { type: string; playerRole: string; playerId: string };
    assert.equal(guestEv.type, "player_input");
    assert.equal(guestEv.playerRole, "blue");
    assert.equal(guestEv.playerId, "guest-2");
  });

  await t.test("Event application: countdown_start updates countdownStarted flag and resets on rematch", () => {
    let state = adapter.createInitialState({
      hostPlayerId: "host-1",
      guestPlayerId: "guest-2",
    });
    assert.equal(state.countdownStarted, false);

    const countdownRes = adapter.applyAction(
      state,
      { type: "EVENT", event: "countdown_start" },
      "host-1"
    );
    state = countdownRes.nextState;
    assert.equal(state.countdownStarted, true);
    assert.ok(
      countdownRes.events?.some(
        (e) => (e as { event?: string }).event === "countdown_start"
      )
    );

    state = adapter.applyAction(
      state,
      { type: "EVENT", event: "game_over", data: { winner: "orange" } },
      "host-1"
    ).nextState;

    state = adapter.applyAction(state, { type: "REMATCH" }, "host-1").nextState;
    state = adapter.applyAction(state, { type: "REMATCH" }, "guest-2").nextState;
    assert.equal(state.status, "in_progress");
    assert.equal(state.countdownStarted, false);
  });

  await t.test("Event application: player_hit decrements lives and determines winner", () => {
    let state = adapter.createInitialState({
      hostPlayerId: "host-1",
      guestPlayerId: "guest-2",
    });

    // Orange takes 1 damage
    const res1 = adapter.applyAction(
      state,
      { type: "EVENT", event: "player_hit", data: { player: "orange" } },
      "host-1"
    );
    state = res1.nextState;
    assert.equal(state.lives.orange, 2);
    assert.equal(state.status, "in_progress");

    // Orange takes 2nd damage
    const res2 = adapter.applyAction(
      state,
      { type: "EVENT", event: "player_hit", data: { player: "orange" } },
      "host-1"
    );
    state = res2.nextState;
    assert.equal(state.lives.orange, 1);
    assert.equal(state.status, "in_progress");

    // Orange takes fatal 3rd damage
    const res3 = adapter.applyAction(
      state,
      { type: "EVENT", event: "player_hit", data: { player: "orange" } },
      "host-1"
    );
    state = res3.nextState;
    assert.equal(state.lives.orange, 0);
    assert.equal(state.status, "won");
    assert.equal(state.winner, "blue", "Blue player should be declared winner");
  });

  await t.test("Event application: simultaneous elimination produces draw", () => {
    let state = adapter.createInitialState({
      hostPlayerId: "host-1",
      guestPlayerId: "guest-2",
    });

    state.lives.orange = 1;
    state.lives.blue = 0; // Blue already at 0

    // Orange takes hit as well on the same server resolution
    const res = adapter.applyAction(
      state,
      { type: "EVENT", event: "player_hit", data: { player: "orange" } },
      "host-1"
    );
    state = res.nextState;

    assert.equal(state.lives.orange, 0);
    assert.equal(state.lives.blue, 0);
    assert.equal(state.status, "draw");
    assert.equal(state.winner, "draw");
  });

  await t.test("Rematch negotiation: requires both players and resets state cleanly", () => {
    let state = adapter.createInitialState({
      hostPlayerId: "host-1",
      guestPlayerId: "guest-2",
    });
    state.status = "won";
    state.winner = "orange";

    // Player 1 requests rematch
    const res1 = adapter.applyAction(state, { type: "REMATCH" }, "host-1");
    state = res1.nextState;
    assert.equal(state.status, "won"); // Not restarted yet
    assert.deepEqual(state.rematchRequests, ["host-1"]);

    // Player 2 requests rematch
    const res2 = adapter.applyAction(state, { type: "REMATCH" }, "guest-2");
    state = res2.nextState;

    assert.equal(state.status, "in_progress", "Game should restart once both agreed");
    assert.equal(state.lives.orange, 3);
    assert.equal(state.lives.blue, 3);
    assert.equal(state.winner, null);
    assert.equal(state.rematchRequests.length, 0);
    assert.equal(state.startingPlayer, "blue", "Starting player should rotate on rematch");
  });

  await t.test("Disconnect & Forfeit: pauses match during grace and forfeits on expiry", () => {
    let state = adapter.createInitialState({
      hostPlayerId: "host-1",
      guestPlayerId: "guest-2",
    });

    const graceExpiry = Date.now() + 30000;
    state = adapter.handlePlayerDisconnect(state, "guest-2", graceExpiry);

    assert.equal(state.disconnectGraceExpiresAt, graceExpiry);
    assert.equal(state.disconnectedPlayerId, "guest-2");

    // Inputs should be rejected while match is paused
    const inputVal = adapter.validateAction(
      state,
      { type: "INPUT", input: "move", data: { directionX: 1, directionY: 0 } },
      "host-1"
    );
    assert.equal(inputVal.valid, false);
    assert.equal(inputVal.error, "Match is paused while waiting for opponent to reconnect");

    // Reconnect resumes match
    state = adapter.handlePlayerReconnect(state, "guest-2");
    assert.equal(state.disconnectGraceExpiresAt, null);
    assert.equal(state.disconnectedPlayerId, null);

    const inputResume = adapter.validateAction(
      state,
      { type: "INPUT", input: "move", data: { directionX: 1, directionY: 0 } },
      "host-1"
    );
    assert.equal(inputResume.valid, true);

    // If forfeit occurs
    const forfeitResult = adapter.handleForfeit(state, "guest-2", ["host-1"]);
    assert.equal(forfeitResult.isCompleted, true);
    assert.equal(forfeitResult.nextState.status, "won");
    assert.equal(forfeitResult.nextState.winner, "orange");
    assert.equal(forfeitResult.nextState.resultReason, "disconnect_forfeit");
  });
});

function createWsClient(url: string, origin: string): Promise<WebSocket> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url, { headers: { Origin: origin } });
    ws.once("open", () => resolve(ws));
    ws.once("error", reject);
  });
}

function waitForMessage<T>(
  ws: WebSocket,
  predicate: (env: ServerEnvelope<T>) => boolean,
  timeoutMs: number = 3000
): Promise<ServerEnvelope<T>> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      ws.off("message", onMessage);
      reject(new Error(`Timeout waiting for message after ${timeoutMs}ms`));
    }, timeoutMs);

    const onMessage = (data: Buffer | string) => {
      const text = typeof data === "string" ? data : data.toString("utf8");
      const env = JSON.parse(text) as ServerEnvelope<T>;
      if (predicate(env)) {
        clearTimeout(timer);
        ws.off("message", onMessage);
        resolve(env);
      }
    };

    ws.on("message", onMessage);
  });
}

function sendJson<T>(ws: WebSocket, msg: ClientEnvelope<T>): void {
  ws.send(JSON.stringify(msg));
}

test("Dodge Arena WebSocket Integration: both host and guest ready, countdown, and move independently", async () => {
  const server = await buildApp({
    logLevel: "silent",
    nodeEnv: "test",
    port: 0,
    disconnectGracePeriodMs: 5000,
    allowedOrigins: ["http://localhost:3000"],
  });

  const address = await server.app.listen({ port: 0, host: "127.0.0.1" });
  const wsUrl = address.replace(/^http:/, "ws:") + "/ws";

  try {
    const wsHost = await createWsClient(wsUrl, "http://localhost:3000");
    const wsGuest = await createWsClient(wsUrl, "http://localhost:3000");

    const hostReadyP = waitForMessage<SessionReadyPayload>(wsHost, (e) => e.type === "session.ready");
    sendJson(wsHost, { version: 1, type: "session.identify", requestId: "h1", payload: { displayName: "Host" } });
    const hostSession = (await hostReadyP).payload;

    const guestReadyP = waitForMessage<SessionReadyPayload>(wsGuest, (e) => e.type === "session.ready");
    sendJson(wsGuest, { version: 1, type: "session.identify", requestId: "g1", payload: { displayName: "Guest" } });
    const guestSession = (await guestReadyP).payload;

    const createdP = waitForMessage<RoomCreatedPayload>(wsHost, (e) => e.type === "room.created");
    sendJson(wsHost, { version: 1, type: "room.create", requestId: "h2", payload: { gameId: "dodge-arena" } });
    const room = (await createdP).payload.room;

    const joinedP = waitForMessage<RoomJoinedPayload>(wsGuest, (e) => e.type === "room.joined");
    const hostStateP = waitForMessage<{ gameState: DodgeArenaGameState }>(wsHost, (e) => e.type === "game.state");
    sendJson(wsGuest, { version: 1, type: "room.join", requestId: "g2", payload: { roomCode: room.roomCode } });
    await joinedP;
    const initialState = (await hostStateP).payload.gameState;
    assert.equal(initialState.playerRoles[hostSession.playerId], "orange");
    assert.equal(initialState.playerRoles[guestSession.playerId], "blue");

    // Both players signal ready
    const hostSeesGuestReady = waitForMessage(
      wsHost,
      (e) => e.type === "game.event" && (e.payload as { event?: string }).event === "player_ready"
    );
    sendJson(wsHost, { version: 1, type: "game.event", requestId: "h3", payload: { roomId: room.roomId, event: "player_ready" } });
    sendJson(wsGuest, { version: 1, type: "game.event", requestId: "g3", payload: { roomId: room.roomId, event: "player_ready" } });
    await hostSeesGuestReady;

    // Host starts countdown -> Guest receives countdown_start and countdownStarted state
    const guestSeesCountdownEvent = waitForMessage(
      wsGuest,
      (e) => e.type === "game.event" && (e.payload as { event?: string }).event === "countdown_start"
    );
    const guestSeesCountdownState = waitForMessage<{ gameState: DodgeArenaGameState }>(
      wsGuest,
      (e) => e.type === "game.state" && Boolean(e.payload.gameState.countdownStarted)
    );
    sendJson(wsHost, { version: 1, type: "game.event", requestId: "h4", payload: { roomId: room.roomId, event: "countdown_start" } });
    await Promise.all([guestSeesCountdownEvent, guestSeesCountdownState]);

    // Both Host (orange) and Guest (blue) send movement inputs and reach each other
    const guestReceivesHostMove = waitForMessage(
      wsGuest,
      (e) =>
        e.type === "game.event" &&
        (e.payload as { type?: string; playerRole?: string }).type === "player_input" &&
        (e.payload as { playerRole?: string }).playerRole === "orange"
    );
    const hostReceivesGuestMove = waitForMessage(
      wsHost,
      (e) =>
        e.type === "game.event" &&
        (e.payload as { type?: string; playerRole?: string }).type === "player_input" &&
        (e.payload as { playerRole?: string }).playerRole === "blue"
    );

    sendJson(wsHost, {
      version: 1,
      type: "game.input",
      requestId: "h5",
      payload: {
        roomId: room.roomId,
        input: "move",
        data: { directionX: 1, directionY: 0, x: 260, y: 500, sequence: 1 },
      },
    });
    sendJson(wsGuest, {
      version: 1,
      type: "game.input",
      requestId: "g5",
      payload: {
        roomId: room.roomId,
        input: "move",
        data: { directionX: -1, directionY: 0.5, x: 210, y: 140, sequence: 1 },
      },
    });

    const [hostMoveEnv, guestMoveEnv] = await Promise.all([
      guestReceivesHostMove,
      hostReceivesGuestMove,
    ]);

    assert.equal((hostMoveEnv.payload as { playerId: string }).playerId, hostSession.playerId);
    assert.equal((guestMoveEnv.payload as { playerId: string }).playerId, guestSession.playerId);

    wsHost.close();
    wsGuest.close();
  } finally {
    await server.stop();
  }
});
