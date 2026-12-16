import test from "node:test";
import assert from "node:assert/strict";
import {
  CLIENT_TYPING_PASSAGES,
  TYPING_BOT_TARGET_WPM,
  calculateTypingMetrics,
  computeBotProgressRatio,
  getMatchingPrefixLength,
  selectTypingPassage,
} from "../src/games/arcade/typing-race/logic/ghostBot.ts";

test("computeBotProgressRatio starts at 0, increases strictly monotonically, and clamps at 1.0", () => {
  const passageLength = 250;
  const targetWpm = TYPING_BOT_TARGET_WPM.medium;

  assert.equal(computeBotProgressRatio(0, targetWpm, passageLength), 0);
  assert.equal(computeBotProgressRatio(-100, targetWpm, passageLength), 0);
  assert.equal(computeBotProgressRatio(1000, 0, passageLength), 0);
  assert.equal(computeBotProgressRatio(1000, targetWpm, 0), 0);

  let prev = 0;
  for (let ms = 200; ms <= 60_000; ms += 200) {
    const next = computeBotProgressRatio(ms, targetWpm, passageLength);
    assert.ok(
      next >= prev,
      `Progress must be monotonic at ${ms}ms (${next} < ${prev})`
    );
    assert.ok(next <= 1, `Progress must not exceed 1.0 at ${ms}ms (${next})`);
    prev = next;
  }

  // After plenty of time, clamps exactly at 1.0
  assert.equal(computeBotProgressRatio(300_000, targetWpm, passageLength), 1);
});

test("computeBotProgressRatio scales faster for hard > medium > easy", () => {
  const passageLength = 260;
  const sampleMs = 15_000;

  const easy = computeBotProgressRatio(
    sampleMs,
    TYPING_BOT_TARGET_WPM.easy,
    passageLength
  );
  const medium = computeBotProgressRatio(
    sampleMs,
    TYPING_BOT_TARGET_WPM.medium,
    passageLength
  );
  const hard = computeBotProgressRatio(
    sampleMs,
    TYPING_BOT_TARGET_WPM.hard,
    passageLength
  );

  assert.ok(easy > 0 && easy < medium, `Expected easy (${easy}) < medium (${medium})`);
  assert.ok(medium < hard && hard <= 1, `Expected medium (${medium}) < hard (${hard})`);
});

test("calculateTypingMetrics computes WPM and accuracy cleanly", () => {
  // 250 correct chars = 50 words in 1 minute = 50 WPM
  assert.deepEqual(calculateTypingMetrics(250, 250, 60_000), {
    wpm: 50,
    accuracy: 100,
  });

  // 140 correct chars out of 175 typed in 30s = 56 WPM, 80% accuracy
  assert.deepEqual(calculateTypingMetrics(140, 175, 30_000), {
    wpm: 56,
    accuracy: 80,
  });

  // Zero time & zero keystrokes edge cases
  assert.deepEqual(calculateTypingMetrics(50, 50, 0), {
    wpm: 0,
    accuracy: 100,
  });
  assert.deepEqual(calculateTypingMetrics(0, 0, 10_000), {
    wpm: 0,
    accuracy: 100,
  });
});

test("getMatchingPrefixLength and selectTypingPassage work accurately", () => {
  const passage = "Hello OmniPlay racers!";
  assert.equal(getMatchingPrefixLength("Hello ", passage), 6);
  assert.equal(getMatchingPrefixLength("Hello Xmni", passage), 6);

  assert.ok(CLIENT_TYPING_PASSAGES.length >= 6);
  const first = selectTypingPassage();
  assert.ok(first.text.length > 0);
  const next = selectTypingPassage(first.id);
  assert.notEqual(next.id, first.id);
});
