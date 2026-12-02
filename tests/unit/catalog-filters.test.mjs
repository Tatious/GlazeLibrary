/**
 * The catalog header's model (run with Node's TypeScript type stripping):
 * what shows as removable chips, what the Filters badge counts, and the sort
 * picker's single value for field + direction.
 */

import { describe, it } from "node:test";
import { strict as assert } from "node:assert";

import { activeFilters, changedFromDefaults } from "../../src/components/filters/catalogModel.ts";
import { glazeSortValue, parseGlazeSort } from "../../src/components/glazes/filterOptions.ts";

function facets(state) {
  const set = (patch) => Object.assign(state, patch);
  return [
    {
      kind: "choice", id: "ownership", label: "Ownership", value: state.ownership, neutral: "all", initial: "owned",
      options: [{ value: "all", label: "All" }, { value: "owned", label: "Owned" }, { value: "unowned", label: "Unowned" }],
      onChange: (ownership) => set({ ownership }),
    },
    { kind: "toggle", id: "official", label: "Official", on: state.official, onChange: (official) => set({ official }) },
    { kind: "tags", id: "tags", label: "Tags", available: ["blue", "runny"], selected: state.tags, onChange: (tags) => set({ tags }) },
    {
      kind: "glaze", id: "top", label: "Top glaze", chipPrefix: "Top", value: state.top,
      glazes: [{ id: "amaco-pc-20", displayName: "PC-20 Blue Rutile" }], onChange: (top) => set({ top }),
    },
  ];
}

describe("activeFilters", () => {
  it("lists every narrowing filter as a chip, the default Owned included", () => {
    const state = { ownership: "owned", official: true, tags: ["blue", "runny"], top: "amaco-pc-20" };
    assert.deepEqual(
      activeFilters(facets(state)).map((filter) => filter.label),
      ["Owned", "Official", "Blue", "Runny", "Top: PC-20 Blue Rutile"],
    );
  });

  it("shows nothing for neutral values", () => {
    assert.deepEqual(activeFilters(facets({ ownership: "all", official: false, tags: [], top: null })), []);
  });

  it("removing a chip clears only its own filter", () => {
    const state = { ownership: "unowned", official: true, tags: ["blue", "runny"], top: "amaco-pc-20" };
    const chips = activeFilters(facets(state));
    chips.find((chip) => chip.label === "Blue").remove();
    chips.find((chip) => chip.label === "Unowned").remove();
    chips.find((chip) => chip.key === "top").remove();
    assert.deepEqual(state, { ownership: "all", official: true, tags: ["runny"], top: null });
  });
});

describe("changedFromDefaults", () => {
  it("counts what differs from the page's defaults (tags count once)", () => {
    assert.equal(changedFromDefaults(facets({ ownership: "owned", official: false, tags: [], top: null })), 0);
    assert.equal(changedFromDefaults(facets({ ownership: "all", official: true, tags: ["blue", "runny"], top: "amaco-pc-20" })), 4);
  });
});

describe("glaze sort value", () => {
  it("round-trips field and direction through one picker value", () => {
    for (const sortBy of ["name", "code", "combinations"]) {
      for (const sortAsc of [true, false]) {
        assert.deepEqual(parseGlazeSort(glazeSortValue(sortBy, sortAsc)), { sortBy, sortAsc });
      }
    }
  });

  it("falls back to Name A–Z for an unknown value", () => {
    assert.deepEqual(parseGlazeSort("bogus"), { sortBy: "name", sortAsc: true });
  });
});
