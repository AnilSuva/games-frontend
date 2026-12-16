import test from "node:test";
import assert from "node:assert/strict";
import {
  buildRoomInviteUrl,
  clearRoomCodeFromCurrentUrl,
  normalizeRoomCode,
  readRoomCodeFromCurrentUrl,
  readRoomCodeFromSearch,
  shareOrCopyInviteLink,
} from "../src/platform/multiplayer/inviteLink.ts";

// ---- normalizeRoomCode ----

test("normalizeRoomCode trims, uppercases, and strips non-alphanumerics", () => {
  assert.equal(normalizeRoomCode("abc234"), "ABC234");
  assert.equal(normalizeRoomCode("  a-b c2 3 4  "), "ABC234");
});

test("normalizeRoomCode accepts 4 and 10 char codes", () => {
  assert.equal(normalizeRoomCode("abcd"), "ABCD");
  assert.equal(normalizeRoomCode("abcdefghij"), "ABCDEFGHIJ");
});

test("normalizeRoomCode rejects null, undefined, empty, too-short, and too-long", () => {
  assert.equal(normalizeRoomCode(null), null);
  assert.equal(normalizeRoomCode(undefined), null);
  assert.equal(normalizeRoomCode(""), null);
  assert.equal(normalizeRoomCode("abc"), null); // 3 chars
  assert.equal(normalizeRoomCode("abcdefghijk"), null); // 11 chars
});

// ---- buildRoomInviteUrl ----

test("buildRoomInviteUrl produces exact production invite URL", () => {
  assert.equal(
    buildRoomInviteUrl("uno-no-mercy", "abc234"),
    "https://games.anilsuva.com/games/uno-no-mercy?room=ABC234",
  );
});

test("buildRoomInviteUrl strips trailing slashes from origin", () => {
  assert.equal(
    buildRoomInviteUrl("uno-no-mercy", "abc234", "https://games.anilsuva.com/"),
    "https://games.anilsuva.com/games/uno-no-mercy?room=ABC234",
  );
  assert.equal(
    buildRoomInviteUrl("uno-no-mercy", "abc234", "https://example.com///"),
    "https://example.com/games/uno-no-mercy?room=ABC234",
  );
});

// ---- readRoomCodeFromSearch ----

test("readRoomCodeFromSearch extracts room param", () => {
  assert.equal(readRoomCodeFromSearch("?room=abc234"), "ABC234");
});

test("readRoomCodeFromSearch handles extra params", () => {
  assert.equal(readRoomCodeFromSearch("?foo=1&room=xy1234"), "XY1234");
});

test("readRoomCodeFromSearch returns null when room missing", () => {
  assert.equal(readRoomCodeFromSearch("?foo=1"), null);
  assert.equal(readRoomCodeFromSearch(""), null);
});

// ---- readRoomCodeFromCurrentUrl ----

test("readRoomCodeFromCurrentUrl reads from mocked window.location.search", () => {
  const prevWindow = globalThis.window;
  globalThis.window = { location: { search: "?room=abc234" } };
  try {
    assert.equal(readRoomCodeFromCurrentUrl(), "ABC234");
  } finally {
    globalThis.window = prevWindow;
  }
});

test("readRoomCodeFromCurrentUrl returns null when window is undefined", () => {
  const prevWindow = globalThis.window;
  globalThis.window = undefined;
  try {
    assert.equal(readRoomCodeFromCurrentUrl(), null);
  } finally {
    globalThis.window = prevWindow;
  }
});

// ---- clearRoomCodeFromCurrentUrl ----

test("clearRoomCodeFromCurrentUrl removes only room param via replaceState", () => {
  const calls = [];
  const prevWindow = globalThis.window;
  globalThis.window = {
    location: {
      pathname: "/games/uno-no-mercy",
      search: "?foo=1&room=abc234&bar=2",
      hash: "#section",
    },
    history: {
      replaceState: (...args) => {
        calls.push(args);
      },
    },
  };
  try {
    clearRoomCodeFromCurrentUrl();
    assert.equal(calls.length, 1);
    assert.equal(calls[0][2], "/games/uno-no-mercy?foo=1&bar=2#section");
  } finally {
    globalThis.window = prevWindow;
  }
});

test("clearRoomCodeFromCurrentUrl is a no-op when window is undefined", () => {
  const prevWindow = globalThis.window;
  globalThis.window = undefined;
  try {
    assert.doesNotThrow(() => clearRoomCodeFromCurrentUrl());
  } finally {
    globalThis.window = prevWindow;
  }
});

test("clearRoomCodeFromCurrentUrl is a no-op when replaceState is unavailable", () => {
  const prevWindow = globalThis.window;
  globalThis.window = {
    location: { search: "?room=abc234" },
    history: {},
  };
  try {
    assert.doesNotThrow(() => clearRoomCodeFromCurrentUrl());
  } finally {
    globalThis.window = prevWindow;
  }
});

// ---- shareOrCopyInviteLink ----

function withEnv(win, nav, fn) {
  const prevWindow = globalThis.window;
  const prevDesc = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  globalThis.window = win;
  Object.defineProperty(globalThis, "navigator", {
    value: nav,
    configurable: true,
    writable: true,
  });
  try {
    return fn();
  } finally {
    globalThis.window = prevWindow;
    if (prevDesc) {
      Object.defineProperty(globalThis, "navigator", prevDesc);
    } else {
      delete globalThis.navigator;
    }
  }
}

test("shareOrCopyInviteLink returns shared when navigator.share resolves", async () => {
  let shareCalled = false;
  const result = await withEnv(
    { location: { origin: "https://games.anilsuva.com" } },
    {
      share: async () => {
        shareCalled = true;
      },
    },
    async () =>
      shareOrCopyInviteLink({
        gameTitle: "Uno No Mercy",
        gameId: "uno-no-mercy",
        roomCode: "abc234",
      }),
  );
  assert.equal(shareCalled, true);
  assert.equal(result, "shared");
});

test("shareOrCopyInviteLink returns cancelled on AbortError and does not call clipboard", async () => {
  let clipboardCalled = false;
  const result = await withEnv(
    { location: { origin: "https://games.anilsuva.com" } },
    {
      share: async () => {
        const err = new Error("User aborted");
        err.name = "AbortError";
        throw err;
      },
      clipboard: {
        writeText: async () => {
          clipboardCalled = true;
        },
      },
    },
    async () =>
      shareOrCopyInviteLink({
        gameTitle: "Uno No Mercy",
        gameId: "uno-no-mercy",
        roomCode: "abc234",
      }),
  );
  assert.equal(result, "cancelled");
  assert.equal(clipboardCalled, false);
});

test("shareOrCopyInviteLink falls back to clipboard and returns copied when share is unavailable", async () => {
  let clipboardCalled = false;
  const result = await withEnv(
    { location: { origin: "https://games.anilsuva.com" } },
    {
      clipboard: {
        writeText: async (text) => {
          clipboardCalled = true;
          assert.equal(text, "https://games.anilsuva.com/games/uno-no-mercy?room=ABC234");
        },
      },
    },
    async () =>
      shareOrCopyInviteLink({
        gameTitle: "Uno No Mercy",
        gameId: "uno-no-mercy",
        roomCode: "abc234",
      }),
  );
  assert.equal(clipboardCalled, true);
  assert.equal(result, "copied");
});

test("shareOrCopyInviteLink safely returns failed when neither API exists (SSR)", async () => {
  const result = await withEnv(undefined, undefined, async () =>
    shareOrCopyInviteLink({
      gameTitle: "Uno No Mercy",
      gameId: "uno-no-mercy",
      roomCode: "abc234",
    }),
  );
  assert.equal(result, "failed");
});
