import { describe, it } from "node:test";
import { strict as assert } from "node:assert";
import { invitePreview, redeemerIds, withEmails, withRedeemers } from "../invite-codes.js";

const unused = { id: "a", code: "AAAA", used_by: null, used_at: null };
const used = { id: "b", code: "BBBB", used_by: "u1", used_at: "2026-11-20T10:00:00.000Z" };
const snapshot = { ...used, id: "c", used_by: "u2", used_by_name: "Old Name", used_by_email: "old@example.com" };

describe("invite code redeemers", () => {
  it("looks up each redeemer once", () => {
    assert.deepEqual(redeemerIds([unused, used, { ...used, id: "d" }, snapshot]), ["u1", "u2"]);
  });

  it("shows the live name and email of the account that redeemed a code", () => {
    const [free, taken] = withRedeemers([unused, used], {
      profiles: new Map([["u1", { display_name: "Potter Pat" }]]),
      users: new Map([["u1", { uid: "u1", email: "pat@example.com" }]]),
    });
    assert.equal(free.redeemed_by, null);
    assert.deepEqual(taken.redeemed_by, { uid: "u1", name: "Potter Pat", email: "pat@example.com", exists: true });
  });

  it("keeps the stored identity of a redeemer whose account was deleted", () => {
    const [deleted] = withRedeemers([snapshot]);
    assert.deepEqual(deleted.redeemed_by, { uid: "u2", name: "Old Name", email: "old@example.com", exists: false });
  });
});

describe("invite link preview", () => {
  it("names the inviter of an unused code", () => {
    assert.deepEqual(invitePreview(unused, { display_name: "Austin" }), { valid: true, used: false, inviter: "Austin" });
  });

  it("says a used code is used, without naming anyone", () => {
    assert.deepEqual(invitePreview(used, { display_name: "Austin" }), { valid: false, used: true, inviter: null });
  });

  it("says an unknown code isn't valid", () => {
    assert.deepEqual(invitePreview(null), { valid: false, used: false, inviter: null });
  });
});

describe("admin people emails", () => {
  it("adds each account's email, and null when the auth record is gone", () => {
    const people = withEmails(
      [{ id: "u1", display_name: "Pat" }, { id: "u2", display_name: "Sam" }],
      new Map([["u1", { uid: "u1", email: "pat@example.com" }]]),
    );
    assert.deepEqual(people.map((p) => p.email), ["pat@example.com", null]);
  });
});
