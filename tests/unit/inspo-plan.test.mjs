/**
 * Glaze inspo → Glaze plan helpers (run with Node's TypeScript type
 * stripping): the row an inspo item becomes, how often it is already planned
 * (the same glaze can be planned more than once), and the plan an Undo writes
 * back.
 */

import { describe, it } from "node:test";
import { strict as assert } from "node:assert";

import {
  isSamePlanEntry,
  planEntryForInspo,
  planCountOf,
  withoutAddedEntry,
} from "../../src/lib/inspoPlan.ts";

// Plan rows list layers in the order applied: the base first, the top last.
const one = (glazeId, coats = 2, extra = {}) => ({ ...extra, layers: [{ glazeId, coats }] });
const layered = (glazeIds, extra = {}) => ({ ...extra, layers: glazeIds.map((glazeId) => ({ glazeId, coats: 2 })) });

const catalog = {
  glazes: { "amaco-pc-20": {}, "amaco-pc-23": {} },
  combos: {
    "amaco-c-01-over-pc-56": { layers: [{ glazeId: "amaco-pc-56" }, { glazeId: "amaco-c-01" }] },
    "amaco-c-01-over-pc-20-over-pc-56": {
      layers: [{ glazeId: "amaco-pc-56" }, { glazeId: "amaco-pc-20" }, { glazeId: "amaco-c-01" }],
    },
  },
};
const plan = [
  one("amaco-pc-20", 3, { label: "Inside" }),
  layered(["amaco-pc-56", "amaco-c-01"], { label: "Outside" }),
];

describe("planEntryForInspo", () => {
  it("turns a glaze into a two-coat single-glaze row", () => {
    assert.deepEqual(planEntryForInspo({ type: "glaze", id: "amaco-pc-23", likedAt: "" }, catalog), one("amaco-pc-23"));
  });

  it("turns a combination into a layered row in the same order, base first", () => {
    assert.deepEqual(
      planEntryForInspo({ type: "combination", id: "amaco-c-01-over-pc-56", likedAt: "" }, catalog),
      layered(["amaco-pc-56", "amaco-c-01"]),
    );
    assert.deepEqual(
      planEntryForInspo({ type: "combination", id: "amaco-c-01-over-pc-20-over-pc-56", likedAt: "" }, catalog),
      layered(["amaco-pc-56", "amaco-pc-20", "amaco-c-01"]),
    );
  });

  it("returns null for items no longer in the catalog", () => {
    assert.equal(planEntryForInspo({ type: "glaze", id: "gone", likedAt: "" }, catalog), null);
    assert.equal(planEntryForInspo({ type: "combination", id: "gone", likedAt: "" }, catalog), null);
  });
});

describe("planCountOf", () => {
  it("counts rows with the same glazes in the same layers (zone and coats don't matter)", () => {
    assert.equal(isSamePlanEntry(one("amaco-pc-20", 2), plan[0]), true);
    assert.equal(planCountOf(plan, layered(["amaco-pc-56", "amaco-c-01"])), 1);
    assert.equal(planCountOf([...plan, one("amaco-pc-20", 1, { label: "Rim" })], one("amaco-pc-20")), 2);
  });

  it("keeps layer order: the same glazes the other way round, a subset or a longer stack count separately", () => {
    assert.equal(planCountOf(plan, layered(["amaco-c-01", "amaco-pc-56"])), 0);
    assert.equal(planCountOf(plan, one("amaco-pc-56")), 0);
    assert.equal(planCountOf(plan, layered(["amaco-pc-56", "amaco-pc-20", "amaco-c-01"])), 0);
  });
});

describe("withoutAddedEntry (Undo)", () => {
  const added = one("amaco-pc-23");

  it("removes the row added at its index", () => {
    assert.deepEqual(withoutAddedEntry([...plan, added], added, 2), plan);
  });

  it("finds the row when later edits moved it", () => {
    const moved = [added, ...plan];
    assert.deepEqual(withoutAddedEntry(moved, added, 2), plan);
  });

  it("removes only the added row when the same glaze is planned twice", () => {
    const twice = [...plan, one("amaco-pc-20")];
    assert.deepEqual(withoutAddedEntry(twice, one("amaco-pc-20"), 2), plan);
  });

  it("never takes an earlier row someone has given a zone instead", () => {
    // The added row (index 2) was removed meanwhile; the Inside row also uses PC-20 but isn't the one added.
    assert.equal(withoutAddedEntry(plan, one("amaco-pc-20"), 2), plan);
  });

  it("leaves the row alone once it has been layered over (it is no longer the row that was added)", () => {
    const changed = [...plan, layered(["amaco-pc-23", "amaco-c-01"])];
    assert.equal(withoutAddedEntry(changed, added, 2), changed);
  });

  it("removes an added 3-layer row only while its coats are as added", () => {
    const stack = layered(["amaco-pc-56", "amaco-pc-20", "amaco-c-01"]);
    assert.deepEqual(withoutAddedEntry([...plan, stack], stack, 2), plan);
  });

  it("leaves the plan alone when the row is already gone", () => {
    assert.equal(withoutAddedEntry(plan, added, 2), plan);
  });
});
