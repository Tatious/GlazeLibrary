import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react-swc";
import tailwindcss from "@tailwindcss/vite";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { classicDevMiddleware } from "./server/lib/design.js";

const rootDir = path.dirname(fileURLToPath(import.meta.url));
const SITE_PORT = 5178;
const API_PORT = 3006;

// In production `publicDir` is false (keeps the multi-MB public/images tree
// out of dist/), so Vite doesn't copy the PWA files. Copy just the small PWA
// asset set into dist/ so the manifest, icons and service worker ship and are
// served from stable, same-origin root paths.
function copyPwaAssets(): Plugin {
  const files = [
    "manifest.webmanifest",
    "favicon.svg",
    "apple-touch-icon.png",
    "og.png",
    "sw.js",
    "icon.svg",
    "icons/icon-192.png",
    "icons/icon-512.png",
    "icons/icon-maskable-512.png",
  ];
  return {
    name: "copy-pwa-assets",
    apply: "build",
    closeBundle() {
      const outDir = path.resolve(rootDir, "dist");
      for (const rel of files) {
        const src = path.resolve(rootDir, "public", rel);
        if (!fs.existsSync(src)) continue;
        const dest = path.resolve(outDir, rel);
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        fs.copyFileSync(src, dest);
      }
    },
  };
}

// @tatious/ui is a linked package. Its JS is served as source, so it updates
// live, but Tailwind inlines its stylesheet into src/index.css and keeps one
// compiler per stylesheet, rebuilt only when a file it recorded changes. The
// package build deletes dist/ before writing it again: if the open page asks
// for index.css in that gap (Vite's own HMR does, when a watched sheet is
// unlinked), the compile fails, Tailwind keeps its previous compiler and now
// tracks only index.css, and Glaze serves the old system stylesheet until a
// restart. So once the build has written every sheet again, move index.css's
// mtime (the one dependency a failed compile still tracks) to force a full
// recompile, invalidate it and reload.
const SHARED_SHEETS = ["tailwind.css", "styles.css", "tokens.css", "components.css", "choice-select.css"];

function watchSharedStyles(): Plugin {
  return {
    name: "watch-shared-styles",
    apply: "serve",
    configureServer(server) {
      let distDir: string;
      try {
        distDir = fs.realpathSync(path.resolve(rootDir, "node_modules/@tatious/ui/dist"));
      } catch {
        return;
      }
      const entry = path.resolve(rootDir, "src/index.css");
      server.watcher.add(distDir);
      let timer: ReturnType<typeof setTimeout> | undefined;
      const refresh = () => {
        // Mid-build: wait for the last sheet (its own event schedules the refresh).
        if (!SHARED_SHEETS.every((name) => fs.existsSync(path.join(distDir, name)))) return;
        const now = new Date();
        fs.utimesSync(entry, now, now);
        for (const mod of server.moduleGraph.getModulesByFile(entry) ?? []) {
          server.moduleGraph.invalidateModule(mod);
        }
        server.ws.send({ type: "full-reload" });
      };
      const onChange = (file: string) => {
        if (!file.startsWith(distDir) || !file.endsWith(".css")) return;
        // A package build rewrites several files at once; refresh once, after the last.
        clearTimeout(timer);
        timer = setTimeout(refresh, 300);
      };
      server.watcher.on("change", onChange);
      server.watcher.on("add", onChange);
      server.watcher.on("unlink", onChange);
    },
  };
}

// Design switch in development: with the `gl-design=classic` cookie (set by
// /design/classic, proxied to the API server) serve the prebuilt classic
// design from dist-classic/ instead of the dev app, or a page explaining how
// to build it. Registered before Vite's own middleware.
function classicDesign(): Plugin {
  return {
    name: "classic-design",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use(classicDevMiddleware({ classicPath: path.resolve(rootDir, "dist-classic") }));
    },
  };
}

// All /api/* requests are proxied to the Express server (server/index.js).
// /api/config used to be served by a dev-only Vite middleware that wrote to
// src/config/my-glazes.json; that file (and the global-config bug it caused)
// have been replaced by the SQLite-backed /api/config route.
const apiProxy = {
  target: `http://localhost:${API_PORT}`,
  changeOrigin: true,
};

export default defineConfig({
  plugins: [react(), tailwindcss(), copyPwaAssets(), watchSharedStyles(), classicDesign()],
  // @tatious/ui is a linked workspace package with its own development
  // node_modules. Without dedupe, production builds can bundle that package's
  // React alongside this app's React, causing an invalid-hook-call blank page.
  resolve: {
    dedupe: ["react", "react-dom"],
  },
  // Don't copy large static assets - they're served from Azure CDN in production
  publicDir: process.env.NODE_ENV === "production" ? false : "public",
  server: {
    port: SITE_PORT,
    strictPort: true,
    proxy: {
      "/api/upload": apiProxy,
      "/api/user-combinations": apiProxy,
      "/api/collections": apiProxy,
      "/api/pieces": apiProxy,
      "/api/admin": apiProxy,
      "/api/auth": apiProxy,
      "/api/config": apiProxy,
      "/api/inventory": apiProxy,
      "/api/profile": apiProxy,
      "/api/account": apiProxy,
      "/uploads": apiProxy,
      "/design": apiProxy,
    },
  },
});
