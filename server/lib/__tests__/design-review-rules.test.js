/**
 * Server rules added with the design review: shared results must name their
 * glazes, a piece can start at a later stage, an owner can undo removing an
 * editor, signup errors name their field, and an admin can't demote
 * themselves.
 */

import { describe, it } from "node:test";
import { strict as assert } from "node:assert";

import { missingUploadGlaze } from "../upload-validation.js";
import { initialStageRecords, isPieceStage } from "../piece-stages.js";
import { createUndoStore } from "../undo-store.js";
import { INVITE_CODE_ERROR, inviteCodeError, signupAuthError } from "../signup-errors.js";
import { roleChangeError } from "../admin-roles.js";

describe("missingUploadGlaze", () => {
  it("requires the top and bottom glaze of a layered result", () => {
    assert.equal(
      missingUploadGlaze({ topGlazeId: "", bottomGlazeId: "b", isSingleGlaze: "false" }),
      "Choose the top glaze to share.",
    );
    assert.equal(
      missingUploadGlaze({ topGlazeId: "t", bottomGlazeId: "", isSingleGlaze: "false" }),
      "Choose the bottom glaze to share.",
    );
    assert.equal(missingUploadGlaze({ topGlazeId: "t", bottomGlazeId: "b", isSingleGlaze: "false" }), null);
  });

  it("requires the glaze of a single-glaze result, and no bottom glaze", () => {
    assert.equal(missingUploadGlaze({ topGlazeId: "", isSingleGlaze: "true" }), "Choose a glaze to share.");
    assert.equal(missingUploadGlaze({ topGlazeId: "t", bottomGlazeId: "", isSingleGlaze: "true" }), null);
  });

  it("keeps older clients that mark a single glaze by an empty bottom glaze working", () => {
    assert.equal(missingUploadGlaze({ topGlazeId: "t", bottomGlazeId: "" }), null);
    assert.equal(missingUploadGlaze({ topGlazeId: "", bottomGlazeId: "" }), "Choose the top glaze to share.");
    assert.equal(missingUploadGlaze(), "Choose the top glaze to share.");
  });
});

describe("initialStageRecords", () => {
  const now = "2026-11-21T10:00:00.000Z";

  it("starts a greenware piece with no records, as before", () => {
    assert.deepEqual(initialStageRecords("greenware", now), []);
  });

  it("marks earlier stages done without a date and dates the chosen stage", () => {
    assert.deepEqual(initialStageRecords("fired", now), [
      { stage: "greenware", date: null, photos: [], notes: null },
      { stage: "bisqueware", date: null, photos: [], notes: null },
      { stage: "fired", date: now, photos: [], notes: null },
    ]);
    assert.deepEqual(initialStageRecords("bisqueware", now).map((r) => [r.stage, r.date]), [
      ["greenware", null],
      ["bisqueware", now],
    ]);
  });

  it("accepts only the three stages", () => {
    assert.ok(isPieceStage("bisqueware"));
    assert.ok(!isPieceStage("glazed"));
    assert.ok(!isPieceStage(undefined));
  });
});

describe("createUndoStore", () => {
  it("gives back what was put, once", () => {
    const store = createUndoStore();
    store.put("k", { userId: "u1", status: "accepted" });
    assert.deepEqual(store.take("k"), { userId: "u1", status: "accepted" });
    assert.equal(store.take("k"), null);
  });

  it("forgets entries after their window", () => {
    let time = 0;
    const store = createUndoStore({ ttlMs: 1000, now: () => time });
    store.put("k", "v");
    time = 999;
    store.put("other", "v");
    assert.equal(store.take("k"), "v");
    store.put("k", "v");
    time = 2500;
    assert.equal(store.take("k"), null);
    assert.equal(store.take("other"), null);
  });
});

describe("signup errors", () => {
  it("puts invite-code failures on the invite code field", () => {
    assert.deepEqual(inviteCodeError(), { error: INVITE_CODE_ERROR, field: "inviteCode" });
  });

  it("maps Firebase account errors onto their fields", () => {
    assert.equal(signupAuthError({ code: "auth/email-already-exists" }).field, "email");
    assert.equal(signupAuthError({ code: "auth/invalid-email" }).field, "email");
    assert.equal(signupAuthError({ code: "auth/invalid-password" }).field, "password");
  });

  it("leaves other failures as a page-level message, never the raw exception", () => {
    assert.deepEqual(signupAuthError({ code: "auth/internal-error", message: "Boom" }), {
      error: "Account not created. Try again in a moment.",
    });
  });
});

describe("roleChangeError", () => {
  it("lets an admin change someone else's role", () => {
    assert.equal(roleChangeError({ actorId: "a", userId: "b", newRole: "admin" }), null);
    assert.equal(roleChangeError({ actorId: "a", userId: "b", newRole: "user" }), null);
  });

  it("stops an admin removing their own admin role", () => {
    assert.equal(
      roleChangeError({ actorId: "a", userId: "a", newRole: "user" }),
      "You can't remove your own admin role",
    );
    assert.equal(roleChangeError({ actorId: "a", userId: "a", newRole: "admin" }), null);
  });

  it("rejects missing or unknown roles", () => {
    assert.ok(roleChangeError({ actorId: "a", userId: "b" }));
    assert.ok(roleChangeError({ actorId: "a", userId: "b", newRole: "owner" }));
  });
});
