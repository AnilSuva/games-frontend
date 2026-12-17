import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { getAllGames, getGameMetadata } from "../src/platform/registry/index.ts";
import { gameMetadata, siteOrigin } from "../src/platform/seo.ts";
import { getGameHowToPlayGuide } from "../src/platform/registry/howToPlayData.ts";
import { filterAnalyticsEvent } from "../src/platform/analytics.ts";

const require = createRequire(import.meta.url);
const { default: robots } = require("../src/app/robots.ts");
const { default: sitemap } = require("../src/app/sitemap.ts");

test("robots points to the sitemap of playable canonical URLs only", () => {
  assert.equal(robots().sitemap, siteOrigin + "/sitemap.xml");
  const urls = sitemap().map(({ url }) => url);
  assert.deepEqual(urls, [
    siteOrigin + "/",
    ...getAllGames().map((game) => siteOrigin + "/games/" + game.id),
  ]);
  assert.equal(new Set(urls).size, urls.length);
  assert.ok(!urls.some((url) => url.includes("?") || url.endsWith("/chess")));
});

test("each game has its own search and share copy and two playable suggestions", () => {
  const descriptions = new Set();
  for (const game of getAllGames()) {
    const meta = gameMetadata(game);
    assert.equal(meta.alternates.canonical, siteOrigin + "/games/" + game.id);
    assert.equal(meta.openGraph.url, meta.alternates.canonical);
    assert.ok(meta.title.absolute.includes(game.title));
    assert.equal(meta.twitter.card, "summary_large_image");
    assert.equal(meta.openGraph.description, meta.description);
    assert.ok(!descriptions.has(meta.description));
    descriptions.add(meta.description);
    const { related } = getGameHowToPlayGuide(game.id);
    assert.equal(new Set(related).size, 2);
    for (const id of related) {
      assert.notEqual(id, game.id);
      assert.ok(getGameMetadata(id));
    }
  }
});

test("analytics keeps campaign tags without exposing room codes or changing invites", () => {
  const url = siteOrigin + "/games/typing-race?room=ABC123&utm_source=whatsapp&name=Joe#secret";
  const event = { type: "pageview", url };
  assert.deepEqual(filterAnalyticsEvent(event), {
    type: "pageview",
    url: siteOrigin + "/games/typing-race?utm_source=whatsapp",
  });
  assert.equal(event.url, url);
  assert.equal(filterAnalyticsEvent({ url: "invalid" }), null);
});
