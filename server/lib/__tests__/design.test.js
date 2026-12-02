/**
 * Design switch (server/lib/design.js): the cookie, `next` redirect safety,
 * the switch page, which build static files and the SPA fallback come from,
 * the "Try the new design" link in the classic shell, and the dev middleware.
 *
 * Uses tiny fixture builds in .test-tmp/ (removed afterwards).
 * Run with: `node --test server/lib/__tests__/design.test.js`
 */

import { after, before, describe, it } from "node:test";
import { strict as assert } from "node:assert";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";

import {
  CLASSIC_LINK_ID,
  classicDevMiddleware,
  designCookie,
  designFromCookie,
  designStatic,
  designSwitchRouter,
  injectClassicLink,
  safeNextPath,
  switchPage,
} from "../design.js";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const root = path.join(repo, ".test-tmp", `design-${process.pid}`);
const distPath = path.join(root, "dist");
const classicPath = path.join(root, "dist-classic");

function write(file, content) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
}

write(path.join(distPath, "index.html"), "<!doctype html><html><body><div id=root>NEW</div></body></html>");
write(path.join(distPath, "sw.js"), "// new sw");
write(path.join(distPath, "assets", "new-1.js"), "console.log('new')");
write(path.join(classicPath, "index.html"), "<!doctype html><html><body><div id=root>CLASSIC</div></body></html>");
write(path.join(classicPath, "sw.js"), "// classic sw");
write(path.join(classicPath, "assets", "classic-1.js"), "console.log('classic')");

after(() => fs.rmSync(root, { recursive: true, force: true }));

describe("cookie and redirect helpers", () => {
  it("reads the design cookie, defaulting to new", () => {
    assert.equal(designFromCookie(undefined), "new");
    assert.equal(designFromCookie("a=1; gl-design=classic; b=2"), "classic");
    assert.equal(designFromCookie("gl-design=new"), "new");
    assert.equal(designFromCookie("gl-design=bogus"), "new");
  });

  it("sets a year-long, site-wide, Lax cookie, Secure only when asked", () => {
    const dev = designCookie("classic");
    assert.match(dev, /^gl-design=classic; /);
    assert.match(dev, /Max-Age=31536000/);
    assert.match(dev, /Path=\//);
    assert.match(dev, /SameSite=Lax/);
    assert.doesNotMatch(dev, /Secure/);
    assert.match(designCookie("new", { secure: true }), /; Secure$/);
  });

  it("only follows same-origin paths", () => {
    assert.equal(safeNextPath("/glazes?brand=amaco#top"), "/glazes?brand=amaco#top");
    assert.equal(safeNextPath("/settings"), "/settings");
    for (const unsafe of [
      undefined,
      "",
      "https://evil.example/",
      "//evil.example/x",
      "/\\evil.example",
      "\\\\evil.example",
      "javascript:alert(1)",
      "glazes",
      "/a\nb",
      "/design/classic",
      ["/x"],
    ]) {
      assert.equal(safeNextPath(unsafe), "/", String(unsafe));
    }
  });

  it("the switch page clears service workers and caches, then replaces itself", () => {
    const html = switchPage("classic", '/x?q="</script><b>');
    assert.match(html, /getRegistrations\(\)/);
    assert.match(html, /registration\.unregister\(\)/);
    assert.match(html, /caches\.delete/);
    assert.match(html, /location\.replace\(/);
    assert.doesNotMatch(html, /<\/script><b>/);
    assert.doesNotMatch(html, /href="\/x\?q="</);
  });

  it("adds the switch link to the classic shell once, keyboard-reachable", () => {
    const html = injectClassicLink("<html><body><div id=root></div></body></html>");
    assert.equal(html.match(new RegExp(`id="${CLASSIC_LINK_ID}"`, "g")).length, 1);
    assert.match(html, /<a id="gl-design-switch" href="\/design\/new"[^>]*>Try the new design<\/a>\s*<\/body>/);
    assert.doesNotMatch(html, /tabindex="-1"/);
    assert.match(html, /:focus-visible/);
    assert.equal(injectClassicLink(html), html);
  });
});

function listen(app) {
  return new Promise((resolve) => {
    const server = app.listen(0, "127.0.0.1", () => resolve(server));
  });
}

describe("production routing", () => {
  let server;
  let base;
  let missingServer;
  let missingBase;

  before(async () => {
    const app = express();
    const designs = designStatic({ distPath, classicPath });
    app.use(designSwitchRouter({ classicPath, secure: true }));
    app.get("/api/health", (_req, res) => res.json({ ok: true }));
    app.use(designs.assets);
    app.use(designs.fallback);
    server = await listen(app);
    base = `http://127.0.0.1:${server.address().port}`;

    const noClassic = express();
    const missing = path.join(root, "absent");
    const designsMissing = designStatic({ distPath, classicPath: missing });
    noClassic.use(designSwitchRouter({ classicPath: missing }));
    noClassic.use(designsMissing.assets);
    noClassic.use(designsMissing.fallback);
    missingServer = await listen(noClassic);
    missingBase = `http://127.0.0.1:${missingServer.address().port}`;
  });

  after(() => {
    server?.close();
    missingServer?.close();
  });

  const get = (url, cookie, origin = base) =>
    fetch(`${origin}${url}`, { headers: cookie ? { Cookie: `gl-design=${cookie}` } : {}, redirect: "manual" });

  it("/design/classic sets the cookie and sends the switch page toward a safe next", async () => {
    const res = await get("/design/classic?next=%2Fglazes%3Fq%3D1");
    assert.equal(res.status, 200);
    assert.match(res.headers.get("set-cookie"), /^gl-design=classic; Max-Age=31536000; Path=\/; SameSite=Lax; HttpOnly; Secure$/);
    assert.equal(res.headers.get("cache-control"), "no-store");
    const html = await res.text();
    assert.match(html, /location\.replace\("\/glazes\?q=1"\)/);

    const evil = await (await get("/design/new?next=https%3A%2F%2Fevil.example")).text();
    assert.match(evil, /location\.replace\("\/"\)/);
    assert.doesNotMatch(evil, /evil\.example/);
  });

  it("other /design paths are not switches", async () => {
    const res = await get("/design/purple");
    assert.equal(res.headers.get("set-cookie"), null);
  });

  it("serves each design's shell, files and service worker by cookie", async () => {
    assert.match(await (await get("/")).text(), /NEW/);
    assert.match(await (await get("/glazes/amaco-c-01")).text(), /NEW/);
    assert.doesNotMatch(await (await get("/")).text(), new RegExp(CLASSIC_LINK_ID));
    assert.equal(await (await get("/sw.js")).text(), "// new sw");

    for (const url of ["/", "/index.html", "/combination/a-over-b"]) {
      const res = await get(url, "classic");
      const html = await res.text();
      assert.match(html, /CLASSIC/, url);
      assert.match(html, new RegExp(`id="${CLASSIC_LINK_ID}"`), url);
      assert.equal(res.headers.get("cache-control"), "no-cache");
      assert.match(res.headers.get("vary"), /Cookie/);
    }
    assert.equal(await (await get("/sw.js", "classic")).text(), "// classic sw");
    assert.match((await get("/sw.js", "classic")).headers.get("cache-control"), /no-cache/);
  });

  it("hashed bundles load from either build; the API is shared", async () => {
    assert.equal((await get("/assets/classic-1.js")).status, 200);
    assert.equal((await get("/assets/new-1.js", "classic")).status, 200);
    assert.deepEqual(await (await get("/api/health", "classic")).json(), { ok: true });
  });

  it("without a classic build: no switch to classic, and the cookie falls back to new", async () => {
    const res = await get("/design/classic?next=/x", undefined, missingBase);
    assert.equal(res.status, 503);
    assert.equal(res.headers.get("set-cookie"), null);
    assert.match(await res.text(), /npm run build:classic/);
    assert.match(await (await get("/", "classic", missingBase)).text(), /NEW/);
  });
});

describe("development middleware", () => {
  let server;
  let base;
  let missingServer;
  let missingBase;

  const devServer = async (dir) => {
    const middleware = classicDevMiddleware({ classicPath: dir });
    const server = http.createServer((req, res) =>
      middleware(req, res, () => {
        res.end("VITE");
      }),
    );
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    return server;
  };

  before(async () => {
    server = await devServer(classicPath);
    base = `http://127.0.0.1:${server.address().port}`;
    missingServer = await devServer(path.join(root, "absent"));
    missingBase = `http://127.0.0.1:${missingServer.address().port}`;
  });

  after(() => {
    server?.close();
    missingServer?.close();
  });

  const get = (origin, url, cookie, accept = "text/html") =>
    fetch(`${origin}${url}`, { headers: { Accept: accept, ...(cookie && { Cookie: `gl-design=${cookie}` }) } });

  it("leaves the new design, the API and the switch routes to Vite", async () => {
    assert.equal(await (await get(base, "/")).text(), "VITE");
    for (const url of ["/api/glazes", "/design/new", "/uploads/a.jpg"]) {
      assert.equal(await (await get(base, url, "classic")).text(), "VITE", url);
    }
  });

  it("serves the classic shell with the link, its assets, and no caching service worker", async () => {
    const html = await (await get(base, "/pieces/p1", "classic")).text();
    assert.match(html, /CLASSIC/);
    assert.match(await (await get(base, "/uploads", "classic")).text(), /CLASSIC/);
    assert.match(html, new RegExp(CLASSIC_LINK_ID));
    assert.equal(await (await get(base, "/assets/classic-1.js", "classic", "*/*")).text(), "console.log('classic')");
    const sw = await (await get(base, "/sw.js", "classic", "*/*")).text();
    assert.match(sw, /registration\.unregister\(\)/);
    assert.doesNotMatch(sw, /fetch|caches/);
    assert.equal(await (await get(base, "/data/glazes.json", "classic", "application/json")).text(), "VITE");
  });

  it("explains how to build classic when it's missing", async () => {
    const res = await get(missingBase, "/", "classic");
    assert.equal(res.status, 503);
    const html = await res.text();
    assert.match(html, /npm run build:classic/);
    assert.match(html, /href="\/design\/new"/);
  });
});
