/**
 * Round-3 design review helpers (run with Node's TypeScript type stripping):
 * the glaze page's makeable-first order, the sign-in return path, merging a
 * collection into a piece's inspo, and Favorites as a collection.
 */

import { describe, it } from "node:test";
import { strict as assert } from "node:assert";

import { sortMakeableFirst } from "../../src/lib/comboLayers.ts";
import { loginHref, nextCaption, safeNext } from "../../src/lib/loginRedirect.ts";
import { mergeLikes } from "../../src/lib/inspoImport.ts";
import { FAVORITES_ID, favoritesCollection } from "../../src/lib/favoritesCollection.ts";

const combo = (id, glazeIds, community = false) => ({
  id,
  layers: glazeIds.map((glazeId) => ({ glazeId, displayName: glazeId })),
  entries: [{ isOfficial: !community, photos: community ? [{ url: "x" }] : [] }],
});

describe("sortMakeableFirst", () => {
  it("lists what you can make first, then community photos, keeping order otherwise", () => {
    const owned = new Set(["a", "b"]);
    const combos = [
      combo("official-unowned", ["a", "z"]),
      combo("community-unowned", ["a", "y"], true),
      combo("official-makeable", ["a", "b"]),
      combo("community-makeable", ["b", "a"], true),
    ];
    assert.deepEqual(
      sortMakeableFirst(combos, (id) => owned.has(id)).map((c) => c.id),
      ["community-makeable", "official-makeable", "community-unowned", "official-unowned"],
    );
  });
});

describe("sign-in return path", () => {
  it("carries the page as ?next=, except for the auth pages themselves", () => {
    assert.equal(loginHref("/pieces/abc?tab=plan"), "/login?next=%2Fpieces%2Fabc%3Ftab%3Dplan");
    assert.equal(loginHref("/login?next=%2Fpieces"), "/login");
    assert.equal(loginHref("/"), "/login");
  });

  it("accepts only same-origin paths", () => {
    assert.equal(safeNext("/collections/1"), "/collections/1");
    assert.equal(safeNext("//evil.example/x"), null);
    assert.equal(safeNext("https://evil.example"), null);
    assert.equal(safeNext("/\\evil.example"), null);
    assert.equal(safeNext(null), null);
  });

  it("names where it's going for the pages worth naming", () => {
    assert.equal(nextCaption("/pieces/abc"), "your pieces");
    assert.equal(nextCaption("/upload?layers=a*2"), "Share results");
    assert.equal(nextCaption("/glaze/x"), null);
  });
});

describe("mergeLikes", () => {
  it("adds only what isn't there yet, in order", () => {
    const current = [{ type: "glaze", id: "a", likedAt: "t0" }];
    const { likes, added } = mergeLikes(current, [
      { type: "glaze", id: "a" },
      { type: "combination", id: "c" },
      { type: "combination", id: "c" },
    ], "t1");
    assert.equal(added, 1);
    assert.deepEqual(likes, [current[0], { type: "combination", id: "c", likedAt: "t1" }]);
  });
});

describe("favoritesCollection", () => {
  it("holds the hearted glazes and combinations", () => {
    const favorites = favoritesCollection({
      lastUpdated: "2026-11-24T00:00:00.000Z",
      glazes: { a: { owned: false, favorite: true }, b: { owned: true, favorite: false } },
      favoriteCombinations: ["c1"],
    });
    assert.equal(favorites.id, FAVORITES_ID);
    assert.deepEqual(favorites.likes.map((l) => `${l.type}:${l.id}`), ["glaze:a", "combination:c1"]);
  });
});
