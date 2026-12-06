import test from "node:test";
import assert from "node:assert/strict";
import {
  enterFullscreen,
  enterFullscreenIfAllowed,
  exitFullscreen,
  getWasManuallyExited,
  isCurrentlyFullscreen,
  isFullscreenSupported,
  resetManualFullscreenExit,
  syncFullscreenChangeExit,
  toggleFullscreen,
} from "../src/platform/fullscreen/fullscreenManager.ts";

function installMockDocument(mockDoc) {
  const previousDescriptor = Object.getOwnPropertyDescriptor(globalThis, "document");
  Object.defineProperty(globalThis, "document", {
    value: mockDoc,
    configurable: true,
    writable: true,
  });

  return () => {
    if (previousDescriptor) {
      Object.defineProperty(globalThis, "document", previousDescriptor);
    } else {
      delete globalThis.document;
    }
  };
}

test("FullscreenManager: SSR / missing document degrades to safe no-op without throwing", async (t) => {
  const restore = installMockDocument(undefined);
  t.after(() => {
    restore();
    resetManualFullscreenExit();
  });

  resetManualFullscreenExit();
  assert.equal(isFullscreenSupported(), false);
  assert.equal(isCurrentlyFullscreen(), false);
  assert.equal(await enterFullscreen(), false);
  assert.equal(await exitFullscreen(), false);
  assert.equal(await toggleFullscreen(), false);
});

test("FullscreenManager: iOS Safari / restricted environment returns false cleanly", async (t) => {
  const mockDoc = {
    fullscreenEnabled: false,
    documentElement: {},
    fullscreenElement: null,
  };
  const restore = installMockDocument(mockDoc);
  t.after(() => {
    restore();
    resetManualFullscreenExit();
  });

  resetManualFullscreenExit();
  assert.equal(isFullscreenSupported(), false);
  assert.equal(isCurrentlyFullscreen(), false);
  assert.equal(await enterFullscreen(), false);
  assert.equal(await exitFullscreen(), false);
});

test("FullscreenManager: invokes requestFullscreen({ navigationUI: 'hide' }) and falls back if options throw", async (t) => {
  const calls = [];
  const docEl = {
    requestFullscreen(options) {
      calls.push(options);
      if (options !== undefined) {
        throw new TypeError("Unsupported FullscreenOptions");
      }
      mockDoc.fullscreenElement = docEl;
      return Promise.resolve();
    },
  };
  const mockDoc = {
    fullscreenEnabled: true,
    fullscreenElement: null,
    documentElement: docEl,
    exitFullscreen() {
      mockDoc.fullscreenElement = null;
      return Promise.resolve();
    },
  };
  const restore = installMockDocument(mockDoc);
  t.after(() => {
    restore();
    resetManualFullscreenExit();
  });

  resetManualFullscreenExit();
  assert.equal(isFullscreenSupported(), true);

  // Fallback path when options object throws synchronously
  assert.equal(await enterFullscreen(), true);
  assert.deepEqual(calls, [{ navigationUI: "hide" }, undefined]);
  assert.equal(isCurrentlyFullscreen(), true);

  // Direct options path when supported
  calls.length = 0;
  mockDoc.fullscreenElement = null;
  docEl.requestFullscreen = (options) => {
    calls.push(options);
    mockDoc.fullscreenElement = docEl;
    return Promise.resolve();
  };
  assert.equal(await enterFullscreen(), true);
  assert.deepEqual(calls, [{ navigationUI: "hide" }]);
});

test("FullscreenManager: supports webkit fallback and catches rejected promises safely", async (t) => {
  let webkitCalls = 0;
  const docEl = {
    webkitRequestFullscreen() {
      webkitCalls += 1;
      mockDoc.webkitFullscreenElement = docEl;
      return Promise.resolve();
    },
  };
  const mockDoc = {
    webkitFullscreenEnabled: true,
    webkitFullscreenElement: null,
    documentElement: docEl,
    webkitExitFullscreen() {
      mockDoc.webkitFullscreenElement = null;
      return Promise.resolve();
    },
  };
  const restore = installMockDocument(mockDoc);
  t.after(() => {
    restore();
    resetManualFullscreenExit();
  });

  resetManualFullscreenExit();
  assert.equal(isFullscreenSupported(), true);
  assert.equal(await enterFullscreen(), true);
  assert.equal(webkitCalls, 1);
  assert.equal(isCurrentlyFullscreen(), true);
  assert.equal(await exitFullscreen(), true);
  assert.equal(isCurrentlyFullscreen(), false);

  // Permission-denied Promise rejection must return false instead of throwing
  docEl.requestFullscreen = () => Promise.reject(new Error("Permissions check failed"));
  assert.equal(await enterFullscreen(), false);
});

test("FullscreenManager: wasManuallyExited blocks auto re-entry and resets cleanly on new game launch", async (t) => {
  let enterCount = 0;
  const docEl = {
    requestFullscreen() {
      enterCount += 1;
      mockDoc.fullscreenElement = docEl;
      return Promise.resolve();
    },
  };
  const mockDoc = {
    fullscreenEnabled: true,
    fullscreenElement: null,
    documentElement: docEl,
    exitFullscreen() {
      mockDoc.fullscreenElement = null;
      return Promise.resolve();
    },
  };
  const restore = installMockDocument(mockDoc);
  t.after(() => {
    restore();
    resetManualFullscreenExit();
  });

  resetManualFullscreenExit();
  assert.equal(getWasManuallyExited(), false);

  // Enter fullscreen, then user clicks Exit -> blocks subsequent auto triggers
  assert.equal(await enterFullscreenIfAllowed(), true);
  assert.equal(enterCount, 1);
  assert.equal(await exitFullscreen(), true);
  assert.equal(getWasManuallyExited(), true);

  assert.equal(await enterFullscreenIfAllowed(), false);
  assert.equal(enterCount, 1);

  // Launching a new game resets manual-exit flag and re-allows entry
  resetManualFullscreenExit();
  assert.equal(getWasManuallyExited(), false);
  assert.equal(await enterFullscreenIfAllowed(), true);
  assert.equal(enterCount, 2);

  // System Esc / swipe exit (syncFullscreenChangeExit) also records manual exit
  mockDoc.fullscreenElement = null;
  assert.equal(syncFullscreenChangeExit(true), false);
  assert.equal(getWasManuallyExited(), true);
  assert.equal(await enterFullscreenIfAllowed(), false);
  assert.equal(enterCount, 2);

  // Explicit toggle back in resets flag and enters
  assert.equal(await toggleFullscreen(), true);
  assert.equal(getWasManuallyExited(), false);
  assert.equal(enterCount, 3);

  // Programmatic exit on navigating back to catalog preserves non-refusal state
  assert.equal(await exitFullscreen({ manual: false }), true);
  assert.equal(syncFullscreenChangeExit(true), false);
  assert.equal(getWasManuallyExited(), false);
});
