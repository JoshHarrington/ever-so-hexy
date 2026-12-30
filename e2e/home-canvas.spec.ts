import { expect, test, type Page } from "@playwright/test";
import { DEFAULT_ZOOM_LEVEL, HEX_ZOOM_LEVEL } from "../src/lib/constants";
import { getCanvasState, waitFrames } from "./helpers";

async function waitForHomeReady(page: Page, path = "/"): Promise<void> {
  await page.goto(path);
  await expect(page.getByTestId("hex-wrapper")).toBeVisible();
  await expect(page.getByRole("status", { name: "Loading hexagons" })).toBeHidden();
  await waitFrames(page, 3);
}

test.describe("Home canvas browsing and controls", () => {
  test("info panel toggles more info, hide/show toolbar, and links to /new", async ({
    page,
  }) => {
    await waitForHomeReady(page);

    await expect(
      page.getByRole("heading", { name: "Ever So Hexy" }),
    ).toBeVisible();
    expect(await page.locator("[data-hex-order]").count()).toBeGreaterThanOrEqual(
      6,
    );

    const moreInfoBtn = page.getByRole("button", { name: "More information" });
    await expect(moreInfoBtn).toBeVisible();
    await moreInfoBtn.click();
    await expect(page.getByText("palette-cleanser for your mind")).toBeVisible();
    await expect(moreInfoBtn).toBeHidden();

    const addHexLink = page.getByRole("link", { name: "Add a hexagon" });
    await expect(addHexLink).toHaveAttribute("href", "/new");

    await page.getByRole("button", { name: "Hide info" }).click();
    await expect(
      page.getByRole("heading", { name: "Ever So Hexy" }),
    ).toBeHidden();

    const createHexLink = page.getByRole("link", { name: "Create Hexagon" });
    await expect(createHexLink).toHaveAttribute("href", "/new");
    await expect(page.getByRole("button", { name: "Show info" })).toBeVisible();

    await page.getByRole("button", { name: "Show info" }).click();
    await expect(
      page.getByRole("heading", { name: "Ever So Hexy" }),
    ).toBeVisible();

    await page.getByRole("link", { name: "Add a hexagon" }).click();
    await expect(page).toHaveURL(/\/new$/);
  });

  test("selecting a published hex shows metadata label and toggles off via click or Zoom out", async ({
    page,
  }) => {
    await waitForHomeReady(page);
    await page.getByRole("button", { name: "Hide info" }).click();
    await waitFrames(page, 2);

    const hex1 = page.locator("svg#id-1");
    const hex2 = page.locator("svg#id-2");

    await hex1.click();
    await expect(page).toHaveURL(/\/#1$/);
    await waitFrames(page, 3);

    const focusedState = await getCanvasState(page);
    expect(Math.abs(focusedState.scale - HEX_ZOOM_LEVEL)).toBeLessThanOrEqual(
      0.05,
    );
    await expect(hex2).toHaveClass(/opacity-50/);
    await expect(page.getByRole("button", { name: "Zoom out" })).toBeVisible();
    await expect(page.getByText("#1")).toBeVisible();
    await expect(page.getByText(/Denmark/)).toBeVisible();

    // Clicking the focused hex again toggles focus off and resets zoom
    await hex1.click();
    await expect(page).toHaveURL(/\/$/);
    await waitFrames(page, 3);

    await expect(hex2).toHaveClass(/opacity-100/);
    await expect(page.getByRole("button", { name: "Zoom out" })).toBeHidden();
    const afterToggleOff = await getCanvasState(page);
    expect(
      Math.abs(afterToggleOff.scale - DEFAULT_ZOOM_LEVEL),
    ).toBeLessThanOrEqual(0.05);

    // Select again and dismiss using the Zoom out button
    await hex1.click();
    await expect(page).toHaveURL(/\/#1$/);
    await waitFrames(page, 3);
    await expect(page.getByRole("button", { name: "Zoom out" })).toBeVisible();

    await page.getByRole("button", { name: "Zoom out" }).click();
    await expect(page).toHaveURL(/\/$/);
    await waitFrames(page, 3);

    await expect(hex2).toHaveClass(/opacity-100/);
    await expect(page.getByRole("button", { name: "Zoom out" })).toBeHidden();
    const afterZoomOutBtn = await getCanvasState(page);
    expect(
      Math.abs(afterZoomOutBtn.scale - DEFAULT_ZOOM_LEVEL),
    ).toBeLessThanOrEqual(0.05);
  });

  test("selecting a draft hex shows in-progress placeholder label", async ({
    page,
  }) => {
    await waitForHomeReady(page);
    await page.getByRole("button", { name: "Hide info" }).click();
    await waitFrames(page, 2);

    await page.locator("svg#id-5").click();
    await expect(page).toHaveURL(/\/#5$/);
    await waitFrames(page, 3);

    await expect(
      page.getByText("Someone is working on this tile…"),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: "Zoom out" })).toBeVisible();
  });

  test("hash deep-linking focuses a valid hex", async ({ page }) => {
    await waitForHomeReady(page, "/#1");

    await expect(
      page.getByRole("heading", { name: "Ever So Hexy" }),
    ).toBeHidden();
    await expect(page.locator("svg#id-2")).toHaveClass(/opacity-50/);
    await expect(page.getByText("#1")).toBeVisible();
    await expect(page.getByText(/Denmark/)).toBeVisible();
    await expect(page.getByRole("button", { name: "Zoom out" })).toBeVisible();

    const focusedState = await getCanvasState(page);
    expect(Math.abs(focusedState.scale - HEX_ZOOM_LEVEL)).toBeLessThanOrEqual(
      0.05,
    );
  });

  test("safely ignores an unknown hash on initial load", async ({ page }) => {
    await waitForHomeReady(page, "/#999999");

    await expect(page.getByRole("button", { name: "Zoom out" })).toBeHidden();
    await expect(page.getByText("#999999")).toBeHidden();
    const fallbackState = await getCanvasState(page);
    expect(
      Math.abs(fallbackState.scale - DEFAULT_ZOOM_LEVEL),
    ).toBeLessThanOrEqual(0.05);
  });

  test("supports Reset Zoom button and keyboard zoom/unfocus shortcuts", async ({
    page,
  }) => {
    await waitForHomeReady(page);

    // Zoom in with the info panel visible to surface desktop Reset Zoom
    await page.mouse.move(640, 360);
    await page.mouse.wheel(0, -200);
    await waitFrames(page, 2);

    const resetZoomBtn = page.getByRole("button", { name: "Reset Zoom" });
    await expect(resetZoomBtn).toBeVisible();
    await resetZoomBtn.click();
    await waitFrames(page, 3);

    await expect(resetZoomBtn).toBeHidden();
    const afterResetBtn = await getCanvasState(page);
    expect(
      Math.abs(afterResetBtn.scale - DEFAULT_ZOOM_LEVEL),
    ).toBeLessThanOrEqual(0.05);

    // Hide info and test Escape, Control+0, Control+=, and Control+-
    await page.getByRole("button", { name: "Hide info" }).click();
    await waitFrames(page, 2);

    const hex1 = page.locator("svg#id-1");
    const hex2 = page.locator("svg#id-2");

    await hex1.click();
    await expect(page).toHaveURL(/\/#1$/);
    await waitFrames(page, 3);

    await page.keyboard.press("Escape");
    await expect(page).toHaveURL(/\/$/);
    await waitFrames(page, 3);
    await expect(hex2).toHaveClass(/opacity-100/);
    expect(
      Math.abs((await getCanvasState(page)).scale - DEFAULT_ZOOM_LEVEL),
    ).toBeLessThanOrEqual(0.05);

    await hex1.click();
    await expect(page).toHaveURL(/\/#1$/);
    await waitFrames(page, 3);

    await page.keyboard.press("Control+0");
    await expect(page).toHaveURL(/\/$/);
    await waitFrames(page, 3);
    await expect(hex2).toHaveClass(/opacity-100/);
    expect(
      Math.abs((await getCanvasState(page)).scale - DEFAULT_ZOOM_LEVEL),
    ).toBeLessThanOrEqual(0.05);

    const beforeKeyZoom = await getCanvasState(page);
    await page.keyboard.press("Control+=");
    await waitFrames(page, 2);
    const afterKeyZoomIn = await getCanvasState(page);
    expect(afterKeyZoomIn.scale).toBeGreaterThan(beforeKeyZoom.scale);

    await page.keyboard.press("Control+-");
    await waitFrames(page, 2);
    const afterKeyZoomOut = await getCanvasState(page);
    expect(afterKeyZoomOut.scale).toBeLessThan(afterKeyZoomIn.scale);

    // Control+- while focused clears focus without resetting zoom
    await hex1.click();
    await expect(page).toHaveURL(/\/#1$/);
    await waitFrames(page, 3);
    await page.keyboard.press("Control+-");
    await expect(page).toHaveURL(/\/$/);
    await waitFrames(page, 2);
    await expect(hex2).toHaveClass(/opacity-100/);
    const afterFocusedZoomOut = await getCanvasState(page);
    expect(afterFocusedZoomOut.scale).toBeLessThan(HEX_ZOOM_LEVEL);
    expect(afterFocusedZoomOut.scale).toBeGreaterThan(DEFAULT_ZOOM_LEVEL);
  });
});
