import { expect, test, type Page } from "@playwright/test";
import {
  authenticatedJson,
  createTestPiece,
  createTestUser,
  deleteTestPiece,
  deleteTestUser,
  signIn,
  type TestUser,
} from "./helpers/collaboration-fixture";

test.setTimeout(60_000);

// Inspo: two glazes not yet planned and one already planned (PC-20).
const INDIGO = "PC-23 Indigo Float";
const OLIVE = "PC-29 Deep Olive Speckle";
const RUTILE = "PC-20 Blue Rutile";

let owner: TestUser;
let pieceId = "";

test.beforeAll(async () => {
  owner = await createTestUser("InspoPlan");
  const now = new Date().toISOString();
  pieceId = createTestPiece(owner.uid, {
    name: "Inspo plan piece",
    glazes: [{ glazeId: "amaco-pc-20", coats: 3 }],
    inspoLikes: [
      { type: "glaze", id: "amaco-pc-23", likedAt: now },
      { type: "glaze", id: "amaco-pc-29", likedAt: now },
      { type: "glaze", id: "amaco-pc-20", likedAt: now },
    ],
  }).id;
});

test.afterAll(async () => {
  deleteTestPiece(pieceId);
  await deleteTestUser(owner);
});

async function plannedGlazeIds(page: Page) {
  const response = await authenticatedJson(page, `/api/pieces/${pieceId}`);
  return (response.body.piece.glazes as Array<{ glazeId: string }>).map((g) => g.glazeId);
}

const plan = (page: Page) => page.getByRole("list", { name: "Planned glazes" });
const tile = (page: Page, name: string) =>
  page.getByRole("list", { name: "Saved inspiration" }).getByRole("listitem").filter({ hasText: name });

test("Add to plan adds a row, the tile counts it, and Undo reverts the plan", async ({ page }) => {
  await signIn(page, owner);
  await page.goto(`/pieces/${pieceId}`);

  await expect(tile(page, INDIGO).getByText("In plan")).toHaveCount(0);
  await page.getByRole("button", { name: `Add ${INDIGO} to the glaze plan` }).click();

  await expect(plan(page).getByRole("link", { name: INDIGO })).toBeVisible();
  await expect(tile(page, INDIGO).getByText("In plan", { exact: true })).toBeVisible();
  await expect.poll(() => plannedGlazeIds(page)).toEqual(["amaco-pc-20", "amaco-pc-23"]);

  await page.getByRole("button", { name: "Undo" }).click();
  await expect(plan(page).getByRole("link", { name: INDIGO })).toHaveCount(0);
  await expect(tile(page, INDIGO).getByText("In plan")).toHaveCount(0);
  await expect.poll(() => plannedGlazeIds(page)).toEqual(["amaco-pc-20"]);
});

test("the same glaze can be planned twice, and Undo removes only the new row", async ({ page }) => {
  await signIn(page, owner);
  await page.goto(`/pieces/${pieceId}`);

  // PC-20 is already planned: its button still adds, as a second row.
  await expect(tile(page, RUTILE).getByText("In plan", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: `Add ${RUTILE} to the glaze plan` }).click();
  await expect(plan(page).getByRole("listitem")).toHaveCount(2);
  await expect(tile(page, RUTILE).getByText("In plan ×2")).toBeVisible();
  await expect.poll(() => plannedGlazeIds(page)).toEqual(["amaco-pc-20", "amaco-pc-20"]);

  await page.getByRole("button", { name: "Undo" }).click();
  await expect(plan(page).getByRole("listitem")).toHaveCount(1);
  // Stored as layers, with the legacy pair mirrored for older clients.
  await expect.poll(async () => (await authenticatedJson(page, `/api/pieces/${pieceId}`)).body.piece.glazes).toEqual([
    { layers: [{ glazeId: "amaco-pc-20", coats: 3 }], glazeId: "amaco-pc-20", coats: 3 },
  ]);
});

test("Add to plan works from the keyboard", async ({ page }) => {
  await signIn(page, owner);
  await page.goto(`/pieces/${pieceId}`);

  const add = page.getByRole("button", { name: `Add ${OLIVE} to the glaze plan` });
  // Tab from the tile's link reaches its Remove button, then Add to plan.
  await tile(page, OLIVE).getByRole("link").focus();
  for (let i = 0; i < 3 && !(await add.evaluate((el) => el === document.activeElement)); i++) {
    await page.keyboard.press("Tab");
  }
  await expect(add).toBeFocused();
  await page.keyboard.press("Enter");

  await expect(plan(page).getByRole("link", { name: OLIVE })).toBeVisible();
  await expect.poll(() => plannedGlazeIds(page)).toEqual(["amaco-pc-20", "amaco-pc-29"]);
  // The button stays (adding again makes another row), and so does focus.
  await expect(add).toBeFocused();
  await page.keyboard.press("Space");
  await expect.poll(() => plannedGlazeIds(page)).toEqual(["amaco-pc-20", "amaco-pc-29", "amaco-pc-29"]);
  await expect(tile(page, OLIVE).getByText("In plan ×2")).toBeVisible();
  await page.getByRole("button", { name: "Undo" }).first().click();
  await expect.poll(() => plannedGlazeIds(page)).toEqual(["amaco-pc-20", "amaco-pc-29"]);

  await page.getByRole("button", { name: "Undo" }).first().click();
  await expect.poll(() => plannedGlazeIds(page)).toEqual(["amaco-pc-20"]);
});

async function dragTileToPlan(page: Page, name: string) {
  const from = await tile(page, name).locator(".pieces-inspo__media").boundingBox();
  const to = await page.locator("[data-inspo-drop]").boundingBox();
  if (!from || !to) throw new Error("Tile or plan not visible");
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  const steps = 12;
  for (let i = 1; i <= steps; i++) {
    await page.mouse.move(
      from.x + from.width / 2 + ((to.x + to.width / 2 - from.x - from.width / 2) * i) / steps,
      from.y + from.height / 2 + ((to.y + to.height / 2 - from.y - from.height / 2) * i) / steps,
    );
  }
}

test("dragging a tile onto the plan adds it; a click still opens the glaze", async ({ page }) => {
  await signIn(page, owner);
  await page.goto(`/pieces/${pieceId}`);

  await dragTileToPlan(page, INDIGO);
  await expect(page.locator(".pieces-plan-slot")).toHaveText(INDIGO);
  await page.mouse.up();
  await expect(plan(page).getByRole("link", { name: INDIGO })).toBeVisible();
  await expect(page).toHaveURL(`/pieces/${pieceId}`);
  await expect.poll(() => plannedGlazeIds(page)).toEqual(["amaco-pc-20", "amaco-pc-23"]);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect.poll(() => plannedGlazeIds(page)).toEqual(["amaco-pc-20"]);

  await tile(page, OLIVE).locator(".pieces-inspo__media").click();
  await expect(page).toHaveURL("/glaze/amaco-pc-29");
});

test("dropping an already-planned glaze adds another row for it", async ({ page }) => {
  await signIn(page, owner);
  await page.goto(`/pieces/${pieceId}`);

  await dragTileToPlan(page, RUTILE);
  await expect(page.locator(".pieces-plan-slot")).toHaveText(RUTILE);
  await page.mouse.up();

  await expect(plan(page).getByRole("listitem")).toHaveCount(2);
  await expect(tile(page, RUTILE).getByText("In plan ×2")).toBeVisible();
  await expect.poll(() => plannedGlazeIds(page)).toEqual(["amaco-pc-20", "amaco-pc-20"]);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect.poll(() => plannedGlazeIds(page)).toEqual(["amaco-pc-20"]);
});
