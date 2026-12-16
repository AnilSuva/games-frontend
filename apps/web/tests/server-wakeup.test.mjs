import test from "node:test";
import assert from "node:assert/strict";
import {
  deriveHealthUrlFromWsUrl,
  warmUpMultiplayerServer,
  getServerWarmupStatus,
  getServerSnapshot,
  subscribeServerWarmup,
  resetServerWarmupForTests,
} from "../src/platform/multiplayer/serverWakeup.ts";

// ─── deriveHealthUrlFromWsUrl ────────────────────────────────────────────────

test("deriveHealthUrlFromWsUrl converts ws://localhost:3001/ws to http health", () => {
  assert.equal(deriveHealthUrlFromWsUrl("ws://localhost:3001/ws"), "http://localhost:3001/health");
});

test("deriveHealthUrlFromWsUrl converts wss render url to https health", () => {
  assert.equal(
    deriveHealthUrlFromWsUrl("wss://games-backend-dwqw.onrender.com/ws"),
    "https://games-backend-dwqw.onrender.com/health",
  );
});

test("deriveHealthUrlFromWsUrl strips trailing slash", () => {
  assert.equal(deriveHealthUrlFromWsUrl("ws://localhost:3001/ws/"), "http://localhost:3001/health");
});

test("deriveHealthUrlFromWsUrl handles missing /ws path", () => {
  assert.equal(deriveHealthUrlFromWsUrl("ws://localhost:3001"), "http://localhost:3001/health");
});

test("deriveHealthUrlFromWsUrl returns null for invalid input", () => {
  assert.equal(deriveHealthUrlFromWsUrl(null), null);
  assert.equal(deriveHealthUrlFromWsUrl(undefined), null);
  assert.equal(deriveHealthUrlFromWsUrl(""), null);
  assert.equal(deriveHealthUrlFromWsUrl("not-a-url"), null);
});

// ─── Referential-equality regression tests ───────────────────────────────────

test("getServerSnapshot returns a stable frozen reference", () => {
  resetServerWarmupForTests();
  const a = getServerSnapshot();
  const b = getServerSnapshot();
  assert.strictEqual(a, b);
  assert.ok(Object.is(a, b));
  // Frozen: mutations are ignored.
  const before = a.status;
  // eslint-disable-next-line no-extra-boolean-cast
  assert.equal(Object.isFrozen(a), true);
});

test("getServerWarmupStatus returns the same reference when state is unchanged", () => {
  resetServerWarmupForTests();
  const first = getServerWarmupStatus();
  const second = getServerWarmupStatus();
  assert.strictEqual(first, second);
  assert.ok(Object.is(first, second));
});

test("getServerWarmupStatus returns a new reference after a state transition", async () => {
  const prevWindow = globalThis.window;
  const prevFetch = globalThis.fetch;
  globalThis.window = {};
  globalThis.fetch = async () => new Response("ok", { status: 200 });
  resetServerWarmupForTests();
  try {
    const before = getServerWarmupStatus();
    await warmUpMultiplayerServer();
    const after = getServerWarmupStatus();
    assert.notStrictEqual(before, after);
    assert.ok(!Object.is(before, after));
    // Consecutive reads after the transition are stable again.
    const again = getServerWarmupStatus();
    assert.strictEqual(after, again);
    assert.ok(Object.is(after, again));
  } finally {
    globalThis.window = prevWindow;
    globalThis.fetch = prevFetch;
    resetServerWarmupForTests();
  }
});

// ─── fetch-backed warm-up tests ──────────────────────────────────────────────

// Sets up a browser-like global (window + a controllable fetch) for the
// duration of `fn`, then restores the previous globals.
async function withBrowserLike(fetchImpl, fn) {
  const prevWindow = globalThis.window;
  const prevFetch = globalThis.fetch;
  globalThis.window = {};
  globalThis.fetch = fetchImpl;
  try {
    await fn();
  } finally {
    globalThis.window = prevWindow;
    globalThis.fetch = prevFetch;
    resetServerWarmupForTests();
  }
}

test("successful fetch transitions idle -> checking -> ready, dedups and cools down", async () => {
  await withBrowserLike(
    async () =>
      new Response(JSON.stringify({ status: "ok", service: "omniplay-server" }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    async () => {
      resetServerWarmupForTests();
      const transitions = [];
      const unsub = subscribeServerWarmup(() =>
        transitions.push(getServerWarmupStatus().status),
      );
      let fetchCalls = 0;
      const trackingFetch = async () => {
        fetchCalls++;
        return new Response(JSON.stringify({ status: "ok", service: "omniplay-server" }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      };
      globalThis.fetch = trackingFetch;

      try {
        assert.equal(getServerWarmupStatus().status, "idle");

        const p1 = warmUpMultiplayerServer();
        assert.equal(getServerWarmupStatus().status, "checking"); // set synchronously
        assert.equal(fetchCalls, 1);

        const p2 = warmUpMultiplayerServer();
        assert.equal(p2, p1); // deduplicated: same in-flight promise

        const result = await p1;
        assert.equal(result, true);
        assert.equal(getServerWarmupStatus().status, "ready");
        assert.equal(fetchCalls, 1);

        assert.ok(transitions.includes("checking"));
        assert.ok(transitions.includes("ready"));

        // Cooldown: ready within 60s -> returns true without re-fetching.
        const result2 = await warmUpMultiplayerServer();
        assert.equal(result2, true);
        assert.equal(fetchCalls, 1);
      } finally {
        unsub();
      }
    },
  );
});

test("slow response transitions through waking before ready", async () => {
  await withBrowserLike(
    async () => {
      await new Promise((r) => setTimeout(r, 100)); // exceed slow threshold
      return new Response(JSON.stringify({ status: "ok", service: "omniplay-server" }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    },
    async () => {
      resetServerWarmupForTests();
      const transitions = [];
      const unsub = subscribeServerWarmup(() =>
        transitions.push(getServerWarmupStatus().status),
      );
      try {
        const p = warmUpMultiplayerServer({ slowThresholdMs: 20, timeoutMs: 35000 });
        assert.equal(getServerWarmupStatus().status, "checking");

        // Wait past the 20ms slow threshold while fetch is still pending.
        await new Promise((r) => setTimeout(r, 50));
        assert.ok(transitions.includes("waking"));

        const result = await p;
        assert.equal(result, true);
        assert.equal(getServerWarmupStatus().status, "ready");
        assert.ok(transitions.includes("ready"));
      } finally {
        unsub();
      }
    },
  );
});

test("failed fetch transitions to unreachable without throwing", async () => {
  await withBrowserLike(
    async () => {
      throw new TypeError("failed to fetch");
    },
    async () => {
      resetServerWarmupForTests();
      const result = await warmUpMultiplayerServer();
      assert.equal(result, false);
      assert.equal(getServerWarmupStatus().status, "unreachable");
    },
  );
});

test("non-ok response transitions to unreachable without throwing", async () => {
  await withBrowserLike(
    async () => new Response("error", { status: 500, statusText: "Internal Server Error" }),
    async () => {
      resetServerWarmupForTests();
      const result = await warmUpMultiplayerServer();
      assert.equal(result, false);
      assert.equal(getServerWarmupStatus().status, "unreachable");
    },
  );
});

test("fetch timeout transitions to unreachable without throwing", async () => {
  const prevWindow = globalThis.window;
  const prevFetch = globalThis.fetch;
  globalThis.window = {};
  resetServerWarmupForTests();
  globalThis.fetch = async (_url, { signal } = {}) => {
    return new Promise((resolve, reject) => {
      const onAbort = () => reject(new DOMException("Aborted", "AbortError"));
      if (signal?.aborted) {
        onAbort();
        return;
      }
      signal?.addEventListener("abort", onAbort, { once: true });
      // Intentionally never resolves otherwise.
    });
  };
  try {
    const result = await warmUpMultiplayerServer({ timeoutMs: 50 });
    assert.equal(result, false);
    assert.equal(getServerWarmupStatus().status, "unreachable");
  } finally {
    globalThis.window = prevWindow;
    globalThis.fetch = prevFetch;
    resetServerWarmupForTests();
  }
});

test("warmUpMultiplayerServer is a no-op during SSR (no window)", async () => {
  const prevWindow = globalThis.window;
  globalThis.window = undefined;
  try {
    resetServerWarmupForTests();
    const result = await warmUpMultiplayerServer();
    assert.equal(result, false);
    assert.equal(getServerWarmupStatus().status, "idle");
  } finally {
    globalThis.window = prevWindow;
    resetServerWarmupForTests();
  }
});
