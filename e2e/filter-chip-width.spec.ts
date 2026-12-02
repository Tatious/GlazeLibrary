import { expect, test, type Locator } from "@playwright/test";

/**
 * Selecting a tag never changes its width or moves its neighbours: the tick's
 * room is reserved and the edge is one hairline in both states.
 */

const box = async (locator: Locator) => {
  const rect = await locator.boundingBox();
  if (!rect) throw new Error("Chip is not visible");
  return rect;
};

/** The box once the sheet has stopped sliding in. */
const settledBox = async (locator: Locator) => {
  let last = await box(locator);
  for (let i = 0; i < 40; i++) {
    await locator.page().waitForTimeout(50);
    const next = await box(locator);
    if (next.x === last.x && next.y === last.y) return next;
    last = next;
  }
  return last;
};

test("a tag chip keeps its width, border and neighbours when selected", async ({ page }) => {
  await page.goto("/combinations");
  await page.getByRole("button", { name: /^Filters/ }).click();

  const tags = page.getByRole("dialog", { name: "Filters" }).locator(".gl-tag-group__chips").first();
  const chip = tags.getByRole("button").first();
  const neighbour = tags.getByRole("button").nth(1);
  await expect(chip).toHaveAttribute("aria-pressed", "false");

  const before = await settledBox(chip);
  const neighbourBefore = await settledBox(neighbour);
  const borderBefore = await chip.evaluate((el) => getComputedStyle(el).borderLeftWidth);

  await chip.click();
  await expect(chip).toHaveAttribute("aria-pressed", "true");
  // Let the label settle (it slides across the reserved tick room).
  await page.waitForTimeout(300);

  const after = await box(chip);
  const neighbourAfter = await box(neighbour);
  expect(after.width).toBeCloseTo(before.width, 1);
  expect(after.height).toBeCloseTo(before.height, 1);
  expect(neighbourAfter.x).toBeCloseTo(neighbourBefore.x, 1);
  expect(neighbourAfter.y).toBeCloseTo(neighbourBefore.y, 1);
  expect(await chip.evaluate((el) => getComputedStyle(el).borderLeftWidth)).toBe(borderBefore);

  await chip.click();
  await expect(chip).toHaveAttribute("aria-pressed", "false");
  expect((await box(chip)).width).toBeCloseTo(before.width, 1);
});
