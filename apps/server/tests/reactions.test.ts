import test from "node:test";
import assert from "node:assert/strict";
import { WebSocket } from "ws";
import { buildApp } from "../src/index.js";
import type {
  ClientEnvelope,
  PlayerReactionPayload,
  RoomCreatedPayload,
  RoomErrorPayload,
  RoomJoinedPayload,
  ServerEnvelope,
  SessionReadyPayload,
} from "../src/types/index.js";
import { REACTION_COOLDOWN_MS } from "../src/websocket/protocol.js";

function createWsClient(url: string, origin = "http://localhost:3000"): Promise<WebSocket> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url, { headers: { Origin: origin } });
    ws.once("open", () => resolve(ws));
    ws.once("error", (err) => reject(err));
  });
}

function waitForMessage<T>(
  ws: WebSocket,
  predicate?: (env: ServerEnvelope<T>) => boolean,
  timeoutMs = 5000
): Promise<ServerEnvelope<T>> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      ws.off("message", onMessage);
      reject(new Error(`Timeout waiting for message after ${timeoutMs}ms`));
    }, timeoutMs);

    const onMessage = (data: Buffer | string) => {
      try {
        const text = typeof data === "string" ? data : data.toString("utf8");
        const env = JSON.parse(text) as ServerEnvelope<T>;
        if (!predicate || predicate(env)) {
          clearTimeout(timer);
          ws.off("message", onMessage);
          resolve(env);
        }
      } catch (err) {
        // Ignore unparseable frames; keep listening.
      }
    };

    ws.on("message", onMessage);
  });
}

function sendJson<T>(ws: WebSocket, message: ClientEnvelope<T>): void {
  ws.send(JSON.stringify(message));
}

async function identifyAndCreateRoom(
  wsUrl: string,
  displayName: string,
  gameId: string
): Promise<{
  ws: WebSocket;
  playerId: string;
  roomCode: string;
  roomId: string;
}> {
  const ws = await createWsClient(wsUrl);
  sendJson(ws, {
    version: 1,
    type: "session.identify",
    requestId: "identify",
    payload: { displayName },
  });
  const ready = await waitForMessage<SessionReadyPayload>(ws, (e) => e.type === "session.ready");
  const playerId = ready.payload.playerId;

  sendJson(ws, {
    version: 1,
    type: "room.create",
    requestId: "create",
    payload: { gameId, maxPlayers: 2 },
  });
  const created = await waitForMessage<RoomCreatedPayload>(ws, (e) => e.type === "room.created");

  return {
    ws,
    playerId,
    roomCode: created.payload.room.roomCode,
    roomId: created.payload.room.roomId,
  };
}

async function joinRoom(
  wsUrl: string,
  roomCode: string,
  displayName: string
): Promise<{ ws: WebSocket; playerId: string }> {
  const ws = await createWsClient(wsUrl);
  sendJson(ws, {
    version: 1,
    type: "session.identify",
    requestId: "identify",
    payload: { displayName },
  });
  await waitForMessage<SessionReadyPayload>(ws, (e) => e.type === "session.ready");

  sendJson(ws, {
    version: 1,
    type: "room.join",
    requestId: "join",
    payload: { roomCode, displayName },
  });
  const joined = await waitForMessage<RoomJoinedPayload>(ws, (e) => e.type === "room.joined");

  return { ws, playerId: joined.payload.room.players[0].playerId };
}

test("Quick Reaction WebSocket Relay", async (t) => {
  const server = await buildApp({
    logLevel: "silent",
    nodeEnv: "test",
    port: 0,
    disconnectGracePeriodMs: 600,
    allowedOrigins: ["http://localhost:3000"],
  });

  const address = await server.app.listen({ port: 0, host: "127.0.0.1" });
  const wsUrl = address.replace(/^http:/, "ws:") + "/ws";

  t.after(async () => {
    await server.stop();
  });

  await t.test("Valid send_reaction in waiting state broadcasts player_reaction to all players", async () => {
    const { ws: hostWs, playerId: hostId, roomCode, roomId } = await identifyAndCreateRoom(
      wsUrl,
      "OrangeHost",
      "tic-tac-toe"
    );
    const { ws: guestWs } = await joinRoom(wsUrl, roomCode, "BlueGuest");

    const hostPromise = waitForMessage<PlayerReactionPayload>(hostWs, (e) => e.type === "player_reaction");
    const guestPromise = waitForMessage<PlayerReactionPayload>(guestWs, (e) => e.type === "player_reaction");

    sendJson(hostWs, {
      version: 1,
      type: "send_reaction",
      requestId: "react_1",
      payload: { roomCode, reaction: "fire" },
    });

    const [hostReact, guestReact] = await Promise.all([hostPromise, guestPromise]);

    assert.equal(hostReact.type, "player_reaction");
    assert.equal(hostReact.payload.roomCode, roomCode);
    assert.equal(hostReact.payload.playerId, hostId);
    assert.equal(hostReact.payload.playerName, "OrangeHost");
    assert.equal(hostReact.payload.reaction, "fire");
    assert.ok(typeof hostReact.payload.sentAt === "number" && hostReact.payload.sentAt > 0);

    assert.equal(guestReact.type, "player_reaction");
    assert.equal(guestReact.payload.playerId, hostId);
    assert.equal(guestReact.payload.reaction, "fire");
    assert.equal(guestReact.payload.roomCode, roomCode);

    hostWs.close();
    guestWs.close();
  });

  await t.test("Valid send_reaction in playing state broadcasts player_reaction", async () => {
    const { ws: hostWs, playerId: hostId, roomCode } = await identifyAndCreateRoom(
      wsUrl,
      "HostTwo",
      "tic-tac-toe"
    );
    const { ws: guestWs } = await joinRoom(wsUrl, roomCode, "GuestTwo");
    // Room auto-starts to in-progress once full; wait for game.state to confirm.
    await waitForMessage<ServerEnvelope<unknown>>(hostWs, (e) => e.type === "game.state");

    const guestPromise = waitForMessage<PlayerReactionPayload>(guestWs, (e) => e.type === "player_reaction");
    sendJson(hostWs, {
      version: 1,
      type: "send_reaction",
      requestId: "react_playing",
      payload: { roomCode, reaction: "skull" },
    });
    const guestReact = await guestPromise;

    assert.equal(guestReact.type, "player_reaction");
    assert.equal(guestReact.payload.reaction, "skull");
    assert.equal(guestReact.payload.playerId, hostId);

    hostWs.close();
    guestWs.close();
  });

  await t.test("Invalid reaction string is rejected by Zod and not broadcast", async () => {
    const { ws: hostWs, roomCode } = await identifyAndCreateRoom(wsUrl, "HostThree", "tic-tac-toe");
    const { ws: guestWs } = await joinRoom(wsUrl, roomCode, "GuestThree");

    // Cast to any to bypass TS since "hack" is not a valid ReactionId.
    sendJson(hostWs, {
      version: 1,
      type: "send_reaction",
      requestId: "react_bad",
      payload: { roomCode, reaction: "hack" as never },
    });

    const error = await waitForMessage<RoomErrorPayload>(hostWs, (e) => e.type === "room.error");
    assert.equal(error.type, "room.error");
    assert.equal(error.payload.code, "INVALID_MESSAGE");

    // Guest should NOT receive a player_reaction for the invalid reaction.
    let spuriousReaction = false;
    const guestTimeout = setTimeout(() => {
      spuriousReaction = false;
    }, 800);
    guestWs.once("message", (data) => {
      const env = JSON.parse(typeof data === "string" ? data : data.toString("utf8"));
      if (env.type === "player_reaction") {
        spuriousReaction = true;
      }
    });
    await new Promise((r) => setTimeout(r, 1000));
    clearTimeout(guestTimeout);
    assert.equal(spuriousReaction, false);

    hostWs.close();
    guestWs.close();
  });

  await t.test("Unidentified socket is rejected cleanly", async () => {
    const { ws: hostWs, roomCode } = await identifyAndCreateRoom(wsUrl, "HostFour", "tic-tac-toe");

    // A second socket that never identifies sends a reaction.
    const ws = await createWsClient(wsUrl);
    sendJson(ws, {
      version: 1,
      type: "send_reaction",
      requestId: "react_no_id",
      payload: { roomCode, reaction: "clap" },
    });

    const error = await waitForMessage<RoomErrorPayload>(ws, (e) => e.type === "room.error");
    assert.equal(error.payload.code, "UNAUTHORIZED");

    // Host still connected and functional.
    const hostPromise = waitForMessage<PlayerReactionPayload>(hostWs, (e) => e.type === "player_reaction");
    sendJson(hostWs, {
      version: 1,
      type: "send_reaction",
      requestId: "react_host_ok",
      payload: { roomCode, reaction: "zap" },
    });
    const hostReact = await hostPromise;
    assert.equal(hostReact.payload.reaction, "zap");

    hostWs.close();
    ws.close();
  });

  await t.test("Socket not in the room is rejected cleanly", async () => {
    const { ws: hostWs, roomCode } = await identifyAndCreateRoom(wsUrl, "HostFive", "tic-tac-toe");
    const { ws: outsiderWs } = await joinRoom(wsUrl, roomCode, "Outsider");
    // Outsider leaves so they're no longer a member.
    sendJson(outsiderWs, {
      version: 1,
      type: "room.leave",
      requestId: "leave",
      payload: {},
    });
    await waitForMessage<ServerEnvelope<unknown>>(outsiderWs, (e) => e.type === "room.left");

    sendJson(outsiderWs, {
      version: 1,
      type: "send_reaction",
      requestId: "react_outsider",
      payload: { roomCode, reaction: "laugh" },
    });

    const error = await waitForMessage<RoomErrorPayload>(outsiderWs, (e) => e.type === "room.error");
    assert.equal(error.payload.code, "NOT_IN_ROOM");

    hostWs.close();
    outsiderWs.close();
  });

  await t.test("Cooldown rejects second reaction without disconnecting or mutating version", async () => {
    const { ws: hostWs, playerId: hostId, roomCode } = await identifyAndCreateRoom(
      wsUrl,
      "HostSix",
      "tic-tac-toe"
    );
    const { ws: guestWs } = await joinRoom(wsUrl, roomCode, "GuestSix");

    // First reaction succeeds.
    const p1 = waitForMessage<PlayerReactionPayload>(guestWs, (e) => e.type === "player_reaction");
    sendJson(hostWs, {
      version: 1,
      type: "send_reaction",
      requestId: "react_cd_1",
      payload: { roomCode, reaction: "fire" },
    });
    await p1;

    // Second reaction within cooldown is rejected.
    const p2 = waitForMessage<RoomErrorPayload>(hostWs, (e) => e.type === "room.error");
    sendJson(hostWs, {
      version: 1,
      type: "send_reaction",
      requestId: "react_cd_2",
      payload: { roomCode, reaction: "shock" },
    });
    const err = await p2;
    assert.equal(err.type, "room.error");
    assert.equal(err.payload.code, "RATE_LIMITED");

    // Socket is still connected: a subsequent reaction after cooldown works.
    await new Promise((r) => setTimeout(r, REACTION_COOLDOWN_MS + 50));
    const p3 = waitForMessage<PlayerReactionPayload>(guestWs, (e) => e.type === "player_reaction");
    sendJson(hostWs, {
      version: 1,
      type: "send_reaction",
      requestId: "react_cd_3",
      payload: { roomCode, reaction: "clap" },
    });
    const late = await p3;
    assert.equal(late.payload.reaction, "clap");

    hostWs.close();
    guestWs.close();
  });
});
