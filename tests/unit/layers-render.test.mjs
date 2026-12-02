/**
 * Renders the shared layer components (LayerNames, LayerSwatches,
 * LayerStackEditor) with 2, 3 and 4 layers. The TSX is bundled with esbuild
 * into node_modules/.cache (so React resolves to the app's copy), with the
 * catalog hook stubbed to a fixed thumbnail map.
 */

import { after, before, describe, it } from "node:test";
import { strict as assert } from "node:assert";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
fs.mkdirSync(path.join(root, "node_modules/.cache"), { recursive: true });
const outdir = fs.mkdtempSync(path.join(root, "node_modules/.cache/glaze-layers-render-"));
const outfile = path.join(outdir, "layers.mjs");

let Layers;
before(async () => {
  await build({
    stdin: {
      contents: `
        export { LayerNames, LayerSwatches, LayerStackEditor } from "./src/components/layers/Layers.tsx";
        export { editorLayer } from "./src/components/layers/layerModel.ts";
      `,
      resolveDir: root,
      loader: "ts",
    },
    bundle: true,
    platform: "node",
    format: "esm",
    outfile,
    jsx: "automatic",
    external: ["react", "react-dom", "react/jsx-runtime", "react-router-dom", "react-router"],
    define: { "import.meta.env.DEV": "false" },
    logLevel: "silent",
    plugins: [
      {
        name: "stub-glaze-data",
        setup(b) {
          b.onResolve({ filter: /hooks\/useGlazeData$/ }, () => ({ path: "glaze-data", namespace: "stub" }));
          b.onLoad({ filter: /.*/, namespace: "stub" }, () => ({
            contents: "export function useGlazeThumbnails() { return globalThis.__glazeThumbs; }",
            loader: "js",
          }));
        },
      },
    ],
  });
  Layers = await import(pathToFileURL(outfile).href);
});

after(() => fs.rmSync(outdir, { recursive: true, force: true }));

globalThis.__glazeThumbs = new Map([
  ["a", "/a.jpg"],
  ["b", "/b.jpg"],
  ["c", "/c.jpg"],
  ["d", "/d.jpg"],
]);
const names = { a: "Alpha", b: "Bravo", c: "Charlie", d: "Delta" };
// Application order: the first id is the base.
const stacks = { 2: ["c", "a"], 3: ["c", "b", "a"], 4: ["d", "c", "b", "a"] };
const coats = { a: 2, b: 2, c: 1, d: 3 };

const render = (element) => renderToStaticMarkup(createElement(MemoryRouter, null, element));
const text = (html) => html.replace(/<[^>]+>/g, "").replace(/\u00a0|&nbsp;/g, " ");
const count = (html, className) => html.split(`class="${className}"`).length - 1;

describe("LayerNames", () => {
  it("reads 2, 3 and 4 layers top first, with coats", () => {
    const expected = {
      2: "Alpha 2× over Charlie 1×",
      3: "Alpha 2× over Bravo 2× over Charlie 1×",
      4: "Alpha 2× over Bravo 2× over Charlie 1× over Delta 3×",
    };
    for (const [n, ids] of Object.entries(stacks)) {
      const layers = ids.map((id) => ({ glazeId: id, name: names[id], coats: coats[id] }));
      const html = render(createElement(Layers.LayerNames, { layers }));
      assert.equal(text(html), expected[n]);
      // One unbreakable unit per layer, so a wrap falls between layers.
      assert.equal(count(html, "gl-layers__layer"), Number(n));
    }
  });

  it("links each glaze when asked", () => {
    const html = render(
      createElement(Layers.LayerNames, { linkGlazes: true, layers: stacks[3].map((id) => ({ glazeId: id, name: names[id] })) }),
    );
    assert.deepEqual([...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1]), ["/glaze/a", "/glaze/b", "/glaze/c"]);
  });

  it("can name the layers under a top glaze, each led by over", () => {
    const under = stacks[3].slice(0, -1).map((id) => ({ glazeId: id, name: names[id] }));
    const html = render(createElement(Layers.LayerNames, { layers: under, leadingOver: true }));
    assert.equal(text(html), "over Bravo over Charlie");
    assert.equal(count(html, "gl-layers__over"), 2);
  });
});

describe("LayerSwatches", () => {
  it("draws one tile per layer, the top glaze last (in front)", () => {
    for (const [n, ids] of Object.entries(stacks)) {
      const html = render(createElement(Layers.LayerSwatches, { glazeIds: ids }));
      assert.equal(count(html, "gl-layer-key__tile"), Number(n));
      assert.match(html, new RegExp(`data-count="${n}"`));
      const sources = [...html.matchAll(/src="([^"]+)"/g)].map((m) => m[1]);
      assert.equal(sources.at(-1), "/a.jpg");
      assert.equal(sources[0], `/${ids[0]}.jpg`);
    }
  });
});

describe("LayerStackEditor", () => {
  const options = Object.entries(names).map(([value, label]) => ({ value, label }));
  const editor = (ids, props = {}) =>
    render(
      createElement(Layers.LayerStackEditor, {
        layers: ids.map((id) => Layers.editorLayer(id, coats[id])),
        onChange: () => {},
        options,
        nameOf: (id) => names[id],
        ...props,
      }),
    );

  it("lists 2, 3 and 4 layers in the order applied, base first", () => {
    const roles = { 2: ["Base glaze", "Top glaze"], 3: ["Base glaze", "Layer 2", "Top glaze"], 4: ["Base glaze", "Layer 2", "Layer 3", "Top glaze"] };
    for (const [n, ids] of Object.entries(stacks)) {
      const html = editor(ids, { min: 2 });
      assert.equal(count(html, "gl-layer-editor__row"), Number(n));
      const shown = roles[n].map((role) => html.indexOf(`>${role}<`));
      assert.ok(shown.every((at, i) => at > 0 && (i === 0 || at > shown[i - 1])), `${n}: ${shown}`);
      assert.match(text(html), /Applied in this order\. Reads Alpha 2× over/);
    }
  });

  it("offers Add layer until the cap, then says so", () => {
    assert.match(editor(stacks[3]), /3 of 4 layers/);
    const full = editor(stacks[4]);
    assert.match(full, /Up to 4 layers/);
    assert.match(full, /<button[^>]*disabled=""[^>]*>.*?Add layer/s);
  });

  it("can't remove below the minimum or move past the ends", () => {
    const html = editor(stacks[2], { min: 2 });
    const disabled = (label) => new RegExp(`<button[^>]*aria-label="${label}"[^>]*disabled=""|<button[^>]*disabled=""[^>]*aria-label="${label}"`);
    assert.match(html, disabled("Remove Charlie"));
    assert.match(html, disabled("Move Charlie up, applied earlier"));
    assert.match(html, disabled("Move Alpha down, applied later"));
  });
});
