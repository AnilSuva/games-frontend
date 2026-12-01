import crypto from "node:crypto";
import { ROOM_CODE_ALPHABET, ROOM_CODE_LENGTH } from "../config/constants.js";

/**
 * Generates a cryptographically random, unguessable player ID.
 */
export function generatePlayerId(): string {
  return `ply_${crypto.randomUUID().replace(/-/g, "")}`;
}

/**
 * Generates a cryptographically secure session token.
 */
export function generateSessionToken(): string {
  return crypto.randomBytes(32).toString("hex");
}

/**
 * Generates a cryptographically secure single-use reconnect token.
 */
export function generateReconnectToken(): string {
  return crypto.randomBytes(32).toString("hex");
}

export interface RoomCodeOptions {
  length?: number;
  alphabet?: string;
}

/**
 * Generates a human-friendly room code using either the default alphanumeric
 * alphabet (6 chars) or a game-specific format (e.g. 4-digit numeric).
 */
export function generateRoomCode(
  isCodeTaken: (code: string) => boolean,
  options?: RoomCodeOptions
): string {
  const length = options?.length ?? ROOM_CODE_LENGTH;
  const alphabet = options?.alphabet ?? ROOM_CODE_ALPHABET;
  const maxAttempts = 1000;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    let code = "";
    for (let i = 0; i < length; i++) {
      const idx = crypto.randomInt(0, alphabet.length);
      code += alphabet[idx];
    }
    if (!isCodeTaken(code)) {
      return code;
    }
  }

  // Fallback: generate from the same alphabet (one char longer) so format constraints remain intact
  let fallback = "";
  for (let i = 0; i < length + 1; i++) {
    fallback += alphabet[crypto.randomInt(0, alphabet.length)];
  }
  return fallback;
}
