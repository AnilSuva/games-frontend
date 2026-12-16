import test from "node:test";
import assert from "node:assert/strict";
import {
  acquireWakeLock,
  isWakeLockActive,
  isWakeLockSupported,
  releaseWakeLock,
} from "../src/platform/wakelock/wakeLockManager.ts";

function installMockNavigator(wakeLockImpl) {
  const prevDesc = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  Object.defineProperty(globalThis, "navigator", {
    value: wakeLockImpl ? { wakeLock: wakeLockImpl } : {},
    configurable: true,
    writable: true,
  });

  return () => {
    if (prevDesc) {
      Object.defineProperty(globalThis, "navigator", prevDesc);
    } else {
      delete globalThis.navigator;
    }
  };
}

function createMockSentinel() {
  const listeners = new Map();
  let releaseCalls = 0;
  let released = false;

  const sentinel = {
    type: "screen",
    get released() {
      return released;
    },
    get releaseCalls() {
      return releaseCalls;
    },
    async release() {
      releaseCalls += 1;
      if (released) return;
      released = true;
      const set = listeners.get("release");
      if (set) {
        for (const fn of [...set]) {
          fn();
        }
      }
    },
    emitBrowserRevoke() {
      if (released) return;
      released = true;
      const set = listeners.get("release");
      if (set) {
        for (const fn of [...set]) {
          fn();
        }
      }
    },
    addEventListener(type, fn) {
      let set = listeners.get(type);
      if (!set) {
        set = new Set();
        listeners.set(type, set);
      }
      set.add(fn);
    },
    removeEventListener(type, fn) {
      listeners.get(type)?.delete(fn);
    },
  };

  return sentinel;
}

test("WakeLockManager: degrades cleanly when navigator.wakeLock is unavailable", async (t) => {
  const restore = installMockNavigator(undefined);
  t.after(async () => {
    await releaseWakeLock();
    restore();
  });

  assert.equal(isWakeLockSupported(), false);
  assert.equal(isWakeLockActive(), false);
  assert.equal(await acquireWakeLock(), false);
  assert.equal(isWakeLockActive(), false);
  await releaseWakeLock();
});

test("WakeLockManager: acquires sentinel, skips duplicates while active, and releases cleanly", async (t) => {
  const sentinels = [];
  let requestCalls = 0;

  const restore = installMockNavigator({
    async request(type) {
      assert.equal(type, "screen");
      requestCalls += 1;
      const sentinel = createMockSentinel();
      sentinels.push(sentinel);
      return sentinel;
    },
  });

  t.after(async () => {
    await releaseWakeLock();
    restore();
  });

  assert.equal(isWakeLockSupported(), true);
  assert.equal(await acquireWakeLock(), true);
  assert.equal(isWakeLockActive(), true);
  assert.equal(requestCalls, 1);

  // Duplicate acquire skips redundant navigator.wakeLock.request calls
  assert.equal(await acquireWakeLock(), true);
  assert.equal(requestCalls, 1);

  await releaseWakeLock();
  assert.equal(isWakeLockActive(), false);
  assert.equal(sentinels[0].releaseCalls, 1);
});

test("WakeLockManager: handles rejected request('screen') promises cleanly without throwing", async (t) => {
  const restore = installMockNavigator({
    async request() {
      throw new Error("Battery saver active");
    },
  });

  t.after(async () => {
    await releaseWakeLock();
    restore();
  });

  assert.equal(isWakeLockSupported(), true);
  assert.equal(await acquireWakeLock(), false);
  assert.equal(isWakeLockActive(), false);
});

test("WakeLockManager: immediately releases late-arriving sentinel if releaseWakeLock ran mid-flight", async (t) => {
  let resolveRequest;
  const lateSentinel = createMockSentinel();

  const restore = installMockNavigator({
    request() {
      return new Promise((resolve) => {
        resolveRequest = resolve;
      });
    },
  });

  t.after(async () => {
    await releaseWakeLock();
    restore();
  });

  const pendingAcquire = acquireWakeLock();
  await releaseWakeLock();

  resolveRequest(lateSentinel);
  const acquired = await pendingAcquire;

  assert.equal(acquired, false);
  assert.equal(isWakeLockActive(), false);
  assert.equal(lateSentinel.releaseCalls, 1);
});

test("WakeLockManager: clears active state when sentinel fires 'release' so re-acquire works", async (t) => {
  const sentinels = [];
  const restore = installMockNavigator({
    async request() {
      const s = createMockSentinel();
      sentinels.push(s);
      return s;
    },
  });

  t.after(async () => {
    await releaseWakeLock();
    restore();
  });

  assert.equal(await acquireWakeLock(), true);
  assert.equal(isWakeLockActive(), true);

  sentinels[0].emitBrowserRevoke();
  assert.equal(isWakeLockActive(), false);

  assert.equal(await acquireWakeLock(), true);
  assert.equal(sentinels.length, 2);
  assert.equal(isWakeLockActive(), true);
});
