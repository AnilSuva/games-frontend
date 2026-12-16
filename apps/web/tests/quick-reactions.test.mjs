import test from "node:test";
import assert from "node:assert/strict";
import {
  REACTION_OPTIONS,
  registerReactionSession,
  clearReactionSession,
  pushIncomingReaction,
  triggerQuickReaction,
  getReactionSnapshot,
  getServerSnapshot,
  resetReactionStoreForTests,
} from "../src/platform/multiplayer/reactionStore.ts";

// Ensure a clean store before each test.
test.beforeEach(() => {
  resetReactionStoreForTests();
});

test.afterEach(() => {
  resetReactionStoreForTests();
});

test("REACTION_OPTIONS maps all 6 reaction IDs to emoji + label", () => {
  assert.equal(REACTION_OPTIONS.fire.emoji, "🔥");
  assert.equal(REACTION_OPTIONS.laugh.emoji, "😂");
  assert.equal(REACTION_OPTIONS.shock.emoji, "😱");
  assert.equal(REACTION_OPTIONS.clap.emoji, "👏");
  assert.equal(REACTION_OPTIONS.skull.emoji, "💀");
  assert.equal(REACTION_OPTIONS.zap.emoji, "⚡");
  assert.equal(Object.keys(REACTION_OPTIONS).length, 6);
});

// ─── Referential-equality regression tests ───────────────────────────────────

test("getServerSnapshot returns a stable frozen reference", () => {
  resetReactionStoreForTests();
  const a = getServerSnapshot();
  const b = getServerSnapshot();
  assert.strictEqual(a, b);
  assert.ok(Object.is(a, b));
  assert.equal(Object.isFrozen(a), true);
});

test("getReactionSnapshot returns the same reference when state is unchanged", () => {
  resetReactionStoreForTests();
  const first = getReactionSnapshot();
  const second = getReactionSnapshot();
  assert.strictEqual(first, second);
  assert.ok(Object.is(first, second));
});

test("getReactionSnapshot returns a new reference after a state transition", () => {
  resetReactionStoreForTests();
  const before = getReactionSnapshot();
  registerReactionSession("ABC123", "player-1", () => {});
  const after = getReactionSnapshot();
  assert.notStrictEqual(before, after);
  assert.ok(!Object.is(before, after));
  // Consecutive reads after the transition are stable again.
  const again = getReactionSnapshot();
  assert.strictEqual(after, again);
  assert.ok(Object.is(after, again));
  resetReactionStoreForTests();
});

// ─── Existing reaction tests (unchanged) ─────────────────────────────────────

test("inactive when no room is registered", () => {
  const snap = getReactionSnapshot();
  assert.equal(snap.activeRoomCode, null);
  assert.equal(snap.myPlayerId, null);
  assert.equal(snap.bubbles.length, 0);
  assert.equal(triggerQuickReaction("fire"), false);
});

test("registering a session activates reactions and triggerQuickReaction calls sender", async () => {
  resetReactionStoreForTests();
  let sentRoomCode = null;
  let sentReaction = null;

  registerReactionSession("ABC123", "player-1", (rc, r) => {
    sentRoomCode = rc;
    sentReaction = r;
  });

  const snap = getReactionSnapshot();
  assert.equal(snap.activeRoomCode, "ABC123");
  assert.equal(snap.myPlayerId, "player-1");

  assert.equal(triggerQuickReaction("fire"), true);
  assert.equal(sentRoomCode, "ABC123");
  assert.equal(sentReaction, "fire");

  // Wait past cooldown before sending another.
  await new Promise((r) => setTimeout(r, 1250));
  assert.equal(triggerQuickReaction("skull"), true);
  assert.equal(sentReaction, "skull");
});

test("triggerQuickReaction returns false when no session registered", () => {
  assert.equal(triggerQuickReaction("fire"), false);
  assert.equal(triggerQuickReaction("zap"), false);
});

test("enforces 1200ms client cooldown on back-to-back calls", () => {
  let callCount = 0;
  registerReactionSession("ABC123", "player-1", () => {
    callCount++;
  });

  assert.equal(triggerQuickReaction("fire"), true);
  assert.equal(callCount, 1);

  // Immediate second call should be rejected by cooldown.
  assert.equal(triggerQuickReaction("laugh"), false);
  assert.equal(callCount, 1);

  // Wait past cooldown and try again.
  return new Promise((resolve) => {
    setTimeout(() => {
      assert.equal(triggerQuickReaction("shock"), true);
      assert.equal(callCount, 2);
      resolve();
    }, 1250);
  });
});

test("pushIncomingReaction maps skull -> 💀 and marks isSelf", () => {
  registerReactionSession("ABC123", "player-1", () => {});

  const payload = {
    roomCode: "ABC123",
    playerId: "player-2",
    playerName: "Opponent",
    reaction: "skull",
    sentAt: Date.now(),
  };

  pushIncomingReaction(payload);

  const snap = getReactionSnapshot();
  assert.equal(snap.bubbles.length, 1);
  const bubble = snap.bubbles[0];
  assert.equal(bubble.emoji, "💀");
  assert.equal(bubble.playerName, "Opponent");
  assert.equal(bubble.isSelf, false);
  assert.equal(bubble.reaction, "skull");
});

test("pushIncomingReaction marks self reaction as isSelf=true", () => {
  registerReactionSession("ABC123", "player-1", () => {});

  const payload = {
    roomCode: "ABC123",
    playerId: "player-1",
    playerName: "Me",
    reaction: "fire",
    sentAt: Date.now(),
  };

  pushIncomingReaction(payload);

  const snap = getReactionSnapshot();
  assert.equal(snap.bubbles.length, 1);
  assert.equal(snap.bubbles[0].isSelf, true);
});

test("pushIncomingReaction caps bubbles at 5 (drops oldest)", () => {
  registerReactionSession("ABC123", "player-1", () => {});

  let sentAt = Date.now();
  for (let i = 0; i < 7; i++) {
    const payload = {
      roomCode: "ABC123",
      playerId: "player-2",
      playerName: `Opponent${i}`,
      reaction: "fire",
      sentAt: sentAt + i * 100,
    };
    pushIncomingReaction(payload);
  }

  const snap = getReactionSnapshot();
  assert.equal(snap.bubbles.length, 5);
  // Oldest (i=0) should be dropped, newest (i=6) should be first.
  assert.equal(snap.bubbles[0].playerName, "Opponent6");
  assert.equal(snap.bubbles[4].playerName, "Opponent2");
});

test("clearReactionSession clears all state", () => {
  registerReactionSession("ABC123", "player-1", () => {});

  const payload = {
    roomCode: "ABC123",
    playerId: "player-2",
    playerName: "Opponent",
    reaction: "clap",
    sentAt: Date.now(),
  };
  pushIncomingReaction(payload);

  assert.equal(getReactionSnapshot().activeRoomCode, "ABC123");
  assert.equal(getReactionSnapshot().bubbles.length, 1);

  clearReactionSession("ABC123");

  const snap = getReactionSnapshot();
  assert.equal(snap.activeRoomCode, null);
  assert.equal(snap.myPlayerId, null);
  assert.equal(snap.bubbles.length, 0);

  // triggerQuickReaction should return false after clearing.
  assert.equal(triggerQuickReaction("fire"), false);
});

test("clearReactionSession with non-matching roomCode does nothing", () => {
  registerReactionSession("ABC123", "player-1", () => {});

  clearReactionSession("XYZ999");

  const snap = getReactionSnapshot();
  assert.equal(snap.activeRoomCode, "ABC123");
});
