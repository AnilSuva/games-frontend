/**
 * Pure invite link and web share utility for OmniPlay.
 *
 * 100% SSR-safe: never crashes if `window` or `navigator` is undefined.
 * All browser access is guarded with `typeof` checks.
 */

const DEFAULT_PROD_ORIGIN = "https://games.anilsuva.com";

/**
 * Trims whitespace, uppercases, and strips non-alphanumeric characters.
 * Returns the cleaned string only when its length is 4 to 10 chars
 * (matching OmniPlay's 6-char room codes); otherwise returns null.
 */
export function normalizeRoomCode(
  raw: string | null | undefined,
): string | null {
  if (raw == null) {
    return null;
  }
  const cleaned = raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (cleaned.length >= 4 && cleaned.length <= 10) {
    return cleaned;
  }
  return null;
}

function getCurrentOrigin(): string {
  if (typeof window !== "undefined" && window.location?.origin) {
    return window.location.origin;
  }
  return DEFAULT_PROD_ORIGIN;
}

/**
 * Builds an invite URL: ${origin}/games/${gameId}?room=${code}
 * Strips trailing slashes from origin. Falls back to the default origin
 * (or window.location.origin) when no origin is supplied.
 */
export function buildRoomInviteUrl(
  gameId: string,
  roomCode: string,
  origin?: string,
): string {
  const cleanOrigin = (origin ?? getCurrentOrigin()).replace(/\/+$/, "");
  const code =
    normalizeRoomCode(roomCode) ?? roomCode.trim().toUpperCase();
  return `${cleanOrigin}/games/${encodeURIComponent(gameId)}?room=${encodeURIComponent(code)}`;
}

/**
 * Reads the "room" query param from a search string and normalizes it.
 * Returns null when the param is missing or invalid.
 */
export function readRoomCodeFromSearch(search: string): string | null {
  try {
    const params = new URLSearchParams(search);
    return normalizeRoomCode(params.get("room"));
  } catch {
    return null;
  }
}

/**
 * Reads the "room" query param from the current URL.
 * Returns null when `window` is undefined (SSR-safe).
 */
export function readRoomCodeFromCurrentUrl(): string | null {
  if (typeof window === "undefined") {
    return null;
  }
  return readRoomCodeFromSearch(window.location.search);
}

/**
 * Removes ONLY the "room" query parameter from the current URL via
 * `history.replaceState` without reloading the page, preserving other
 * query params and the hash. No-op when `window` is undefined or
 * `history.replaceState` is unavailable.
 */
export function clearRoomCodeFromCurrentUrl(): void {
  if (typeof window === "undefined") {
    return;
  }
  const { history, location } = window;
  if (!history?.replaceState) {
    return;
  }
  try {
    const params = new URLSearchParams(location.search);
    params.delete("room");
    const search = params.toString();
    const href = `${location.pathname}${search ? "?" + search : ""}${
      location.hash || ""
    }`;
    history.replaceState(null, "", href);
  } catch {
    // Ignore errors (e.g. sandboxed origins).
  }
}

export type ShareResult = "shared" | "copied" | "cancelled" | "failed";

/**
 * Shares the invite link via the native share sheet when available,
 * falling back to the clipboard. Never throws.
 *
 * - "shared"    : native share sheet completed
 * - "cancelled" : user dismissed the share sheet (no clipboard fallback)
 * - "copied"    : fell back to writing the URL to the clipboard
 * - "failed"    : neither API was available or succeeded
 */
export async function shareOrCopyInviteLink(options: {
  gameTitle: string;
  gameId: string;
  roomCode: string;
}): Promise<ShareResult> {
  const url = buildRoomInviteUrl(options.gameId, options.roomCode);
  const normalizedCode = normalizeRoomCode(options.roomCode);
  const text = `Join my ${options.gameTitle} room on OmniPlay! Code: ${
    normalizedCode ?? options.roomCode.trim().toUpperCase()
  }`;

  // Step A: Native Share Sheet
  if (
    typeof navigator !== "undefined" &&
    typeof navigator.share === "function"
  ) {
    try {
      await navigator.share({
        title: `${options.gameTitle} — OmniPlay`,
        text,
        url,
      });
      return "shared";
    } catch (error) {
      let name: string | undefined;
      if (error instanceof Error) {
        name = error.name;
      } else if (
        typeof error === "object" &&
        error !== null &&
        "name" in error
      ) {
        name = (error as { name?: string }).name;
      }
      if (name === "AbortError") {
        return "cancelled";
      }
      // Any other error falls through to the clipboard fallback.
    }
  }

  // Step B: Clipboard Fallback
  if (
    typeof navigator !== "undefined" &&
    typeof navigator.clipboard?.writeText === "function"
  ) {
    try {
      await navigator.clipboard.writeText(url);
      return "copied";
    } catch {
      return "failed";
    }
  }

  // Step C: Neither API succeeded
  return "failed";
}
