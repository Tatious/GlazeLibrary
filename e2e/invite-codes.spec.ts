import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { adminAuth, adminDb } from "../server/lib/firebase-admin.js";
import {
  createTestUser,
  deleteTestUser,
  signIn,
  type TestUser,
} from "./helpers/collaboration-fixture";

// Invite surfaces show WHO redeemed each code (name, email, time), not just "used".
let admin: TestUser;
let codeId: string | undefined;
let redeemerUid: string | undefined;
const suffix = randomUUID().replaceAll("-", "").slice(0, 10);
const code = `E2E${suffix.toUpperCase()}`;
const redeemer = {
  name: `E2E Redeemer ${suffix.slice(0, 5)}`,
  email: `glaze-e2e-redeemer-${suffix}@example.com`,
  password: `GlazeE2E!${suffix}`,
};

test.beforeAll(async () => {
  admin = await createTestUser("Admin");
  await adminDb!.collection("profiles").doc(admin.uid).update({ role: "admin" });
  const ref = await adminDb!.collection("invite_codes").add({
    code,
    created_by: admin.uid,
    used_by: null,
    used_at: null,
    created_at: new Date().toISOString(),
  });
  codeId = ref.id;
});

test.afterAll(async () => {
  if (codeId) await adminDb!.collection("invite_codes").doc(codeId).delete().catch(() => {});
  if (!redeemerUid) {
    redeemerUid = await adminAuth!.getUserByEmail(redeemer.email).then((user) => user.uid, () => undefined);
  }
  if (redeemerUid) {
    await adminDb!.collection("profiles").doc(redeemerUid).delete().catch(() => {});
    await adminAuth!.deleteUser(redeemerUid).catch(() => {});
  }
  await deleteTestUser(admin);
});

test("an invite link records and shows the account that redeemed it", async ({ browser, page }) => {
  const visitor = await browser.newContext();
  try {
    const signup = await visitor.newPage();
    await signup.goto(`/signup?code=${code}`);
    await expect(signup.getByLabel("Invite code")).toHaveValue(code);
    await signup.getByLabel("Display name").fill(redeemer.name);
    await signup.getByLabel("Email").fill(redeemer.email);
    await signup.getByRole("textbox", { name: "Password", exact: true }).fill(redeemer.password);
    await signup.getByRole("button", { name: "Create account" }).click();
    await expect.poll(async () => (await adminDb!.collection("invite_codes").doc(codeId!).get()).data()?.used_by).toBeTruthy();
    const claimed = (await adminDb!.collection("invite_codes").doc(codeId!).get()).data()!;
    redeemerUid = claimed.used_by;
    expect(claimed).toMatchObject({ used_by_name: redeemer.name, used_by_email: redeemer.email });
  } finally {
    await visitor.close();
  }

  await signIn(page, admin);
  await page.goto("/admin");
  const row = page.getByRole("listitem").filter({ hasText: code });
  await expect(row.getByText("Used")).toBeVisible();
  await expect(row.getByRole("link", { name: redeemer.name })).toHaveAttribute("href", `/user/${redeemerUid}`);
  await expect(row).toContainText(redeemer.email);
});
