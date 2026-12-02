# Glaze Library

A catalog of pottery glazes and layered glaze combinations, with shared results,
collections and per-piece glaze plans. React + Vite client (`src/`), Express +
SQLite server (`server/`). Shared components come from `@tatious/ui`.

```sh
npm run dev          # Vite client + API server
npx tsc --noEmit -p tsconfig.app.json
npm run lint
npm run test:unit    # tests/unit/*.test.mjs
npm run test:server  # server/lib/__tests__
npm run build:classic  # the classic design into dist-classic/ (see below)
```

Deploying is covered in [DEPLOY.md](DEPLOY.md).

## Design switch (new or classic)

People can choose between the **new design** (this tree, on `@tatious/ui`)
and the **classic design** (the client production ran before the migration,
pinned in `classic.ref`). The API is shared; only the client differs.

- **Choosing:** Account settings → **Design** (New · Classic) goes to
  `/design/classic?next=<this page>`. The classic design shows a small fixed
  "Try the new design" link (bottom left) to `/design/new`.
- **`GET /design/classic` / `GET /design/new`** set the `gl-design` cookie
  (1 year, `Path=/`, `SameSite=Lax`, `HttpOnly`, `Secure` in production) and
  return a tiny page that unregisters the service worker, clears Cache
  Storage and replaces itself with `next`. `next` must be a same-origin path;
  anything else (`https://…`, `//host`, `/\host`, `/design/…`) becomes `/`.
  Without a classic build, `/design/classic` answers 503 with how to build it
  and sets nothing.
- **Serving** (`server/lib/design.js`): the cookie picks `dist-classic/` or
  `dist/` for static files, `sw.js` and the SPA fallback; the classic
  `index.html` gets the switch link added. Hashed `/assets/*` fall through to
  the other build so an open tab can finish loading. HTML, `sw.js` and the
  manifest are `no-cache` and `Vary: Cookie`.
- **Service workers:** each design has its own cache (`glaze-new-shell-v*`,
  `glaze-classic-shell-v1`; the build script renames the classic one), each
  deletes the other's on activation, neither touches `/design/*`, and the
  switch page unregisters both.
- **Development:** `npm run dev` works too. Vite proxies `/design/*` to the
  API, and with the classic cookie a Vite middleware serves `dist-classic/`
  (with a service worker that only removes itself) instead of the dev app.
  If `dist-classic/` is missing it says to run `npm run build:classic`.
- **Building:** `npm run build:classic` (`scripts/build-classic.mjs`) makes a
  temporary `git worktree` of the `glaze=` commit next to the repo
  (`../.glaze-classic-build`, or `CLASSIC_BUILD_DIR`), exports the `ui=` commit
  of the shared UI package beside it as `common/TatiousUI`, runs `npm ci` and
  the commit's own build, and moves the output to `dist-classic/`
  (gitignored, about 1.5 MB). The worktree, its `node_modules` and the scratch
  directory are removed on success, failure or Ctrl-C (peak about 600 MB).
  `deploy.sh` packages `dist-classic/` when it exists and warns otherwise.
- **Compatibility:** the classic client reads the legacy fields the server
  still mirrors (`topGlazeId`/`bottomGlazeId`, plan `glazeId`/`overGlazeId`),
  so a 3–4 layer combination shows there as "top over base". Its edits can't
  drop layers it doesn't show: an upload edit that keeps the top and base
  glazes keeps the middle layers (`keepHiddenUploadLayers`), and a plan row
  edited or swapped through the legacy pair keeps its further layers
  (`validatePlan(glazes, previous)`). Tests: `server/lib/__tests__/design.test.js`
  and the "older client" cases in `combo-layers.test.js`.
- **Retiring classic:** delete `classic.ref`, `scripts/build-classic.mjs`,
  `server/lib/design.js` (and its wiring in `server/index.js` and
  `vite.config.ts`) and the Settings panel (`src/components/DesignSwitch.tsx`).

## Layered combinations (1 to 4 layers)

A combination, a shared result (upload) and a piece's glaze plan row are all an
**ordered list of layers**, each a glaze plus its coats, up to `MAX_LAYERS` (4).
Two layers is the common case.

- **Order is application order.** `layers[0]` goes on first (the base); the last
  layer goes on top.
- **Names and ids read top first**: "PC-45 Dark Green 1× over PC-26 Blue Lagoon
  2× over PC-55 Chun Plum 2×", id `amaco-pc-45-over-pc-26-over-pc-55`. Layers
  under the top glaze drop the top glaze's brand prefix when they share it.
- **Identity is the ordered glaze list.** The same glazes in another order, or
  a subset, are a different combination. Coats belong to each entry, not the
  combination. Search, the Top/Base glaze filters (last/first layer), tags and
  "owned" (every layer's glaze) all read every layer.
- The rules live in `src/lib/comboLayers.ts` and `server/lib/comboLayers.js`
  (kept in sync; `tests/unit/combo-layers.test.mjs` checks both).

### Storage and compatibility

- Uploads store `layers_json` (`[{ glazeId, coats }]`, base first). The legacy
  `top_*` (last layer) and `bottom_*` (first layer) columns stay mirrored, so
  2-layer rows and older builds read the same.
- Plan rows store `{ label, layers, notes }`, with the legacy
  `glazeId`/`coats` (base) and `overGlazeId`/`overCoats` (second layer) fields
  mirrored for cached clients.
- The `2026-11-combo-layers` migration (run at server start, idempotent, one
  transaction) adds `uploads.layers_json` and fills it, and gives every plan
  row `layers`. 2-layer ids don't change.
- The API takes `layers` (JSON array) or the old `topGlazeId`/`bottomGlazeId`
  (+ `isSingleGlaze`) form; more than 4 layers, a missing glaze, or coats
  outside 1–10 are rejected.
- Share links: `/upload?layers=base*2,middle*1,top*2` (coats optional). The
  old `?top=…&bottom=…` and `?top=…&single=1` links still prefill.

### UI

`src/components/layers/Layers.tsx`:

- `LayerNames`: "A 2× over B 2× over C 1×"; a wrap always falls before "over".
- `LayerSwatches`: each layer's glaze tile cascading over the one before (top
  in front), one footprint for any count.
- `LayerStackEditor`: numbered steps in application order (1 = base); add,
  remove and reorder (↑ ↓ = apply earlier/later) up to the cap. Used by Share
  results and glaze plan rows.

## Catalog headers (search, sort, filters)

The Glazes and Combinations pages share one header, `CatalogToolbar`
(`src/components/filters/`). Each page describes its search, sort and filters
once (`GlazeFilterBar`, `FilterBar` → `catalogModel.ts`), so every layout has
every function.

- **Shipped (A):** search, a sort picker that shows the current order ("Name
  A–Z"; no "Sort" label) and **Filters**, which opens a side sheet on desktop
  and the bottom sheet on phones. Everything narrowing the grid shows under
  the row as a removable chip, with Reset and the count.
- **Tag and toggle chips** (`FilterChip`) keep their width when selected: the
  tick's room is always reserved and the border is one hairline in both
  states. `e2e/filter-chip-width.spec.ts` measures it.
- **Design study:** B (inline pickers + chip rail), C (facet sidebar) and the
  pre-rework bars ("current") stay in dev builds for the decision hub. Try one
  with `?study=header:B` (remembered in `localStorage["gl-study"]`; clear it or
  pass `?study=header:A` to go back). Production builds always use
  `SHIPPED_LAYOUT` in `CatalogToolbar.tsx`; after the decision, delete the
  unused layouts and `src/components/studyLegacy/`.
