import { z } from "zod";
import { MAX_PAYLOAD_BYTES, PROTOCOL_VERSION } from "../config/constants.js";
import type {
  ClientEnvelope,
  ClientPingPayload,
  ErrorCode,
  GameEventPayload,
  GameInputPayload,
  GameMovePayload,
  GameRematchPayload,
  GameShotPayload,
  ReactionId,
  ReturnToLobbyPayload,
  RoomCreatePayload,
  RoomJoinPayload,
  RoomLeavePayload,
  RoomReconnectPayload,
  SessionIdentifyPayload,
  SendReactionPayload,
  StartGamePayload,
  UpdateRoomSettingsPayload,
} from "../types/index.js";
import { isPayloadWithinLimit } from "./limits.js";

// Specific payload schemas
export const sessionIdentifySchema = z.object({
  sessionToken: z.string().min(1).max(128).optional(),
  displayName: z.string().trim().min(1).max(32).optional(),
});

export const roomCreateSchema = z.object({
  gameId: z.string().trim().min(1).max(64),
  maxPlayers: z.number().int().min(2).max(12).optional(),
  displayName: z.string().trim().min(1).max(32).optional(),
  settings: z.record(z.unknown()).optional(),
});

export const updateRoomSettingsSchema = z.object({
  roomId: z.string().min(1).max(64).optional(),
  settings: z.record(z.unknown()),
});

export const startGameSchema = z.object({
  roomId: z.string().min(1).max(64).optional(),
});

export const returnToLobbySchema = z.object({
  roomId: z.string().min(1).max(64).optional(),
});

export const roomJoinSchema = z.object({
  roomCode: z.string().trim().min(1).max(16),
  displayName: z.string().trim().min(1).max(32).optional(),
});

export const roomLeaveSchema = z.object({
  roomId: z.string().uuid().optional(),
});

export const roomReconnectSchema = z.object({
  roomCode: z.string().trim().min(1).max(16),
  reconnectToken: z.string().min(1).max(128),
});

export const clientPingSchema = z.object({
  clientTime: z.number().optional(),
});

export const gameMoveSchema = z
  .object({
    roomId: z.string().min(1).max(64),
    position: z.number().int().min(0).max(8).optional(),
    column: z.number().int().min(0).max(6).optional(),
    from: z.number().int().min(0).max(63).optional(),
    to: z.number().int().min(0).max(63).optional(),
    edge: z
      .object({
        type: z.enum(["h", "v"]),
        row: z.number().int().min(0),
        col: z.number().int().min(0),
      })
      .optional(),
    shot: z
      .object({
        dx: z.number(),
        dy: z.number(),
        power: z.number().min(0).max(1),
      })
      .optional(),
    row: z.number().int().min(0).max(8).optional(),
    col: z.number().int().min(0).max(8).optional(),
    orientation: z.enum(["h", "v"]).optional(),
    action: z
      .discriminatedUnion("type", [
        z.object({
          type: z.literal("MOVE_PAWN"),
          row: z.number().int().min(0).max(8),
          col: z.number().int().min(0).max(8),
        }),
        z.object({
          type: z.literal("PLACE_WALL"),
          row: z.number().int().min(0).max(7),
          col: z.number().int().min(0).max(7),
          orientation: z.enum(["h", "v"]),
        }),
        z.object({
          type: z.literal("PLAY_CARD"),
          cardId: z.string().min(1).max(64),
          chosenColor: z.enum(["red", "yellow", "green", "blue"]).optional(),
        }),
        z.object({ type: z.literal("DRAW_CARD") }),
        z.object({ type: z.literal("PASS_TURN") }),
        z.object({ type: z.literal("ACCEPT_DRAW_PENALTY") }),
        z.object({
          type: z.literal("CHOOSE_WILD_COLOR"),
          color: z.enum(["red", "yellow", "green", "blue"]),
        }),
        z.object({
          type: z.literal("CHOOSE_SWAP_TARGET"),
          targetPlayerId: z.string().min(1).max(128),
        }),
        z.object({
          type: z.literal("CHOOSE_ZERO_DIRECTION"),
          direction: z.union([z.literal(1), z.literal(-1)]),
        }),
        z.object({ type: z.literal("DRAW_ROULETTE_CARD") }),
        z.object({ type: z.literal("CALL_UNO") }),
        z.object({
          type: z.literal("CATCH_UNO"),
          targetPlayerId: z.string().min(1).max(128),
        }),
      ])
      .optional(),
  })
  .refine(
    (data) =>
      data.position !== undefined ||
      data.column !== undefined ||
      (data.from !== undefined && data.to !== undefined) ||
      data.edge !== undefined ||
      data.shot !== undefined ||
      data.action !== undefined ||
      (data.row !== undefined && data.col !== undefined),
    {
      message: "Either position, column, (from and to), edge, shot, action, or (row and col) must be provided",
    }
  );

export const gameShotSchema = z.object({
  roomId: z.string().min(1).max(64),
  aim: z.object({
    x: z.number(),
    y: z.number(),
  }),
  power: z.number().min(0).max(1),
  seq: z.number().int().optional(),
});

export const sendReactionSchema = z.object({
  roomCode: z.string().trim().min(1).max(16).optional(),
  reaction: z.enum(["fire", "laugh", "shock", "clap", "skull", "zap"]),
});

export const gameRematchSchema = z.object({
  roomId: z.string().min(1).max(64),
});

export const gameInputSchema = z.object({
  roomId: z.string().min(1).max(64),
  input: z.string().min(1).max(64),
  data: z.unknown().optional(),
});

export const gameEventSchema = z.object({
  roomId: z.string().min(1).max(64),
  event: z.string().min(1).max(64),
  data: z.unknown().optional(),
});

const baseEnvelopeSchema = z.object({
  version: z.number().int(),
  type: z.enum([
    "session.identify",
    "room.create",
    "room.join",
    "room.leave",
    "room.reconnect",
    "room.update_settings",
    "update_room_settings",
    "room.start",
    "start_game",
    "room.return_to_lobby",
    "return_to_lobby",
    "ping",
    "game.move",
    "game.rematch",
    "game.input",
    "game.event",
    "game.shot",
    "send_reaction",
  ]),
  requestId: z.string().min(1).max(64),
  payload: z.unknown().default({}),
});

export type ValidatedClientMessage =
  | (ClientEnvelope<SessionIdentifyPayload> & { type: "session.identify" })
  | (ClientEnvelope<RoomCreatePayload> & { type: "room.create" })
  | (ClientEnvelope<RoomJoinPayload> & { type: "room.join" })
  | (ClientEnvelope<RoomLeavePayload> & { type: "room.leave" })
  | (ClientEnvelope<RoomReconnectPayload> & { type: "room.reconnect" })
  | (ClientEnvelope<UpdateRoomSettingsPayload> & {
      type: "room.update_settings" | "update_room_settings";
    })
  | (ClientEnvelope<StartGamePayload> & { type: "room.start" | "start_game" })
  | (ClientEnvelope<ReturnToLobbyPayload> & { type: "room.return_to_lobby" | "return_to_lobby" })
  | (ClientEnvelope<ClientPingPayload> & { type: "ping" })
  | (ClientEnvelope<GameMovePayload> & { type: "game.move" })
  | (ClientEnvelope<GameRematchPayload> & { type: "game.rematch" })
  | (ClientEnvelope<GameInputPayload> & { type: "game.input" })
  | (ClientEnvelope<GameEventPayload> & { type: "game.event" })
  | (ClientEnvelope<GameShotPayload> & { type: "game.shot" })
  | (ClientEnvelope<SendReactionPayload> & { type: "send_reaction" });

export type ParseResult =
  | { success: true; message: ValidatedClientMessage }
  | { success: false; code: ErrorCode; error: string; requestId?: string };

export function parseClientMessage(
  raw: string | Buffer | ArrayBuffer | Buffer[]
): ParseResult {
  if (!isPayloadWithinLimit(raw, MAX_PAYLOAD_BYTES)) {
    return {
      success: false,
      code: "MESSAGE_TOO_LARGE",
      error: `Message exceeds maximum allowed size of ${MAX_PAYLOAD_BYTES} bytes`,
    };
  }

  let text: string;
  if (typeof raw === "string") {
    text = raw;
  } else if (Buffer.isBuffer(raw)) {
    text = raw.toString("utf8");
  } else if (Array.isArray(raw)) {
    text = Buffer.concat(raw).toString("utf8");
  } else if (raw instanceof ArrayBuffer) {
    text = Buffer.from(raw).toString("utf8");
  } else {
    return {
      success: false,
      code: "MALFORMED_JSON",
      error: "Unsupported raw payload data format",
    };
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(text);
  } catch {
    return {
      success: false,
      code: "MALFORMED_JSON",
      error: "Malformed JSON payload",
    };
  }

  if (typeof parsedJson !== "object" || parsedJson === null) {
    return {
      success: false,
      code: "INVALID_MESSAGE",
      error: "Message must be an object",
    };
  }

  const rawObj = parsedJson as Record<string, unknown>;
  const requestId = typeof rawObj.requestId === "string" ? rawObj.requestId : undefined;

  const envelopeResult = baseEnvelopeSchema.safeParse(parsedJson);
  if (!envelopeResult.success) {
    if (rawObj.version !== undefined && rawObj.version !== PROTOCOL_VERSION) {
      return {
        success: false,
        code: "INVALID_VERSION",
        error: `Unsupported protocol version ${rawObj.version}. Supported version: ${PROTOCOL_VERSION}`,
        requestId,
      };
    }
    return {
      success: false,
      code: "INVALID_MESSAGE",
      error: envelopeResult.error.issues[0]?.message ?? "Invalid message envelope",
      requestId,
    };
  }

  const envelope = envelopeResult.data;
  if (envelope.version !== PROTOCOL_VERSION) {
    return {
      success: false,
      code: "INVALID_VERSION",
      error: `Unsupported protocol version ${envelope.version}. Expected ${PROTOCOL_VERSION}`,
      requestId: envelope.requestId,
    };
  }

  const payload = envelope.payload ?? {};

  switch (envelope.type) {
    case "session.identify": {
      const res = sessionIdentifySchema.safeParse(payload);
      if (!res.success) {
        return {
          success: false,
          code: "INVALID_MESSAGE",
          error: res.error.issues[0]?.message ?? "Invalid identify payload",
          requestId: envelope.requestId,
        };
      }
      return {
        success: true,
        message: {
          version: PROTOCOL_VERSION,
          type: "session.identify",
          requestId: envelope.requestId,
          payload: res.data,
        },
      };
    }

    case "room.create": {
      const res = roomCreateSchema.safeParse(payload);
      if (!res.success) {
        return {
          success: false,
          code: "INVALID_MESSAGE",
          error: res.error.issues[0]?.message ?? "Invalid room.create payload",
          requestId: envelope.requestId,
        };
      }
      return {
        success: true,
        message: {
          version: PROTOCOL_VERSION,
          type: "room.create",
          requestId: envelope.requestId,
          payload: res.data,
        },
      };
    }

    case "room.join": {
      const res = roomJoinSchema.safeParse(payload);
      if (!res.success) {
        return {
          success: false,
          code: "INVALID_MESSAGE",
          error: res.error.issues[0]?.message ?? "Invalid room.join payload",
          requestId: envelope.requestId,
        };
      }
      return {
        success: true,
        message: {
          version: PROTOCOL_VERSION,
          type: "room.join",
          requestId: envelope.requestId,
          payload: res.data,
        },
      };
    }

    case "room.leave": {
      const res = roomLeaveSchema.safeParse(payload);
      if (!res.success) {
        return {
          success: false,
          code: "INVALID_MESSAGE",
          error: res.error.issues[0]?.message ?? "Invalid room.leave payload",
          requestId: envelope.requestId,
        };
      }
      return {
        success: true,
        message: {
          version: PROTOCOL_VERSION,
          type: "room.leave",
          requestId: envelope.requestId,
          payload: res.data,
        },
      };
    }

    case "room.reconnect": {
      const res = roomReconnectSchema.safeParse(payload);
      if (!res.success) {
        return {
          success: false,
          code: "INVALID_MESSAGE",
          error: res.error.issues[0]?.message ?? "Invalid room.reconnect payload",
          requestId: envelope.requestId,
        };
      }
      return {
        success: true,
        message: {
          version: PROTOCOL_VERSION,
          type: "room.reconnect",
          requestId: envelope.requestId,
          payload: res.data,
        },
      };
    }

    case "room.update_settings":
    case "update_room_settings": {
      const res = updateRoomSettingsSchema.safeParse(payload);
      if (!res.success) {
        return {
          success: false,
          code: "INVALID_MESSAGE",
          error: res.error.issues[0]?.message ?? "Invalid update_room_settings payload",
          requestId: envelope.requestId,
        };
      }
      return {
        success: true,
        message: {
          version: PROTOCOL_VERSION,
          type: envelope.type,
          requestId: envelope.requestId,
          payload: res.data,
        },
      };
    }

    case "room.start":
    case "start_game": {
      const res = startGameSchema.safeParse(payload);
      if (!res.success) {
        return {
          success: false,
          code: "INVALID_MESSAGE",
          error: res.error.issues[0]?.message ?? "Invalid start_game payload",
          requestId: envelope.requestId,
        };
      }
      return {
        success: true,
        message: {
          version: PROTOCOL_VERSION,
          type: envelope.type,
          requestId: envelope.requestId,
          payload: res.data,
        },
      };
    }

    case "room.return_to_lobby":
    case "return_to_lobby": {
      const res = returnToLobbySchema.safeParse(payload);
      if (!res.success) {
        return {
          success: false,
          code: "INVALID_MESSAGE",
          error: res.error.issues[0]?.message ?? "Invalid return_to_lobby payload",
          requestId: envelope.requestId,
        };
      }
      return {
        success: true,
        message: {
          version: PROTOCOL_VERSION,
          type: envelope.type,
          requestId: envelope.requestId,
          payload: res.data,
        },
      };
    }

    case "ping": {
      const res = clientPingSchema.safeParse(payload);
      if (!res.success) {
        return {
          success: false,
          code: "INVALID_MESSAGE",
          error: res.error.issues[0]?.message ?? "Invalid ping payload",
          requestId: envelope.requestId,
        };
      }
      return {
        success: true,
        message: {
          version: PROTOCOL_VERSION,
          type: "ping",
          requestId: envelope.requestId,
          payload: res.data,
        },
      };
    }

    case "game.move": {
      const res = gameMoveSchema.safeParse(payload);
      if (!res.success) {
        return {
          success: false,
          code: "INVALID_MESSAGE",
          error: res.error.issues[0]?.message ?? "Invalid game.move payload",
          requestId: envelope.requestId,
        };
      }
      return {
        success: true,
        message: {
          version: PROTOCOL_VERSION,
          type: "game.move",
          requestId: envelope.requestId,
          payload: res.data,
        },
      };
    }

    case "game.rematch": {
      const res = gameRematchSchema.safeParse(payload);
      if (!res.success) {
        return {
          success: false,
          code: "INVALID_MESSAGE",
          error: res.error.issues[0]?.message ?? "Invalid game.rematch payload",
          requestId: envelope.requestId,
        };
      }
      return {
        success: true,
        message: {
          version: PROTOCOL_VERSION,
          type: "game.rematch",
          requestId: envelope.requestId,
          payload: res.data,
        },
      };
    }

    case "game.input": {
      const res = gameInputSchema.safeParse(payload);
      if (!res.success) {
        return {
          success: false,
          code: "INVALID_MESSAGE",
          error: res.error.issues[0]?.message ?? "Invalid game.input payload",
          requestId: envelope.requestId,
        };
      }
      return {
        success: true,
        message: {
          version: PROTOCOL_VERSION,
          type: "game.input",
          requestId: envelope.requestId,
          payload: res.data,
        },
      };
    }

    case "game.event": {
      const res = gameEventSchema.safeParse(payload);
      if (!res.success) {
        return {
          success: false,
          code: "INVALID_MESSAGE",
          error: res.error.issues[0]?.message ?? "Invalid game.event payload",
          requestId: envelope.requestId,
        };
      }
      return {
        success: true,
        message: {
          version: PROTOCOL_VERSION,
          type: "game.event",
          requestId: envelope.requestId,
          payload: res.data,
        },
      };
    }

    case "game.shot": {
      const res = gameShotSchema.safeParse(payload);
      if (!res.success) {
        return {
          success: false,
          code: "INVALID_MESSAGE",
          error: res.error.issues[0]?.message ?? "Invalid game.shot payload",
          requestId: envelope.requestId,
        };
      }
      return {
        success: true,
        message: {
          version: PROTOCOL_VERSION,
          type: "game.shot",
          requestId: envelope.requestId,
          payload: res.data,
        },
      };
    }

    case "send_reaction": {
      const res = sendReactionSchema.safeParse(payload);
      if (!res.success) {
        return {
          success: false,
          code: "INVALID_MESSAGE",
          error: res.error.issues[0]?.message ?? "Invalid send_reaction payload",
          requestId: envelope.requestId,
        };
      }
      return {
        success: true,
        message: {
          version: PROTOCOL_VERSION,
          type: "send_reaction",
          requestId: envelope.requestId,
          payload: res.data,
        },
      };
    }
  }
}
