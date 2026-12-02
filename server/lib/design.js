/**
 * Design switch: the classic design (dist-classic/, built by
 * `npm run build:classic` from the commit in classic.ref) or the new one
 * (dist/), chosen per browser by the `gl-design` cookie.
 *
 *   GET /design/classic?next=/path   set the cookie, then a tiny page that
 *   GET /design/new?next=/path       unregisters the service worker, clears
 *                                    its caches and goes to `next`.
 *
 * Both designs share the API. Static files and the SPA fallback follow the
 * cookie; content-hashed /assets/* fall through to the other build so a tab
 * still open on the other design can finish loading. The classic index.html
 * gets a small "Try the new design" link. Used by server/index.js and, in
 * development, by vite.config.ts (classicDevMiddleware).
 */

import express from "express";
import fs from "fs";
import path from "path";

export const DESIGN_COOKIE = "gl-design";
export const DESIGNS = ["new", "classic"];
const ONE_YEAR_SECONDS = 365 * 24 * 60 * 60;
const ORIGIN = "https://glaze.invalid";

/** The design a request's cookies ask for: "classic" or (default) "new". */
export function designFromCookie(cookieHeader) {
  for (const part of String(cookieHeader || "").split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name === DESIGN_COOKIE) return rest.join("=").trim() === "classic" ? "classic" : "new";
  }
  return "new";
}

/** Set-Cookie value for a design (1 year, whole site, Secure in production). */
export function designCookie(design, { secure = false } = {}) {
  return [
    `${DESIGN_COOKIE}=${design}`,
    `Max-Age=${ONE_YEAR_SECONDS}`,
    "Path=/",
    "SameSite=Lax",
    "HttpOnly",
    ...(secure ? ["Secure"] : []),
  ].join("; ");
}

/**
 * A same-origin path to go to after switching, or "/". Rejects absolute and
 * protocol-relative URLs ("//evil", "/\\evil"), other schemes, control
 * characters, and the switch routes themselves.
 */
export function safeNextPath(next) {
  if (typeof next !== "string" || next.length === 0 || next.length > 2048) return "/";
  if (!next.startsWith("/") || next.startsWith("//")) return "/";
  if (/[\\\u0000-\u001f\u007f]/.test(next)) return "/";
  let url;
  try {
    url = new URL(next, ORIGIN);
  } catch {
    return "/";
  }
  if (url.origin !== ORIGIN) return "/";
  if (url.pathname === "/design" || url.pathname.startsWith("/design/")) return "/";
  return `${url.pathname}${url.search}${url.hash}`;
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

/** JSON for an inline <script>: no `</script>` or `<!--` break-outs. */
function scriptJson(value) {
  return JSON.stringify(value).replaceAll("<", "\\u003c");
}

const PAGE_STYLE =
  "body{margin:0;min-height:100vh;display:grid;place-items:center;" +
  "font:15px/1.5 system-ui,-apple-system,'Segoe UI',sans-serif;color:#44403c;background:#fafaf9}" +
  "@media (prefers-color-scheme:dark){body{color:#d6d3d1;background:#1c1917}a{color:#93c5fd}}";

/**
 * The page /design/:design returns: drops every service worker and Cache
 * Storage entry (so neither design's cached shell can come back), then
 * replaces itself with `next`.
 */
export function switchPage(design, next) {
  const label = design === "classic" ? "the classic design" : "the new design";
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Switching to ${label}…</title>
<noscript><meta http-equiv="refresh" content="0;url=${escapeHtml(next)}"></noscript>
<style>${PAGE_STYLE}</style>
</head>
<body>
<p role="status">Switching to ${label}… <a href="${escapeHtml(next)}">Continue</a></p>
<script>
(async function () {
  try {
    if ("serviceWorker" in navigator) {
      const registrations = await navigator.serviceWorker.getRegistrations();
      await Promise.all(registrations.map((registration) => registration.unregister()));
    }
    if (window.caches) {
      const keys = await caches.keys();
      await Promise.all(keys.map((key) => caches.delete(key)));
    }
  } catch (error) {
    // Switching still works: the server picks the build from the cookie.
  }
  location.replace(${scriptJson(next)});
})();
</script>
</body>
</html>
`;
}

/** The page /design/classic returns when there is no classic build to serve. */
export function classicMissingPage(next) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Classic design unavailable</title>
<style>${PAGE_STYLE}main{max-width:32rem;padding:1.5rem}code{font-size:.95em}</style>
</head>
<body>
<main>
<h1 style="font-size:1.25rem;margin:0 0 .5rem">The classic design isn’t available</h1>
<p>It hasn’t been built on this server. Run <code>npm run build:classic</code>, then try again.</p>
<p><a href="${escapeHtml(next)}">Back</a></p>
</main>
</body>
</html>
`;
}

export const CLASSIC_LINK_ID = "gl-design-switch";

/**
 * The quiet, fixed "Try the new design" link added to the classic shell. Its
 * href carries the current route when followed (the shell is static HTML).
 */
export const CLASSIC_LINK_HTML =
  `<style>#${CLASSIC_LINK_ID}:hover{background:#fff;color:#1c1917}` +
  `#${CLASSIC_LINK_ID}:focus-visible{outline:2px solid #2563eb;outline-offset:2px}` +
  `@media print{#${CLASSIC_LINK_ID}{display:none}}</style>` +
  `<a id="${CLASSIC_LINK_ID}" href="/design/new"` +
  ` onclick="this.href='/design/new?next='+encodeURIComponent(location.pathname+location.search+location.hash)"` +
  ` style="position:fixed;left:12px;bottom:calc(12px + env(safe-area-inset-bottom,0px));z-index:2147483000;` +
  `padding:6px 10px;border-radius:999px;border:1px solid rgba(68,64,60,.18);background:rgba(255,255,255,.88);` +
  `color:#57534e;font:500 12px/1.25 system-ui,-apple-system,'Segoe UI',sans-serif;text-decoration:none;` +
  `box-shadow:0 1px 2px rgba(0,0,0,.06);-webkit-backdrop-filter:blur(6px);backdrop-filter:blur(6px)">` +
  `Try the new design</a>`;

/** The classic index.html with the switch link added (once). */
export function injectClassicLink(html) {
  if (html.includes(`id="${CLASSIC_LINK_ID}"`)) return html;
  const at = html.lastIndexOf("</body>");
  return at === -1
    ? `${html}${CLASSIC_LINK_HTML}`
    : `${html.slice(0, at)}${CLASSIC_LINK_HTML}\n${html.slice(at)}`;
}

/** True when a classic build is present to serve. */
export function hasClassicBuild(classicPath) {
  return fs.existsSync(path.join(classicPath, "index.html"));
}

/** The classic shell (with the link), re-read only when the file changes. */
function classicShellReader(classicPath) {
  let cached = { mtimeMs: -1, html: "" };
  return () => {
    const file = path.join(classicPath, "index.html");
    const { mtimeMs } = fs.statSync(file);
    if (mtimeMs !== cached.mtimeMs) {
      cached = { mtimeMs, html: injectClassicLink(fs.readFileSync(file, "utf8")) };
    }
    return cached.html;
  };
}

function noCacheHeaders(res, filePath) {
  const name = path.basename(filePath);
  if (name === "sw.js" || name.endsWith(".html") || name === "manifest.webmanifest") {
    res.setHeader("Cache-Control", "no-cache");
  }
}

function sendShell(res, html) {
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache");
  res.vary("Cookie");
  res.send(html);
}

/**
 * GET /design/classic and /design/new. Mounted in every mode: in development
 * Vite proxies /design/* here.
 */
export function designSwitchRouter({ classicPath, secure = false }) {
  const router = express.Router();
  router.get("/design/:design", (req, res, next) => {
    const { design } = req.params;
    if (!DESIGNS.includes(design)) return next();
    const target = safeNextPath(req.query.next);
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Robots-Tag", "noindex");
    res.type("html");
    if (design === "classic" && !hasClassicBuild(classicPath)) {
      return res.status(503).send(classicMissingPage(target));
    }
    res.setHeader("Set-Cookie", designCookie(design, { secure }));
    res.send(switchPage(design, target));
  });
  return router;
}

/**
 * Production static files + SPA fallback for both designs.
 * Returns `{ assets, fallback }`: mount `assets` where `express.static(dist)`
 * was and `fallback` last.
 */
export function designStatic({ distPath, classicPath }) {
  const serveNew = express.static(distPath, { setHeaders: noCacheHeaders });
  // index:false so "/" reaches the fallback, which adds the switch link.
  const serveClassic = express.static(classicPath, { index: false, setHeaders: noCacheHeaders });
  const readClassicShell = classicShellReader(classicPath);
  const activeDesign = (req) =>
    designFromCookie(req.headers.cookie) === "classic" && hasClassicBuild(classicPath)
      ? "classic"
      : "new";

  const assets = (req, res, next) => {
    res.vary("Cookie");
    const classic = activeDesign(req) === "classic";
    const [primary, other] = classic ? [serveClassic, serveNew] : [serveNew, serveClassic];
    if (classic && req.path === "/index.html") return next();
    primary(req, res, (err) => {
      if (err) return next(err);
      // Hashed bundles are unique per build: safe to serve from either.
      if (req.path.startsWith("/assets/")) return other(req, res, next);
      next();
    });
  };

  const fallback = (req, res) => {
    if (activeDesign(req) === "classic") return sendShell(res, readClassicShell());
    res.vary("Cookie");
    res.setHeader("Cache-Control", "no-cache");
    res.sendFile("index.html", { root: distPath });
  };

  return { assets, fallback, activeDesign };
}

const DEV_SERVICE_WORKER =
  "self.addEventListener('install', () => self.skipWaiting());\n" +
  "self.addEventListener('activate', () => self.registration.unregister());\n";

// /uploads (no slash) is a classic page; /uploads/* are files.
const DEV_PASSTHROUGH = /^\/(api|design)(\/|$)|^\/uploads\//;

/**
 * Vite dev middleware: with the classic cookie, serve dist-classic/ (the
 * shell with the switch link for routes) instead of the dev app. No caching
 * service worker in development: it would cache Vite's unhashed modules.
 */
export function classicDevMiddleware({ classicPath }) {
  const serveClassic = express.static(classicPath, { index: false, setHeaders: noCacheHeaders });
  const readClassicShell = classicShellReader(classicPath);
  let warned = false;
  return (req, res, next) => {
    if (designFromCookie(req.headers.cookie) !== "classic") return next();
    const pathname = (req.url || "/").split("?")[0];
    if (DEV_PASSTHROUGH.test(pathname)) return next();
    if (!hasClassicBuild(classicPath)) {
      if (!warned) {
        warned = true;
        console.warn(
          "\n[design] gl-design=classic but dist-classic/ is missing. Run `npm run build:classic`, " +
            "or open /design/new to switch back.\n",
        );
      }
      res.statusCode = 503;
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      res.setHeader("Cache-Control", "no-store");
      res.end(
        classicMissingPage("/").replace(
          '<a href="/">Back</a>',
          '<a href="/design/new">Use the new design</a>',
        ),
      );
      return;
    }
    if (pathname === "/sw.js") {
      // A worker that only removes itself: the classic bundle registers
      // /sw.js, and this keeps that quiet without caching anything.
      res.statusCode = 200;
      res.setHeader("Content-Type", "text/javascript; charset=utf-8");
      res.setHeader("Cache-Control", "no-store");
      res.end(DEV_SERVICE_WORKER);
      return;
    }
    const shell = () => {
      res.statusCode = 200;
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      res.setHeader("Cache-Control", "no-cache");
      res.end(readClassicShell());
    };
    if (pathname === "/" || pathname === "/index.html") return shell();
    serveClassic(req, res, (err) => {
      if (err) return next(err);
      // Page loads are client routes; other misses (public/data, images)
      // come from the dev server's public dir.
      if (req.method === "GET" && String(req.headers.accept || "").includes("text/html")) return shell();
      next();
    });
  };
}
