"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { getMultiplayerWsUrl } from "./config";
import {
  formatRoomErrorMessage,
  getStoredRoomInfo,
  getStoredSessionToken,
  nextRequestId,
  setStoredRoomInfo,
  setStoredSessionToken,
} from "./storage";
import {
  clearReactionSession,
  pushIncomingReaction,
  registerReactionSession,
} from "./reactionStore";
import {
  clearSessionSession as clearSessionStore,
  pushSessionScore as pushSessionScoreStore,
  registerSessionSession as registerSessionStore,
  setRematchReady as setRematchReadyStore,
} from "./sessionStore";
import type {
  ClientEnvelope,
  ConnectionState,
  PlayerReactionPayload,
  ReactionId,
  RoomDto,
  RoomPlayerDto,
  RoomStatus,
  ServerEnvelope,
} from "./types";

const CONNECTION_TIMEOUT_MS = 10_000;
const ROOM_OPERATION_TIMEOUT_MS = 8_000;
const PING_INTERVAL_MS = 20_000;

export interface UseMultiplayerRoomOptions {
  gameId: string;
  defaultMaxPlayers?: number;
  displayName?: string;
  onMessage?: (envelope: ServerEnvelope) => void;
  onRoomUpdated?: (room: RoomDto, reason?: string) => void;
}

export function useMultiplayerRoom({
  gameId,
  defaultMaxPlayers = 2,
  displayName,
  onMessage,
  onRoomUpdated,
}: UseMultiplayerRoomOptions) {
  const displayNameRef = useRef<string | undefined>(displayName);
  useEffect(() => {
    displayNameRef.current = displayName;
  }, [displayName]);
  const [connectionState, setConnectionState] =
    useState<ConnectionState>("disconnected");
  const [myPlayerId, setMyPlayerId] = useState<string | null>(null);
  const myPlayerIdRef = useRef<string | null>(null);
  const [room, setRoom] = useState<RoomDto | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isOpponentConnected, setIsOpponentConnected] = useState<boolean>(true);

  const socketRef = useRef<WebSocket | null>(null);
  const roomRef = useRef<RoomDto | null>(null);
  const connectionGenRef = useRef<number>(0);
  const reconnectAttemptsRef = useRef<number>(0);
  const manualDisconnectRef = useRef<boolean>(false);
  const pendingActionRef = useRef<(() => void) | null>(null);
  const connectRef = useRef<(() => void) | null>(null);
  const pingTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const onMessageRef = useRef(onMessage);
  const onRoomUpdatedRef = useRef(onRoomUpdated);

  useEffect(() => {
    myPlayerIdRef.current = myPlayerId;
  }, [myPlayerId]);

  useEffect(() => {
    roomRef.current = room;
  }, [room]);

  useEffect(() => {
    onMessageRef.current = onMessage;
  }, [onMessage]);

  useEffect(() => {
    onRoomUpdatedRef.current = onRoomUpdated;
  }, [onRoomUpdated]);

  const connectionTimeoutRef = useRef<ReturnType<typeof setTimeout>>(null);
  const roomTimeoutRef = useRef<ReturnType<typeof setTimeout>>(null);

  const clearConnectionTimeout = useCallback(() => {
    if (connectionTimeoutRef.current) {
      clearTimeout(connectionTimeoutRef.current);
      connectionTimeoutRef.current = null;
    }
  }, []);

  const clearRoomTimeout = useCallback(() => {
    if (roomTimeoutRef.current) {
      clearTimeout(roomTimeoutRef.current);
      roomTimeoutRef.current = null;
    }
  }, []);

  const stopPingTimer = useCallback(() => {
    if (pingTimerRef.current) {
      clearInterval(pingTimerRef.current);
      pingTimerRef.current = null;
    }
  }, []);

  const startPingTimer = useCallback(() => {
    stopPingTimer();
    pingTimerRef.current = setInterval(() => {
      const ws = socketRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        try {
          const envelope: ClientEnvelope<{ clientTime: number }> = {
            version: 1,
            type: "ping",
            requestId: nextRequestId(),
            payload: { clientTime: Date.now() },
          };
          ws.send(JSON.stringify(envelope));
        } catch {
          // ignore
        }
      }
    }, PING_INTERVAL_MS);
  }, [stopPingTimer]);

  const startRoomTimeout = useCallback(
    (operation: "create" | "join") => {
      clearRoomTimeout();
      roomTimeoutRef.current = setTimeout(() => {
        setConnectionState("connected");
        const msg =
          operation === "create"
            ? "Room creation timed out. Please try again."
            : "Unable to join room. Request timed out. Please try again.";
        setErrorMessage(msg);
      }, ROOM_OPERATION_TIMEOUT_MS);
    },
    [clearRoomTimeout]
  );

  const sendMessage = useCallback(
    <T>(type: string, payload: T): string | null => {
      const ws = socketRef.current;
      if (!ws || ws.readyState !== WebSocket.OPEN) {
        return null;
      }
      const requestId = nextRequestId();
      const envelope: ClientEnvelope<T> = {
        version: 1,
        type,
        requestId,
        payload,
      };
      try {
        ws.send(JSON.stringify(envelope));
        return requestId;
      } catch {
        return null;
      }
    },
    []
  );

  const handleServerEnvelope = useCallback(
    (envelope: ServerEnvelope) => {
      // Forward to custom game listener first
      onMessageRef.current?.(envelope);

      switch (envelope.type) {
        case "session.ready": {
          clearConnectionTimeout();
          const payload = envelope.payload as {
            playerId: string;
            sessionToken: string;
          };
          myPlayerIdRef.current = payload.playerId;
          setMyPlayerId(payload.playerId);
          setStoredSessionToken(payload.sessionToken);

          // Keep alive on active session
          startPingTimer();

          if (pendingActionRef.current) {
            setStoredRoomInfo(null);
            setConnectionState("connected");
            const action = pendingActionRef.current;
            pendingActionRef.current = null;
            action();
          } else {
            const storedRoom = getStoredRoomInfo();
            if (storedRoom) {
              setConnectionState("reconnecting");
              sendMessage("room.reconnect", {
                roomCode: storedRoom.roomCode,
                reconnectToken: storedRoom.reconnectToken,
              });
            } else {
              setConnectionState("connected");
            }
          }
          break;
        }

        case "room.created": {
          clearRoomTimeout();
          const payload = envelope.payload as {
            room: RoomDto;
            reconnectToken: string;
          };
          setRoom(payload.room);
          setStoredRoomInfo({
            roomId: payload.room.roomId,
            roomCode: payload.room.roomCode,
            reconnectToken: payload.reconnectToken,
          });
          onRoomUpdatedRef.current?.(payload.room, "room_created");
          setConnectionState("waiting_for_opponent");
          setErrorMessage(null);

          // Register reaction session when entering an active online room.
          if (myPlayerIdRef.current) {
            registerReactionSession(
              payload.room.roomCode,
              myPlayerIdRef.current,
              (rc, reaction) => sendMessage("send_reaction", { roomCode: rc, reaction })
            );
          }

          // Register session score store.
          if (myPlayerIdRef.current && payload.room.sessionScore) {
            registerSessionStore(
              payload.room.roomCode,
              myPlayerIdRef.current,
              payload.room.sessionScore
            );
            setRematchReadyStore(payload.room.rematchReadyPlayerIds ?? []);
          }
          break;
        }

        case "room.joined": {
          clearRoomTimeout();
          const payload = envelope.payload as {
            room: RoomDto;
            reconnectToken: string;
          };
          setRoom(payload.room);
          setStoredRoomInfo({
            roomId: payload.room.roomId,
            roomCode: payload.room.roomCode,
            reconnectToken: payload.reconnectToken,
          });
          onRoomUpdatedRef.current?.(payload.room, "player_joined");

          if (!payload.room.manualStart && payload.room.players.length >= 2) {
            setConnectionState("in_game");
          } else if (payload.room.status === "in-progress") {
            setConnectionState("in_game");
          } else {
            setConnectionState("waiting_for_opponent");
          }
          setErrorMessage(null);

          // Register reaction session when entering an active online room.
          if (myPlayerIdRef.current) {
            registerReactionSession(
              payload.room.roomCode,
              myPlayerIdRef.current,
              (rc, reaction) => sendMessage("send_reaction", { roomCode: rc, reaction })
            );
          }

          // Register session score store.
          if (myPlayerIdRef.current && payload.room.sessionScore) {
            registerSessionStore(
              payload.room.roomCode,
              myPlayerIdRef.current,
              payload.room.sessionScore
            );
            setRematchReadyStore(payload.room.rematchReadyPlayerIds ?? []);
          }
          break;
        }

        case "room.updated": {
          const payload = envelope.payload as {
            room: RoomDto;
            reason?: string;
          };
          setRoom(payload.room);
          onRoomUpdatedRef.current?.(payload.room, payload.reason);

          // Sync session score & rematch ready state from server.
          if (payload.room.sessionScore) {
            pushSessionScoreStore(payload.room.sessionScore);
          }
          if (payload.room.rematchReadyPlayerIds) {
            setRematchReadyStore(payload.room.rematchReadyPlayerIds);
          }

          if (payload.reason === "player_disconnected") {
            setIsOpponentConnected(false);
          } else if (
            payload.reason === "player_reconnected" ||
            payload.reason === "player_joined"
          ) {
            setIsOpponentConnected(true);
          } else if (payload.reason === "player_left") {
            setIsOpponentConnected(false);
          }

          if (
            payload.room.status === "in-progress" ||
            (!payload.room.manualStart && payload.room.players.length >= 2)
          ) {
            setConnectionState((prev) =>
              prev !== "reconnecting" &&
              (payload.reason === "game_started" || prev !== "game_over")
                ? "in_game"
                : prev
            );
          } else if (payload.room.status === "waiting") {
            setConnectionState((prev) =>
              prev !== "reconnecting" ? "waiting_for_opponent" : prev
            );
          }
          break;
        }

        case "room.left": {
          clearRoomTimeout();
          setRoom(null);
          setStoredRoomInfo(null);
          setConnectionState("connected");
          clearReactionSession();
          clearSessionStore();
          break;
        }

        case "room.error": {
          clearRoomTimeout();
          const payload = envelope.payload as {
            code: string;
            message: string;
          };
          const friendlyMessage = formatRoomErrorMessage(
            payload.code,
            payload.message
          );
          setErrorMessage(friendlyMessage);

          const isFatalRoomError =
            payload.code === "ROOM_NOT_FOUND" ||
            payload.code === "RECONNECT_EXPIRED" ||
            payload.code === "INVALID_SESSION" ||
            payload.code === "NOT_IN_ROOM";

          if (isFatalRoomError) {
            clearReactionSession();
            clearSessionStore();
          }

          if (
            payload.code === "ROOM_NOT_FOUND" ||
            payload.code === "RECONNECT_EXPIRED" ||
            payload.code === "INVALID_SESSION"
          ) {
            setStoredRoomInfo(null);
            setRoom(null);
          }

          setConnectionState((prev) => {
            const currentRoom = roomRef.current;
            if (isFatalRoomError || !currentRoom) {
              return "connected";
            }
            if (prev === "in_game" || prev === "game_over") {
              return prev;
            }
            if (currentRoom.status === "in-progress") {
              return "in_game";
            }
            if (currentRoom.status === "completed") {
              return "game_over";
            }
            return "connected";
          });
          break;
        }

        case "server.pong": {
          // Heartbeat acknowledged
          break;
        }

        case "player_reaction": {
          const payload = envelope.payload as PlayerReactionPayload;
          pushIncomingReaction(payload);
          break;
        }
      }
    },
    [clearConnectionTimeout, clearRoomTimeout, sendMessage, startPingTimer]
  );

  const connect = useCallback(() => {
    // If active socket is already open, execute any pending action and maintain connection
    if (socketRef.current && socketRef.current.readyState === WebSocket.OPEN) {
      if (myPlayerIdRef.current && pendingActionRef.current) {
        const action = pendingActionRef.current;
        pendingActionRef.current = null;
        action();
      }
      return;
    }

    // If active socket is already connecting, let handshake finish
    if (
      socketRef.current &&
      socketRef.current.readyState === WebSocket.CONNECTING
    ) {
      return;
    }

    // Detach and close any previous socket
    if (socketRef.current) {
      const prevWs = socketRef.current;
      prevWs.onopen = null;
      prevWs.onmessage = null;
      prevWs.onclose = null;
      prevWs.onerror = null;
      try {
        prevWs.close(1000, "Opening fresh socket");
      } catch {
        // ignore
      }
      socketRef.current = null;
    }

    // Monotonically advance connection generation to invalidate stale callbacks
    const gen = ++connectionGenRef.current;

    setConnectionState((prev) =>
      prev === "disconnected" || prev === "connection_failed"
        ? "connecting"
        : prev
    );
    setErrorMessage(null);
    manualDisconnectRef.current = false;

    clearConnectionTimeout();
    connectionTimeoutRef.current = setTimeout(() => {
      if (gen !== connectionGenRef.current) return;
      if (socketRef.current && socketRef.current.readyState !== WebSocket.OPEN) {
        try {
          socketRef.current.close();
        } catch {
          // ignore
        }
        socketRef.current = null;
      }
      clearRoomTimeout();
      stopPingTimer();
      pendingActionRef.current = null;
      setConnectionState("connection_failed");
      setErrorMessage(
        "Unable to connect to the multiplayer server. Please try again."
      );
    }, CONNECTION_TIMEOUT_MS);

    const wsUrl = getMultiplayerWsUrl();
    const ws = new WebSocket(wsUrl);
    socketRef.current = ws;

    ws.onopen = () => {
      if (gen !== connectionGenRef.current) return;
      reconnectAttemptsRef.current = 0;
      setConnectionState("identifying");
      const existingToken = getStoredSessionToken();
      sendMessage("session.identify", {
        sessionToken: existingToken ?? undefined,
        displayName: displayNameRef.current?.trim() || "Player",
      });
    };

    ws.onmessage = (event) => {
      if (gen !== connectionGenRef.current) return;
      try {
        const envelope = JSON.parse(event.data as string) as ServerEnvelope;
        handleServerEnvelope(envelope);
      } catch (err) {
        console.error("Malformed message from server:", err);
      }
    };

    ws.onclose = (event) => {
      if (gen !== connectionGenRef.current) return;
      clearConnectionTimeout();
      clearRoomTimeout();
      stopPingTimer();
      socketRef.current = null;

      clearReactionSession();
      clearSessionStore();

      if (manualDisconnectRef.current) {
        setConnectionState("disconnected");
        return;
      }

      // Check if we were in an active match and should attempt reconnect
      const storedRoom = getStoredRoomInfo();
      if (storedRoom && reconnectAttemptsRef.current < 5) {
        setConnectionState("reconnecting");
        reconnectAttemptsRef.current++;
        const delay = Math.min(
          1000 * Math.pow(1.5, reconnectAttemptsRef.current),
          5000
        );
        setTimeout(() => {
          if (!manualDisconnectRef.current && gen === connectionGenRef.current) {
            connectRef.current?.();
          }
        }, delay);
      } else {
        pendingActionRef.current = null;
        setConnectionState(
          event.code === 1000 ? "disconnected" : "connection_failed"
        );
        if (storedRoom && reconnectAttemptsRef.current >= 5) {
          setStoredRoomInfo(null);
          setErrorMessage("Connection to match lost. Grace period expired.");
        } else if (event.code !== 1000) {
          setErrorMessage(
            "Unable to connect to the multiplayer server. Please try again."
          );
        }
      }
    };

    ws.onerror = () => {
      if (gen !== connectionGenRef.current) return;
      // WebSocket close handler fires immediately after error
    };
  }, [
    clearConnectionTimeout,
    clearRoomTimeout,
    handleServerEnvelope,
    sendMessage,
    stopPingTimer,
  ]);

  useEffect(() => {
    connectRef.current = connect;
  }, [connect]);

  // Clean disconnect & leave active room
  const disconnect = useCallback(() => {
    // Invalidate any callbacks from previous sockets
    connectionGenRef.current++;
    clearConnectionTimeout();
    clearRoomTimeout();
    stopPingTimer();
    manualDisconnectRef.current = true;
    pendingActionRef.current = null;
    reconnectAttemptsRef.current = 0;

    const ws = socketRef.current;
    const storedRoom = getStoredRoomInfo();
    const targetRoomId = room?.roomId ?? storedRoom?.roomId;

    if (ws && ws.readyState === WebSocket.OPEN && targetRoomId) {
      try {
        const envelope: ClientEnvelope<{ roomId: string }> = {
          version: 1,
          type: "room.leave",
          requestId: nextRequestId(),
          payload: { roomId: targetRoomId },
        };
        ws.send(JSON.stringify(envelope));
      } catch {
        // Safe if socket send fails
      }
    }

    setStoredRoomInfo(null);

    if (ws) {
      ws.onopen = null;
      ws.onmessage = null;
      ws.onclose = null;
      ws.onerror = null;
      try {
        ws.close(1000, "User departed");
      } catch {
        // ignore
      }
      socketRef.current = null;
    }

    setConnectionState("disconnected");
    setMyPlayerId(null);
    myPlayerIdRef.current = null;
    setRoom(null);
    setErrorMessage(null);
  }, [clearConnectionTimeout, clearRoomTimeout, room, stopPingTimer]);

  // Create room
  const createRoom = useCallback(
    (options?: {
      maxPlayers?: number;
      displayName?: string;
      settings?: Record<string, unknown>;
    }) => {
      setErrorMessage(null);
      const doCreate = () => {
        setConnectionState("creating_room");
        startRoomTimeout("create");
        const sentId = sendMessage("room.create", {
          gameId,
          maxPlayers: options?.maxPlayers ?? defaultMaxPlayers,
          displayName: options?.displayName ?? displayNameRef.current,
          settings: options?.settings,
        });
        if (!sentId) {
          pendingActionRef.current = doCreate;
          connect();
        }
      };

      if (
        connectionState === "connected" ||
        (socketRef.current?.readyState === WebSocket.OPEN && myPlayerIdRef.current)
      ) {
        doCreate();
      } else {
        setConnectionState("creating_room");
        startRoomTimeout("create");
        pendingActionRef.current = doCreate;
        connect();
      }
    },
    [
      connectionState,
      connect,
      defaultMaxPlayers,
      gameId,
      sendMessage,
      startRoomTimeout,
    ]
  );

  // Join room
  const joinRoom = useCallback(
    (roomCode: string, options?: { displayName?: string }) => {
      const cleanCode = roomCode.trim().toUpperCase();
      if (cleanCode.length === 0) {
        setErrorMessage("Please enter a room code");
        return;
      }
      setErrorMessage(null);

      const doJoin = () => {
        setConnectionState("joining_room");
        startRoomTimeout("join");
        const sentId = sendMessage("room.join", {
          roomCode: cleanCode,
          displayName: options?.displayName ?? displayNameRef.current,
        });
        if (!sentId) {
          pendingActionRef.current = doJoin;
          connect();
        }
      };

      if (
        connectionState === "connected" ||
        (socketRef.current?.readyState === WebSocket.OPEN && myPlayerIdRef.current)
      ) {
        doJoin();
      } else {
        setConnectionState("joining_room");
        startRoomTimeout("join");
        pendingActionRef.current = doJoin;
        connect();
      }
    },
    [connectionState, connect, sendMessage, startRoomTimeout]
  );

  // Update waiting room settings (host-only)
  const updateRoomSettings = useCallback(
    (settings: Record<string, unknown>) => {
      const targetRoomId = roomRef.current?.roomId;
      if (!targetRoomId) return null;
      return sendMessage("update_room_settings", {
        roomId: targetRoomId,
        settings,
      });
    },
    [sendMessage]
  );

  // Start match manually (host-only)
  const startGame = useCallback(() => {
    const targetRoomId = roomRef.current?.roomId;
    if (!targetRoomId) return null;
    return sendMessage("start_game", {
      roomId: targetRoomId,
    });
  }, [sendMessage]);

  // Return completed manual-start room back to waiting lobby (host-only)
  const returnToLobby = useCallback(() => {
    const targetRoomId = roomRef.current?.roomId;
    if (!targetRoomId) return null;
    return sendMessage("return_to_lobby", {
      roomId: targetRoomId,
    });
  }, [sendMessage]);

  // Send a quick reaction to everyone in the active room.
  const sendReaction = useCallback(
    (reaction: ReactionId): boolean => {
      const targetRoom = roomRef.current;
      if (!targetRoom) return false;
      const status: RoomStatus = targetRoom.status;
      if (status !== "waiting" && status !== "in-progress" && status !== "completed") {
        return false;
      }
      const sentId = sendMessage("send_reaction", {
        roomCode: targetRoom.roomCode,
        reaction,
      });
      return sentId !== null;
    },
    [sendMessage]
  );

  // Leave room while keeping connection active
  const leaveRoom = useCallback(() => {
    clearRoomTimeout();
    reconnectAttemptsRef.current = 0;
    const storedRoom = getStoredRoomInfo();
    const targetRoomId = room?.roomId ?? storedRoom?.roomId;
    if (targetRoomId) {
      sendMessage("room.leave", { roomId: targetRoomId });
    }
    setStoredRoomInfo(null);
    setRoom(null);
    setErrorMessage(null);
    setConnectionState("connected");
  }, [clearRoomTimeout, room, sendMessage]);

  // Auto-cleanup on unmount (e.g. user navigates Home or away from the game)
  useEffect(() => {
    return () => {
      // eslint-disable-next-line react-hooks/exhaustive-deps
      connectionGenRef.current++;
      clearConnectionTimeout();
      clearRoomTimeout();
      stopPingTimer();
      manualDisconnectRef.current = true;

      const ws = socketRef.current;
      const storedRoom = getStoredRoomInfo();
      const targetRoomId = roomRef.current?.roomId ?? storedRoom?.roomId;

      if (ws && ws.readyState === WebSocket.OPEN && targetRoomId) {
        try {
          const envelope: ClientEnvelope<{ roomId: string }> = {
            version: 1,
            type: "room.leave",
            requestId: nextRequestId(),
            payload: { roomId: targetRoomId },
          };
          ws.send(JSON.stringify(envelope));
        } catch {
          // ignore
        }
      }

      setStoredRoomInfo(null);
      clearSessionStore();

      if (ws) {
        ws.onopen = null;
        ws.onmessage = null;
        ws.onclose = null;
        ws.onerror = null;
        try {
          ws.close(1000, "Component unmounted");
        } catch {
          // ignore
        }
        socketRef.current = null;
      }
    };
  }, [clearConnectionTimeout, clearRoomTimeout, stopPingTimer]);

  const opponentPlayer: RoomPlayerDto | null =
    room && myPlayerId
      ? room.players.find((p) => p.playerId !== myPlayerId) ?? null
      : null;

  return {
    connectionState,
    myPlayerId,
    room,
    opponentPlayer,
    errorMessage,
    isOpponentConnected,
    connect,
    disconnect,
    exitMatch: disconnect,
    createRoom,
    joinRoom,
    leaveRoom,
    updateRoomSettings,
    startGame,
    returnToLobby,
    sendReaction,
    sendMessage,
    setConnectionState,
    setErrorMessage,
  };
}
