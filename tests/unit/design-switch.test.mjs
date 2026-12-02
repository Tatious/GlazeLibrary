/**
 * The Settings design switch links to the server's /design/:design route
 * with the current page (path, query and hash) as a same-origin `next`, which
 * the server accepts unchanged (server/lib/design.js safeNextPath).
 */

import { describe, it } from "node:test";
import { strict as assert } from "node:assert";

import { designSwitchHref } from "../../src/lib/designSwitch.ts";
import { safeNextPath } from "../../server/lib/design.js";

describe("design switch link", () => {
  it("returns to the current page after switching", () => {
    const href = designSwitchHref("classic", { pathname: "/settings", search: "?tab=a&b=1", hash: "#design" });
    assert.equal(href, "/design/classic?next=%2Fsettings%3Ftab%3Da%26b%3D1%23design");
    const next = new URL(href, "https://glaze.test").searchParams.get("next");
    assert.equal(safeNextPath(next), "/settings?tab=a&b=1#design");
  });

  it("works with a bare path", () => {
    assert.equal(designSwitchHref("new", { pathname: "/" }), "/design/new?next=%2F");
  });
});
