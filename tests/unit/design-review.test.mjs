/**
 * Client logic added with the design review (pure helpers, run with Node's
 * TypeScript type stripping): photo captions, series codes, grid columns by
 * em tier, and the Share results hint.
 */

import { describe, it } from "node:test";
import { strict as assert } from "node:assert";

import { cleanCaption, splitSeries } from "../../src/utils/glazeText.ts";
import { COMBINATION_COLUMNS, resolveColumns } from "../../src/hooks/useGridColumns.ts";
import { missingGlazeHint } from "../../src/lib/uploadValidation.ts";

describe("cleanCaption", () => {
  it("turns scraped line breaks into commas and collapses whitespace", () => {
    assert.equal(cleanCaption("Speckled Brown, <br> cone 6 oxidation"), "Speckled Brown, cone 6 oxidation");
    assert.equal(cleanCaption("Speckled White,\n\n<br> cone 6 oxidation"), "Speckled White, cone 6 oxidation");
    assert.equal(cleanCaption("Dark Clay\n\n<br>cone 6 oxidation"), "Dark Clay, cone 6 oxidation");
    assert.equal(cleanCaption("1, 2, 3 coats,\n<br/>cone 6 oxidation"), "1, 2, 3 coats, cone 6 oxidation");
  });

  it("leaves clean captions alone and drops empty ones", () => {
    assert.equal(cleanCaption("Cone 10 reduction"), "Cone 10 reduction");
    assert.equal(cleanCaption("<br>"), undefined);
    assert.equal(cleanCaption(undefined), undefined);
  });
});

describe("splitSeries", () => {
  it("separates the manufacturer code from the series name", () => {
    assert.deepEqual(splitSeries("(PC) Potter's Choice"), { code: "PC", name: "Potter's Choice" });
    assert.deepEqual(splitSeries("(CR) Crawls"), { code: "CR", name: "Crawls" });
  });

  it("keeps a series without a code as its name", () => {
    assert.deepEqual(splitSeries("Stoneware"), { code: null, name: "Stoneware" });
  });
});

describe("resolveColumns", () => {
  const matching = (...queries) => (query) => queries.includes(query);

  it("follows the system's em tiers", () => {
    assert.equal(resolveColumns(COMBINATION_COLUMNS, matching()), 2);
    assert.equal(resolveColumns(COMBINATION_COLUMNS, matching("(min-width: 45em)", "(min-width: 30em)")), 3);
    assert.equal(
      resolveColumns(COMBINATION_COLUMNS, matching("(min-width: 80em)", "(min-width: 68.75em)", "(min-width: 45em)")),
      5,
    );
  });

  it("never falls back from a width tier to the short-screen tier", () => {
    // 30em–45em wide: the combinations map has no xs tier, so phones keep 2.
    assert.equal(resolveColumns(COMBINATION_COLUMNS, matching("(min-width: 30em)")), 2);
    assert.equal(resolveColumns(COMBINATION_COLUMNS, matching("(max-height: 30em)", "(min-width: 45em)")), 4);
  });
});

describe("missingGlazeHint", () => {
  const layers = (...ids) => ids.map((glazeId) => ({ glazeId }));
  it("names the first missing glaze in field order (base first)", () => {
    assert.equal(missingGlazeHint(layers("", "")), "Choose the base glaze to share.");
    assert.equal(missingGlazeHint(layers("b", "")), "Choose the top glaze to share.");
    assert.equal(missingGlazeHint(layers("b", "", "")), "Choose the glaze for layer 2 to share.");
    assert.equal(missingGlazeHint(layers("")), "Choose a glaze to share.");
    assert.equal(missingGlazeHint(layers("t")), null);
    assert.equal(missingGlazeHint(layers("b", "t")), null);
  });
});
