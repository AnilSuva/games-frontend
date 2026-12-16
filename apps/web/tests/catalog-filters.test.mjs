import test from "node:test";
import assert from "node:assert/strict";
import { GAME_MANIFESTS } from "../src/platform/registry/games.ts";
import {
  filterCatalogGames,
  filterComingSoonGames,
  getCatalogFilterChips,
  getCatalogFilterCounts,
  getGameModeBadges,
  isGameOnlineCapable,
} from "../src/components/catalog/catalogFilters.ts";

const EXPECTED_ONLINE_IDS = [
  "tic-tac-toe",
  "connect-four",
  "checkers",
  "dots-and-boxes",
  "chain-reaction",
  "wall-maze",
  "uno-no-mercy",
  "brick-blast",
  "ping-pong",
  "star-catcher",
  "dodge-arena",
  "mini-golf-duel",
  "typing-race",
];

const COMING_SOON_IDS = ["chess", "archery", "platformer", "endless-runner"];

test("Catalog Filters: all 13 live online games appear under 'online' filter", () => {
  const onlineGames = filterCatalogGames(GAME_MANIFESTS, "online");
  const onlineIds = onlineGames.map((g) => g.id).sort();

  assert.deepEqual(onlineIds, [...EXPECTED_ONLINE_IDS].sort());
});

test("Catalog Filters: light-fingers is live, visible, and included under 'all' and 'arcade'", () => {
  const lightFingers = GAME_MANIFESTS.find((g) => g.id === "light-fingers");
  assert.ok(lightFingers);
  assert.equal(lightFingers.status, "available");
  assert.equal(lightFingers.isVisible, true);

  const allIds = new Set(filterCatalogGames(GAME_MANIFESTS, "all").map((g) => g.id));
  const arcadeIds = new Set(filterCatalogGames(GAME_MANIFESTS, "arcade").map((g) => g.id));
  const onlineIds = new Set(filterCatalogGames(GAME_MANIFESTS, "online").map((g) => g.id));

  assert.ok(allIds.has("light-fingers"));
  assert.ok(arcadeIds.has("light-fingers"));
  assert.ok(!onlineIds.has("light-fingers"));
});

test("Catalog Filters: getCatalogFilterCounts matches filtered lengths and excludes coming-soon stubs", () => {
  const counts = getCatalogFilterCounts(GAME_MANIFESTS);
  const chips = getCatalogFilterChips(GAME_MANIFESTS);

  assert.deepEqual(counts, {
    all: 16,
    online: 13,
    board: 7,
    arcade: 8,
    utility: 1,
  });

  for (const chip of chips) {
    const filtered = filterCatalogGames(GAME_MANIFESTS, chip.id);
    assert.equal(filtered.length, chip.count);
    for (const stubId of COMING_SOON_IDS) {
      assert.ok(
        !filtered.some((g) => g.id === stubId),
        `Coming soon stub '${stubId}' must not appear under '${chip.id}'`,
      );
    }
  }

  assert.equal(filterComingSoonGames(GAME_MANIFESTS, "all").length, 4);
  assert.deepEqual(
    filterComingSoonGames(GAME_MANIFESTS, "board").map((g) => g.id),
    ["chess"],
  );
  assert.equal(filterComingSoonGames(GAME_MANIFESTS, "online").length, 0);
  assert.equal(filterComingSoonGames(GAME_MANIFESTS, "utility").length, 0);
});

test("Catalog Filters: isGameOnlineCapable identifies online vs offline-only games accurately", () => {
  for (const id of EXPECTED_ONLINE_IDS) {
    const game = GAME_MANIFESTS.find((g) => g.id === id);
    assert.ok(game, `Missing manifest for ${id}`);
    assert.equal(isGameOnlineCapable(game), true, `${id} should be online-capable`);
  }

  for (const offlineId of ["knife-thrower", "light-fingers", "spin-wheel"]) {
    const game = GAME_MANIFESTS.find((g) => g.id === offlineId);
    assert.ok(game, `Missing manifest for ${offlineId}`);
    assert.equal(isGameOnlineCapable(game), false, `${offlineId} should not be online-capable`);
  }
});

test("Catalog Filters: search query and mode badges work cleanly", () => {
  const unoSearch = filterCatalogGames(GAME_MANIFESTS, "online", "2-12");
  assert.deepEqual(unoSearch.map((g) => g.id), ["uno-no-mercy"]);

  const unoBadges = getGameModeBadges(unoSearch[0]);
  assert.deepEqual(unoBadges, ["Online", "2–12P"]);

  const lightFingers = GAME_MANIFESTS.find((g) => g.id === "light-fingers");
  assert.deepEqual(getGameModeBadges(lightFingers), ["Multi-Touch", "vs Bot", "1v1"]);

  const spinWheel = GAME_MANIFESTS.find((g) => g.id === "spin-wheel");
  assert.deepEqual(getGameModeBadges(spinWheel), ["Group Tool"]);
});
