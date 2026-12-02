/**
 * N-layer combinations on the client (run with Node's TypeScript type
 * stripping): ids match the server's, the scraped 2-layer data becomes
 * layers, old share links still parse, and search, filters and dedupe treat
 * a combination as its ordered layer list.
 */

import { describe, it } from "node:test";
import { strict as assert } from "node:assert";

import {
  MAX_LAYERS,
  comboIdForGlazes,
  comboName,
  coatsTopFirstText,
  comboOverLine,
  entryCoats,
  glazePosition,
  layersFromParams,
  layersText,
  layersToParam,
  normalizeComboId,
  normalizeCombination,
  normalizePlanRow,
  relativeLayers,
  uploadLayers,
} from "../../src/lib/comboLayers.ts";
import { matchesCombinationFilters } from "../../src/lib/comboFilters.ts";
import { planPublish } from "../../src/lib/piecePublish.ts";
import * as server from "../../server/lib/comboLayers.js";

const glaze = (glazeId, displayName) => ({ glazeId, displayName, code: displayName.split(" ")[0] });
const C47 = glaze("amaco-c-47", "C-47 Jade");
const PC20 = glaze("amaco-pc-20", "PC-20 Blue Rutile");
const C01 = glaze("amaco-c-01", "C-01 Obsidian");
const PC56 = glaze("amaco-pc-56", "PC-56 Ancient Jasper");

const combo = (layers, extra = {}) => ({
  id: comboIdForGlazes(layers.map((layer) => layer.glazeId)),
  layers,
  entries: [],
  ...extra,
});

describe("combination ids", () => {
  it("match the server's for 1 to 4 layers", () => {
    const stacks = [[C47], [C47, C01], [C47, PC20, C01], [C47, PC20, C01, PC56], [{ glazeId: "mayco-sw-100" }, C01]];
    for (const stack of stacks) {
      const ids = stack.map((layer) => layer.glazeId);
      assert.equal(comboIdForGlazes(ids), server.comboIdForGlazes(ids));
    }
    assert.equal(MAX_LAYERS, server.MAX_LAYERS);
  });

  it("fold the brand-repeating ids older clients sent", () => {
    for (const id of ["amaco-c-01-over-amaco-c-47", "amaco-c-01-over-amaco-pc-20-over-c-47", "amaco-pc-20"]) {
      assert.equal(normalizeComboId(id), server.normalizeComboId(id));
    }
    assert.equal(normalizeComboId("amaco-c-01-over-amaco-c-47"), "amaco-c-01-over-c-47");
  });
});

describe("normalizeCombination", () => {
  const scraped = {
    id: "amaco-c-01-over-c-47",
    topGlaze: C01,
    bottomGlaze: C47,
    entries: [{ id: "e1", topCoats: 3, bottomCoats: 1, cone: "6", photos: [] }, { id: "e2", cone: "6", photos: [] }],
  };

  it("turns the scraped top/bottom pair into layers, base first, with coats per layer", () => {
    const normalized = normalizeCombination(scraped);
    assert.deepEqual(normalized.layers, [C47, C01]);
    assert.deepEqual(normalized.entries[0].coats, [1, 3]);
    assert.deepEqual(normalized.entries[1].coats, [null, null]);
    assert.deepEqual(normalizeCombination(normalized), normalized);
  });

  it("reads names and coats top first", () => {
    const normalized = normalizeCombination(scraped);
    assert.equal(comboName(normalized), "C-01 Obsidian over C-47 Jade");
    assert.deepEqual(entryCoats(normalized.entries[0], 2), [1, 3]);
    assert.equal(
      layersText([
        { name: "C", coats: 1 },
        { name: "B", coats: 2 },
        { name: "A", coats: 2 },
      ]),
      "A 2× over B 2× over C 1×",
    );
    assert.equal(layersText([{ name: "B" }, { name: "A", coats: 2 }]), "A 2× over B");
  });

  it("reads an entry's coats top first without reordering the cached entry", () => {
    const entry = { id: "e4", cone: "6", coats: [3, 2, 1, 2], photos: [] };
    assert.equal(coatsTopFirstText(entry, 4), "2× / 1× / 2× / 3×");
    // A second render reads the same (the card once reversed the shared array in place).
    assert.equal(coatsTopFirstText(entry, 4), "2× / 1× / 2× / 3×");
    assert.deepEqual(entry.coats, [3, 2, 1, 2]);
    assert.equal(coatsTopFirstText({ id: "e5", cone: "6", coats: [null, 2, null], photos: [] }, 3), "?× / 2× / ?×");
    assert.equal(coatsTopFirstText(undefined, 3), "");
  });

  it("names a glaze's place by the other layers", () => {
    const stack = combo([C47, PC20, C01]);
    assert.equal(comboOverLine(stack), "over PC-20 Blue Rutile over C-47 Jade");
    assert.equal(relativeLayers(stack, C01.glazeId), "over PC-20 Blue Rutile over C-47 Jade");
    assert.equal(relativeLayers(stack, C47.glazeId), "under C-01 Obsidian over PC-20 Blue Rutile");
    assert.deepEqual(glazePosition(stack, PC20.glazeId), { index: 1, top: false, under: true, inCombo: true });
  });
});

describe("share links", () => {
  const parse = (query) => layersFromParams(new URLSearchParams(query));

  it("still parse the old top/bottom and single forms", () => {
    assert.deepEqual(parse("top=amaco-c-01&bottom=amaco-c-47&piece=p1"), [{ glazeId: "amaco-c-47" }, { glazeId: "amaco-c-01" }]);
    assert.deepEqual(parse("top=amaco-pc-20&single=1"), [{ glazeId: "amaco-pc-20" }]);
    assert.deepEqual(parse("top=amaco-c-01"), [{ glazeId: "" }, { glazeId: "amaco-c-01" }]);
    assert.deepEqual(parse("piece=p1"), []);
  });

  it("round-trip the layers form with coats, capped at MAX_LAYERS", () => {
    const layers = [{ glazeId: "amaco-c-47", coats: 2 }, { glazeId: "amaco-pc-20", coats: 1 }, { glazeId: "amaco-c-01" }];
    const params = new URLSearchParams({ layers: layersToParam(layers) });
    assert.deepEqual(layersFromParams(params), layers);
    assert.equal(parse("layers=a,b,c,d,e").length, MAX_LAYERS);
  });

  it("publish a plan row under its ordered id, and find its published result", () => {
    const piece = { id: "p1", publishedEntries: [{ comboId: "amaco-c-01-over-pc-20-over-c-47", entryId: "e9" }] };
    const stack = { layers: [{ glazeId: "amaco-c-47", coats: 2 }, { glazeId: "amaco-pc-20", coats: 1 }, { glazeId: "amaco-c-01", coats: 2 }] };
    const { shareHref, publishedHref } = planPublish(piece, stack);
    assert.equal(publishedHref, "/combination/amaco-c-01-over-pc-20-over-c-47?entry=e9");
    assert.deepEqual(layersFromParams(new URL(shareHref, "http://x").searchParams), stack.layers);
    assert.equal(planPublish(piece, { layers: [{ glazeId: "amaco-pc-20" }] }).publishedHref, null);
  });
});

describe("older payloads", () => {
  it("read a legacy plan row and a legacy upload as layers", () => {
    assert.deepEqual(normalizePlanRow({ label: "Rim", glazeId: "b", coats: 2, overGlazeId: "t", overCoats: 1, notes: "" }), {
      label: "Rim",
      layers: [{ glazeId: "b", coats: 2 }, { glazeId: "t", coats: 1 }],
    });
    assert.deepEqual(uploadLayers({ topGlazeId: "t", bottomGlazeId: "b", topCoats: 3, bottomCoats: 1 }), [
      { glazeId: "b", coats: 1 },
      { glazeId: "t", coats: 3 },
    ]);
    assert.deepEqual(uploadLayers({ topGlazeId: "t", bottomGlazeId: null, topCoats: 2 }), [{ glazeId: "t", coats: 2 }]);
  });
});

describe("matchesCombinationFilters", () => {
  const stack = combo([C47, PC20, C01], { entries: [{ isOfficial: false, tags: [], photos: [] }] });
  const pair = combo([C47, C01]);
  const context = (owned = [], tags = {}) => ({
    glazeTags: new Map(Object.entries(tags)),
    isOwned: (id) => owned.includes(id),
    favoriteIds: [],
  });

  it("searches every layer's name", () => {
    assert.equal(matchesCombinationFilters(stack, { search: "rutile" }, context()), true);
    assert.equal(matchesCombinationFilters(pair, { search: "rutile" }, context()), false);
  });

  it("counts a combination owned only when every layer's glaze is", () => {
    const some = context([C47.glazeId, C01.glazeId]);
    assert.equal(matchesCombinationFilters(pair, { ownership: "owned" }, some), true);
    assert.equal(matchesCombinationFilters(stack, { ownership: "owned" }, some), false);
    assert.equal(matchesCombinationFilters(stack, { ownership: "unowned" }, some), true);
  });

  it("filters top as the last layer and bottom as the base", () => {
    assert.equal(matchesCombinationFilters(stack, { topGlazeId: C01.glazeId, bottomGlazeId: C47.glazeId }, context()), true);
    assert.equal(matchesCombinationFilters(stack, { topGlazeId: PC20.glazeId }, context()), false);
  });

  it("matches tags from every layer's glaze", () => {
    const tags = { [PC20.glazeId]: ["Runny"] };
    assert.equal(matchesCombinationFilters(stack, { tags: ["runny"] }, context([], tags)), true);
    assert.equal(matchesCombinationFilters(pair, { tags: ["runny"] }, context([], tags)), false);
  });
});
