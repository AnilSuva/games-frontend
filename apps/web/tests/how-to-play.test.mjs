import test from "node:test";
import assert from "node:assert/strict";
import { getAllGames } from "../src/platform/registry/index.ts";
import {
  GAME_HOW_TO_PLAY,
  getGameHowToPlayGuide,
} from "../src/platform/registry/howToPlayData.ts";

test("HowToPlay Registry: every live visible game has a valid 3-rule guide, controls, and proTip", () => {
  const liveGames = getAllGames();
  assert.equal(liveGames.length, 16);

  for (const game of liveGames) {
    const guide = GAME_HOW_TO_PLAY[game.id];
    assert.ok(guide, `Missing How to Play guide for '${game.id}'`);
    assert.equal(guide.gameId, game.id);
    assert.ok(
      guide.tagline.trim().length > 10,
      `'${game.id}' tagline must be descriptive`
    );
    assert.equal(
      guide.rules.length,
      3,
      `'${game.id}' must have exactly 3 scannable rules`
    );
    for (const [idx, rule] of guide.rules.entries()) {
      assert.ok(
        rule.trim().length > 10,
        `'${game.id}' rule #${idx + 1} must be non-empty`
      );
    }
    assert.ok(
      guide.controls.trim().length > 10,
      `'${game.id}' controls summary must be non-empty`
    );
    assert.ok(
      guide.proTip.trim().length > 10,
      `'${game.id}' proTip must be non-empty`
    );
    assert.strictEqual(getGameHowToPlayGuide(game.id), guide);
  }

  assert.equal(getGameHowToPlayGuide(null), null);
  assert.equal(getGameHowToPlayGuide("unknown-game"), null);
});
