/**
 * N-layer combinations on the server: the layer model (ids, validation,
 * legacy request shapes), the `2026-11-combo-layers` migration on a database
 * written by the 2-layer schema, and the upload and piece-plan APIs.
 *
 * Runs against a throwaway SQLite file. Auth is stubbed on the Firebase Admin
 * instance (no network); photos are external URLs, so nothing is stored.
 *
 * Run with: `node --test server/lib/__tests__/combo-layers.test.js`
 */

import { after, before, describe, it } from "node:test";
import { strict as assert } from "node:assert";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Database from "better-sqlite3";

import {
  MAX_LAYERS,
  comboIdForGlazes,
  layersFromUploadBody,
  makeCombinationId,
  normalizeComboId,
  normalizePlanRow,
  validateLayers,
  validatePlan,
} from "../comboLayers.js";

const testDirectory = fs.mkdtempSync(path.join(os.tmpdir(), "glaze-combo-layers-"));
const dbPath = path.join(testDirectory, "test.db");
process.env.GLAZE_DB_PATH = dbPath;
delete process.env.AZURE_STORAGE_CONNECTION_STRING;

// A database as the 2-layer schema left it: no layers_json column.
{
  const legacy = new Database(dbPath);
  legacy.exec(`
    CREATE TABLE uploads (
      id TEXT PRIMARY KEY, user_id TEXT NOT NULL, combination_id TEXT NOT NULL,
      is_single_glaze INTEGER NOT NULL DEFAULT 0, top_glaze_id TEXT, bottom_glaze_id TEXT,
      top_coats INTEGER NOT NULL DEFAULT 2, bottom_coats INTEGER NOT NULL DEFAULT 2,
      cone TEXT, clay_body TEXT, notes TEXT,
      tags_json TEXT NOT NULL DEFAULT '[]', image_urls_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL, updated_at TEXT
    );
  `);
  const insert = legacy.prepare(
    `INSERT INTO uploads (id, user_id, combination_id, is_single_glaze, top_glaze_id, bottom_glaze_id,
       top_coats, bottom_coats, cone, image_urls_json, created_at)
     VALUES (?, 'user-1', ?, ?, ?, ?, ?, ?, '6', '["https://example.test/a.jpg"]', '2026-01-01T00:00:00.000Z')`,
  );
  insert.run("legacy-pair", "amaco-c-01-over-c-47", 0, "amaco-c-01", "amaco-c-47", 3, 1);
  insert.run("legacy-single", "amaco-pc-20", 1, "amaco-pc-20", null, 2, 2);
  insert.run("legacy-verbose-id", "amaco-c-01-over-amaco-pc-20", 0, "amaco-c-01", "amaco-pc-20", 2, 2);
  legacy.close();
}

const { default: db } = await import("../db.js");
const { Migrations, Pieces, Uploads } = await import("../repositories.js");

after(() => {
  db.close();
  fs.rmSync(testDirectory, { recursive: true, force: true });
});

describe("layer model", () => {
  it("ids read top first and keep the 2-layer form", () => {
    assert.equal(comboIdForGlazes(["amaco-c-47", "amaco-c-01"]), "amaco-c-01-over-c-47");
    assert.equal(makeCombinationId("amaco-c-01", "amaco-c-47"), "amaco-c-01-over-c-47");
    assert.equal(comboIdForGlazes(["amaco-pc-20"]), "amaco-pc-20");
    assert.equal(
      comboIdForGlazes(["amaco-c-47", "amaco-pc-20", "amaco-c-01"]),
      "amaco-c-01-over-pc-20-over-c-47",
    );
    assert.equal(
      comboIdForGlazes(["mayco-sw-100", "amaco-pc-20", "amaco-c-01", "amaco-c-47"]),
      "amaco-c-47-over-c-01-over-pc-20-over-mayco-sw-100",
    );
  });

  it("an id is the ordered layer list: the same glazes in another order are another combination", () => {
    assert.notEqual(
      comboIdForGlazes(["amaco-c-47", "amaco-pc-20", "amaco-c-01"]),
      comboIdForGlazes(["amaco-pc-20", "amaco-c-47", "amaco-c-01"]),
    );
  });

  it("folds ids that repeat the brand, from older clients", () => {
    assert.equal(normalizeComboId("amaco-c-01-over-amaco-c-47"), "amaco-c-01-over-c-47");
    assert.equal(normalizeComboId("amaco-c-01-over-amaco-pc-20-over-c-47"), "amaco-c-01-over-pc-20-over-c-47");
    assert.equal(normalizeComboId("amaco-pc-20"), "amaco-pc-20");
  });

  it("validates layers up to the cap", () => {
    const four = ["a", "b", "c", "d"].map((glazeId) => ({ glazeId, coats: 1 }));
    assert.equal(MAX_LAYERS, 4);
    assert.deepEqual(validateLayers(four).layers, four);
    assert.match(validateLayers([...four, { glazeId: "e" }]).error, /at most 4 layers/);
    // The catalog has a glaze over itself (two separate dips), so that's allowed.
    assert.equal(validateLayers([{ glazeId: "a" }, { glazeId: "a" }]).error, undefined);
    assert.match(validateLayers([{ glazeId: "a", coats: 0 }]).error, /Coats/);
    assert.equal(validateLayers([{ glazeId: "a" }, { glazeId: "" }, { glazeId: "c" }]).error, "Choose the glaze for layer 2 to share.");
    assert.deepEqual(validateLayers([{ glazeId: " a " }]).layers, [{ glazeId: "a", coats: 2 }]);
  });

  it("reads layers or the legacy top/bottom pair from an upload request", () => {
    assert.deepEqual(layersFromUploadBody({ layers: '[{"glazeId":"b","coats":3},{"glazeId":"t","coats":1}]' }).layers, [
      { glazeId: "b", coats: 3 },
      { glazeId: "t", coats: 1 },
    ]);
    assert.deepEqual(
      layersFromUploadBody({ topGlazeId: "t", bottomGlazeId: "b", topCoats: "1", bottomCoats: "3", isSingleGlaze: "false" }).layers,
      [{ glazeId: "b", coats: 3 }, { glazeId: "t", coats: 1 }],
    );
    assert.deepEqual(layersFromUploadBody({ topGlazeId: "t", bottomGlazeId: "", isSingleGlaze: "true" }).layers, [
      { glazeId: "t", coats: 2 },
    ]);
    assert.equal(layersFromUploadBody({ topGlazeId: "t", bottomGlazeId: "" , isSingleGlaze: "false" }).error, "Choose the bottom glaze to share.");
    assert.equal(layersFromUploadBody({}).layers, null);
    assert.match(layersFromUploadBody({ layers: "not json" }).error, /list of glazes/);
  });

  it("normalizes plan rows to layers and mirrors the legacy pair", () => {
    assert.deepEqual(normalizePlanRow({ label: "Outside", glazeId: "b", coats: 2, overGlazeId: "t", overCoats: 1 }), {
      label: "Outside",
      layers: [{ glazeId: "b", coats: 2 }, { glazeId: "t", coats: 1 }],
      glazeId: "b",
      coats: 2,
      overGlazeId: "t",
      overCoats: 1,
    });
    const three = normalizePlanRow({ layers: [{ glazeId: "b", coats: 2 }, { glazeId: "m", coats: 1 }, { glazeId: "t", coats: 3 }] });
    assert.equal(three.layers.length, 3);
    assert.equal(three.glazeId, "b");
    assert.equal(three.overGlazeId, "m");
    assert.match(validatePlan([{ layers: [1, 2, 3, 4, 5].map((n) => ({ glazeId: `g${n}` })) }]).error, /at most 4/);
    assert.equal(validatePlan([{ layers: [{ glazeId: "" }] }]).error, "Choose a glaze.");
  });
});

describe("2026-11-combo-layers migration", () => {
  before(() => {
    // A plan row and an inspo-less piece as the 2-layer schema stored them.
    db.prepare(
      `INSERT INTO pieces (id, user_id, name, glazes_json, created_at, updated_at)
       VALUES ('legacy-piece', 'user-1', 'Jar', ?, '2026-01-01', '2026-01-01')`,
    ).run(
      JSON.stringify([
        { label: "Inside", glazeId: "amaco-pc-20", coats: 3 },
        { label: "Outside", glazeId: "amaco-c-47", coats: 2, overGlazeId: "amaco-c-01", overCoats: 1, notes: "Dip" },
      ]),
    );
  });

  it("adds the column and writes every upload's layers from its columns", () => {
    const counts = Migrations.addComboLayers();
    assert.deepEqual(counts, { uploads: 3, pieces: 1 });
    const columns = db.prepare("PRAGMA table_info(uploads)").all().map((column) => column.name);
    assert.ok(columns.includes("layers_json"));
    const stored = (id) => JSON.parse(db.prepare("SELECT layers_json FROM uploads WHERE id = ?").get(id).layers_json);
    assert.deepEqual(stored("legacy-pair"), [{ glazeId: "amaco-c-47", coats: 1 }, { glazeId: "amaco-c-01", coats: 3 }]);
    assert.deepEqual(stored("legacy-single"), [{ glazeId: "amaco-pc-20", coats: 2 }]);
  });

  it("keeps 2-layer records reading exactly as before (ids and legacy fields round-trip)", () => {
    const pair = Uploads.get("legacy-pair");
    assert.equal(pair.combinationId, "amaco-c-01-over-c-47");
    assert.equal(pair.topGlazeId, "amaco-c-01");
    assert.equal(pair.bottomGlazeId, "amaco-c-47");
    assert.equal(pair.topCoats, 3);
    assert.equal(pair.bottomCoats, 1);
    assert.equal(pair.isSingleGlaze, undefined);
    const single = Uploads.get("legacy-single");
    assert.equal(single.bottomGlazeId, null);
    assert.equal(single.isSingleGlaze, true);

    // A legacy-shaped edit still lands on the same row and id.
    Uploads.update("legacy-pair", { notes: "Edited" });
    const raw = db.prepare("SELECT * FROM uploads WHERE id = 'legacy-pair'").get();
    assert.equal(raw.top_glaze_id, "amaco-c-01");
    assert.equal(raw.bottom_glaze_id, "amaco-c-47");
    assert.equal(raw.combination_id, "amaco-c-01-over-c-47");
  });

  it("gives plan rows layers and keeps the legacy pair mirrored", () => {
    const piece = Pieces.get("legacy-piece");
    assert.deepEqual(piece.glazes[1], {
      label: "Outside",
      layers: [{ glazeId: "amaco-c-47", coats: 2 }, { glazeId: "amaco-c-01", coats: 1 }],
      notes: "Dip",
      glazeId: "amaco-c-47",
      coats: 2,
      overGlazeId: "amaco-c-01",
      overCoats: 1,
    });
    const raw = JSON.parse(db.prepare("SELECT glazes_json FROM pieces WHERE id = 'legacy-piece'").get().glazes_json);
    assert.ok(raw.every((row) => Array.isArray(row.layers)));
  });

  it("runs once", () => {
    assert.deepEqual(Migrations.addComboLayers(), { uploads: 0, pieces: 0 });
  });

  it("stores and reads back 3 and 4 layers", () => {
    const layers = [
      { glazeId: "amaco-c-47", coats: 2 },
      { glazeId: "amaco-pc-20", coats: 1 },
      { glazeId: "amaco-c-01", coats: 2 },
      { glazeId: "amaco-pc-56", coats: 1 },
    ];
    const saved = Uploads.insert({
      id: "four",
      userId: "user-1",
      combinationId: comboIdForGlazes(layers.map((layer) => layer.glazeId)),
      layers,
      tags: [],
      imageUrls: [],
      createdAt: "2026-02-01T00:00:00.000Z",
    });
    assert.deepEqual(saved.layers, layers);
    assert.equal(saved.topGlazeId, "amaco-pc-56");
    assert.equal(saved.bottomGlazeId, "amaco-c-47");
    assert.equal(saved.combinationId, "amaco-pc-56-over-c-01-over-pc-20-over-c-47");
    Uploads.delete("four");
  });
});

describe("upload and plan APIs", () => {
  let server;
  let base = "";
  let skip = false;

  before(async () => {
    const { adminAuth } = await import("../firebase-admin.js");
    if (!adminAuth) {
      skip = true;
      return;
    }
    // Every bearer token is its own uid; no Firebase call is made.
    adminAuth.verifyIdToken = async (token) => ({ uid: token });
    const { default: express } = await import("express");
    const { default: uploadRoutes } = await import("../../routes/uploads.js");
    const { default: piecesRoutes } = await import("../../routes/pieces.js");
    const app = express();
    app.use(express.json());
    app.use("/api", uploadRoutes);
    app.use("/api/pieces", piecesRoutes);
    await new Promise((resolve) => {
      server = app.listen(0, "127.0.0.1", resolve);
    });
    base = `http://127.0.0.1:${server.address().port}`;
    Pieces.insert({
      id: "api-piece",
      userId: "owner-1",
      name: "Bowl",
      currentStage: "fired",
      stageRecords: [],
      glazes: [],
      publishedEntries: [],
      isArchived: false,
      createdAt: "2026-01-01",
      updatedAt: "2026-01-01",
    });
  });

  after(() => server?.close());

  const share = (fields, uid = "owner-1", method = "POST", url = "/api/upload") => {
    const form = new FormData();
    form.append("slotOrder", JSON.stringify([{ t: "e", u: "https://example.test/fired.jpg" }]));
    for (const [key, value] of Object.entries(fields)) form.append(key, value);
    return fetch(`${base}${url}`, { method, headers: { Authorization: `Bearer ${uid}` }, body: form });
  };
  const putPlan = (glazes) =>
    fetch(`${base}/api/pieces/api-piece`, {
      method: "PUT",
      headers: { Authorization: "Bearer owner-1", "Content-Type": "application/json" },
      body: JSON.stringify({ glazes }),
    });

  it("shares a 3-layer result under its ordered id", async (t) => {
    if (skip) return t.skip("Firebase Admin is not configured");
    const layers = [
      { glazeId: "amaco-c-47", coats: 2 },
      { glazeId: "amaco-pc-20", coats: 1 },
      { glazeId: "amaco-c-01", coats: 2 },
    ];
    const response = await share({ layers: JSON.stringify(layers), cone: "6", pieceId: "api-piece" });
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.combinationId, "amaco-c-01-over-pc-20-over-c-47");
    assert.deepEqual(body.combination.layers, layers);
    assert.equal(body.isSingleGlaze, false);
    assert.deepEqual(Pieces.get("api-piece").publishedEntries.at(-1), {
      comboId: "amaco-c-01-over-pc-20-over-c-47",
      entryId: body.entryId,
    });

    const list = await (await fetch(`${base}/api/user-combinations`)).json();
    const listed = list.combinations.find((entry) => entry.id === body.entryId);
    assert.deepEqual(listed.layers, layers);
    assert.equal(listed.topGlazeId, "amaco-c-01");
    assert.equal(listed.bottomGlazeId, "amaco-c-47");
  });

  it("still takes the legacy top/bottom form from an older client", async (t) => {
    if (skip) return t.skip("Firebase Admin is not configured");
    const response = await share({
      topGlazeId: "amaco-c-01",
      bottomGlazeId: "amaco-c-47",
      isSingleGlaze: "false",
      topCoats: "3",
      bottomCoats: "1",
    });
    const body = await response.json();
    assert.equal(body.combinationId, "amaco-c-01-over-c-47");
    assert.deepEqual(body.combination.layers, [{ glazeId: "amaco-c-47", coats: 1 }, { glazeId: "amaco-c-01", coats: 3 }]);
  });

  it("rejects more than the cap, or a missing layer glaze", async (t) => {
    if (skip) return t.skip("Firebase Admin is not configured");
    const five = ["a", "b", "c", "d", "e"].map((glazeId) => ({ glazeId }));
    const tooMany = await share({ layers: JSON.stringify(five) });
    assert.equal(tooMany.status, 400);
    assert.match((await tooMany.json()).error, /at most 4 layers/);
    const missing = await share({ layers: JSON.stringify([{ glazeId: "a" }, { glazeId: "" }]) });
    assert.equal(missing.status, 400);
    assert.equal((await missing.json()).error, "Choose the top glaze to share.");
  });

  it("re-files an edited result under its new layers", async (t) => {
    if (skip) return t.skip("Firebase Admin is not configured");
    const created = await (await share({ layers: JSON.stringify([{ glazeId: "amaco-c-47" }, { glazeId: "amaco-c-01" }]) })).json();
    const edited = await share(
      { layers: JSON.stringify([{ glazeId: "amaco-c-47" }, { glazeId: "amaco-pc-20" }, { glazeId: "amaco-c-01" }, { glazeId: "amaco-pc-56" }]) },
      "owner-1",
      "PUT",
      `/api/user-combinations/${created.entryId}`,
    );
    assert.equal(edited.status, 200);
    const body = await edited.json();
    assert.equal(body.combinationId, "amaco-pc-56-over-c-01-over-pc-20-over-c-47");
    assert.equal(body.entry.layers.length, 4);
  });

  it("an older client's top/bottom edit of a 3-layer result keeps the middle layer", async (t) => {
    if (skip) return t.skip("Firebase Admin is not configured");
    const layers = [{ glazeId: "amaco-c-47" }, { glazeId: "amaco-pc-20" }, { glazeId: "amaco-c-01" }];
    const created = await (await share({ layers: JSON.stringify(layers) })).json();
    const url = `/api/user-combinations/${created.entryId}`;
    // The classic form always sends both glazes and coats.
    const classic = { topGlazeId: "amaco-c-01", bottomGlazeId: "amaco-c-47", topCoats: "3", bottomCoats: "1", notes: "Edited" };
    const kept = await (await share(classic, "owner-1", "PUT", url)).json();
    assert.deepEqual(kept.entry.layers, [
      { glazeId: "amaco-c-47", coats: 1 },
      { glazeId: "amaco-pc-20", coats: 2 },
      { glazeId: "amaco-c-01", coats: 3 },
    ]);
    assert.equal(kept.combinationId, "amaco-c-01-over-pc-20-over-c-47");
    // Naming other glazes is a real change: the result becomes that pair.
    const changed = await (await share({ ...classic, topGlazeId: "amaco-pc-56" }, "owner-1", "PUT", url)).json();
    assert.equal(changed.combinationId, "amaco-pc-56-over-c-47");
    assert.equal(changed.entry.layers.length, 2);
  });

  it("applies an older client's pair edits to plan rows without dropping further layers", async (t) => {
    if (skip) return t.skip("Firebase Admin is not configured");
    const three = [{ glazeId: "amaco-c-47", coats: 2 }, { glazeId: "amaco-pc-20", coats: 1 }, { glazeId: "amaco-c-01", coats: 2 }];
    const pair = [{ glazeId: "amaco-c-47", coats: 2 }, { glazeId: "amaco-c-01", coats: 1 }];
    const { piece } = await (await putPlan([{ label: "Outside", layers: three }, { label: "Rim", layers: pair }])).json();

    // Classic "swap": the stored row spread back with its pair flipped.
    const swapped = { ...piece.glazes[1], glazeId: "amaco-c-01", coats: 1, overGlazeId: "amaco-c-47", overCoats: 2 };
    // Classic edit form: a fresh pair-only row naming the same first two glazes.
    const edited = { label: "Outside", glazeId: "amaco-c-47", coats: 3, overGlazeId: "amaco-pc-20", overCoats: 1, notes: "Thin" };
    const saved = (await (await putPlan([edited, swapped])).json()).piece;
    assert.deepEqual(saved.glazes[0].layers, [{ glazeId: "amaco-c-47", coats: 3 }, { glazeId: "amaco-pc-20", coats: 1 }, { glazeId: "amaco-c-01", coats: 2 }]);
    assert.equal(saved.glazes[0].notes, "Thin");
    assert.deepEqual(saved.glazes[1].layers, [{ glazeId: "amaco-c-01", coats: 1 }, { glazeId: "amaco-c-47", coats: 2 }]);

    // Round-tripping stored rows unchanged (and new clients' layers-only rows) change nothing.
    const again = (await (await putPlan(saved.glazes)).json()).piece;
    assert.deepEqual(again.glazes, saved.glazes);
    await putPlan([]);
  });

  it("saves plan rows with 1 to 4 layers and reads legacy rows as layers", async (t) => {
    if (skip) return t.skip("Firebase Admin is not configured");
    const response = await putPlan([
      { label: "Inside", glazeId: "amaco-pc-20", coats: 3 },
      { label: "Outside", layers: [{ glazeId: "amaco-c-47", coats: 2 }, { glazeId: "amaco-pc-20", coats: 1 }, { glazeId: "amaco-c-01", coats: 2 }] },
    ]);
    assert.equal(response.status, 200);
    const { piece } = await response.json();
    assert.deepEqual(piece.glazes[0].layers, [{ glazeId: "amaco-pc-20", coats: 3 }]);
    assert.equal(piece.glazes[1].layers.length, 3);
    assert.equal(piece.glazes[1].overGlazeId, "amaco-pc-20");

    const tooMany = await putPlan([{ layers: ["a", "b", "c", "d", "e"].map((glazeId) => ({ glazeId })) }]);
    assert.equal(tooMany.status, 400);
    assert.equal(Pieces.get("api-piece").glazes.length, 2);
  });
});
