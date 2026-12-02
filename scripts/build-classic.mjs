#!/usr/bin/env node
/**
 * Builds the classic design (the pre-@tatious/ui client pinned in classic.ref)
 * into dist-classic/, which the server serves to anyone with the
 * `gl-design=classic` cookie (see server/lib/design.js).
 *
 *   1. `git worktree add` the pinned Glaze commit in a scratch directory next
 *      to the repo (outside it, so the running Vite watcher never sees it).
 *   2. Export the pinned shared UI package beside it as common/TatiousUI (the
 *      commit's `file:../common/TatiousUI` dependency) and build it.
 *   3. `npm ci` the commit's locked dependencies and run its own build.
 *   4. Patch its service worker (own cache name, leaves /design/* alone) and
 *      move the output to <repo>/dist-classic.
 *   5. Always remove the worktree, its node_modules and the scratch directory,
 *      also on failure or Ctrl-C: disk is tight.
 *
 * Usage: npm run build:classic   (CLASSIC_BUILD_DIR overrides the scratch dir)
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outDir = path.join(repo, "dist-classic");
const workDir = path.resolve(
  process.env.CLASSIC_BUILD_DIR || path.join(repo, "..", ".glaze-classic-build"),
);
const appDir = path.join(workDir, "GlazeLibrary");
const uiDir = path.join(workDir, "common", "TatiousUI");

function log(message) {
  console.log(`[build:classic] ${message}`);
}

function run(cmd, args, options = {}) {
  execFileSync(cmd, args, { stdio: "inherit", ...options });
}

function readPins() {
  const pins = {};
  for (const line of fs.readFileSync(path.join(repo, "classic.ref"), "utf8").split("\n")) {
    const match = line.trim().match(/^(\w+)\s*=\s*(\S+)$/);
    if (match) pins[match[1]] = match[2];
  }
  if (!pins.glaze) throw new Error("classic.ref has no `glaze=<commit>` line.");
  return pins;
}

let cleaned = false;
function cleanup() {
  if (cleaned) return;
  cleaned = true;
  try {
    execFileSync("git", ["worktree", "remove", "--force", appDir], { cwd: repo, stdio: "ignore" });
  } catch {
    // Not created, or already gone; the prune below drops any stale record.
  }
  fs.rmSync(workDir, { recursive: true, force: true });
  try {
    execFileSync("git", ["worktree", "prune"], { cwd: repo, stdio: "ignore" });
  } catch {
    // Nothing to prune.
  }
}

for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) {
  process.on(signal, () => {
    log(`${signal}: cleaning up…`);
    cleanup();
    process.exit(130);
  });
}

/** The classic service worker, given its own cache and kept off the switch routes. */
export function patchClassicServiceWorker(source) {
  const cacheLine = /const CACHE = "glaze-shell-v\d+";/;
  const apiCheck = 'url.pathname.startsWith("/api/") ||';
  if (!cacheLine.test(source) || !source.includes(apiCheck)) {
    throw new Error("The classic sw.js changed shape; update patchClassicServiceWorker.");
  }
  return source
    .replace(cacheLine, 'const CACHE = "glaze-classic-shell-v1";')
    .replace(apiCheck, `${apiCheck}\n    url.pathname.startsWith("/design/") ||`);
}

function build() {
  const pins = readPins();
  const npmFlags = ["--no-audit", "--no-fund", "--ignore-scripts", "--loglevel=error"];
  cleanup();
  cleaned = false;
  fs.mkdirSync(workDir, { recursive: true });

  log(`Worktree of ${pins.glaze.slice(0, 7)} → ${appDir}`);
  run("git", ["worktree", "add", "--detach", "--force", appDir, pins.glaze], { cwd: repo });

  if (pins.ui) {
    const linked = fs.realpathSync(path.join(repo, "..", "common", "TatiousUI"));
    const uiRepo = execFileSync("git", ["rev-parse", "--show-toplevel"], { cwd: linked, encoding: "utf8" }).trim();
    const prefix = path.relative(uiRepo, linked);
    log(`Shared UI ${pins.ui.slice(0, 7)}:${prefix} → ${uiDir}`);
    fs.mkdirSync(uiDir, { recursive: true });
    const tar = execFileSync("git", ["archive", "--format=tar", `${pins.ui}:${prefix}`], {
      cwd: uiRepo,
      maxBuffer: 256 * 1024 * 1024,
    });
    execFileSync("tar", ["-x", "-C", uiDir], { input: tar });
    run("npm", ["ci", ...npmFlags], { cwd: uiDir });
    run("npm", ["run", "build"], { cwd: uiDir });
  } else {
    log("No ui pin: linking the current ../common");
    fs.symlinkSync(path.join(repo, "..", "common"), path.join(workDir, "common"));
  }

  // The build bakes VITE_* (Firebase config, CDN URL) in, as deploy.sh does.
  for (const name of [".env", ".env.production"]) {
    const src = path.join(repo, name);
    if (fs.existsSync(src)) fs.copyFileSync(src, path.join(appDir, name));
  }

  log("Installing the commit's locked dependencies…");
  run("npm", ["ci", ...npmFlags], { cwd: appDir });

  log("Building (NODE_ENV=production npm run build)…");
  run("npm", ["run", "build"], { cwd: appDir, env: { ...process.env, NODE_ENV: "production" } });

  const built = path.join(appDir, "dist");
  const swPath = path.join(built, "sw.js");
  fs.writeFileSync(swPath, patchClassicServiceWorker(fs.readFileSync(swPath, "utf8")));
  fs.writeFileSync(
    path.join(built, "classic-build.json"),
    `${JSON.stringify({ glaze: pins.glaze, ui: pins.ui ?? null, builtAt: new Date().toISOString() }, null, 2)}\n`,
  );

  fs.rmSync(outDir, { recursive: true, force: true });
  try {
    fs.renameSync(built, outDir);
  } catch {
    fs.cpSync(built, outDir, { recursive: true });
  }
  log(`Done → ${path.relative(repo, outDir)}/`);
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    build();
  } catch (error) {
    console.error(`[build:classic] failed: ${error.message}`);
    process.exitCode = 1;
  } finally {
    log("Removing the worktree and its node_modules…");
    cleanup();
  }
}
