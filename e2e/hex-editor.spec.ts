import { expect, test, type Page } from "@playwright/test";
import {
  deleteCurrentDraftViaModal,
  deleteHexByOrderViaAdmin,
  dragPaintTrixels,
  getActiveDraftOrder,
  paintTrixel,
  waitFrames,
} from "./helpers";

async function waitForEditorReady(page: Page): Promise<number> {
  await page.goto("/new");
  await expect(page.getByTestId("palette-picker")).toBeVisible();
  await expect(page.getByRole("status", { name: "Loading hexagons" })).toBeHidden();
  await waitFrames(page, 4);
  return getActiveDraftOrder(page);
}

function waitForDraftPatch(page: Page, order: number) {
  return page.waitForResponse(
    (res) =>
      res.url().includes(`/api/hexes/${order}`) &&
      !res.url().includes("/publish") &&
      res.request().method() === "PATCH",
  );
}

test.describe("Hexagon editor", () => {
  test.describe.configure({ mode: "serial" });

  test("reserves draft, persists painting, enforces 3-colour rule, and publishes to grid", async ({
    page,
    browser,
    baseURL,
  }) => {
    let publishedOrder: number | null = null;
    try {
      const order = await waitForEditorReady(page);
      const publishBtn = page.getByTestId("add-hex-button");
      const redSwatch = page.getByTestId("palette-button--red-400");
      const blueSwatch = page.getByTestId("palette-button--blue-500");

      await expect(publishBtn).toBeDisabled();
      await expect(redSwatch).toHaveAttribute("aria-pressed", "true");

      // Drag-paint across interior trixels with the first colour (white + rose = 2 colours)
      const firstPatchPromise = waitForDraftPatch(page, order);
      await dragPaintTrixels(page, order, ["c5", "c6", "c7"]);
      expect((await firstPatchPromise).status()).toBe(200);
      await expect(page.getByText("Saved")).toBeVisible();

      for (const pos of ["c5", "c6", "c7"]) {
        await expect(
          page.locator(`svg#id-${order} path[data-position="${pos}"]`),
        ).toHaveAttribute("fill", "#FB7185");
      }
      await expect(publishBtn).toBeDisabled();

      // Paint with a second colour (white + rose + blue = 3 colours)
      await blueSwatch.click();
      await expect(blueSwatch).toHaveAttribute("aria-pressed", "true");

      const secondPatchPromise = waitForDraftPatch(page, order);
      await paintTrixel(page, order, "b5");
      expect((await secondPatchPromise).status()).toBe(200);
      await expect(page.getByText("Saved")).toBeVisible();

      await expect(
        page.locator(`svg#id-${order} path[data-position="b5"]`),
      ).toHaveAttribute("fill", "#3B82F6");
      await expect(publishBtn).toBeEnabled();

      // Reload /new and confirm the same draft and painted trixels persist from PostgreSQL
      const reloadedOrder = await waitForEditorReady(page);
      expect(reloadedOrder).toBe(order);
      await expect(
        page.locator(`svg#id-${order} path[data-position="c5"]`),
      ).toHaveAttribute("fill", "#FB7185");
      await expect(
        page.locator(`svg#id-${order} path[data-position="b5"]`),
      ).toHaveAttribute("fill", "#3B82F6");

      // Fill all (single colour disables publishing)
      await blueSwatch.click();
      const fillPatchPromise = waitForDraftPatch(page, order);
      await page.getByRole("button", { name: "Fill all" }).click();
      expect((await fillPatchPromise).status()).toBe(200);
      await expect(
        page.locator(`svg#id-${order} path[fill="#3B82F6"]`),
      ).toHaveCount(54);
      await expect(publishBtn).toBeDisabled();

      // Clear all resets all 54 trixels to white and keeps publishing disabled
      const clearPatchPromise = waitForDraftPatch(page, order);
      await page.getByRole("button", { name: "Clear all" }).click();
      expect((await clearPatchPromise).status()).toBe(200);
      await expect(
        page.locator(`svg#id-${order} path[fill="#FFFFFF"]`),
      ).toHaveCount(54);
      await expect(publishBtn).toBeDisabled();

      // Paint 2 colours on top of white to re-enable publish
      await redSwatch.click();
      const repaintRed = waitForDraftPatch(page, order);
      await paintTrixel(page, order, "c5");
      expect((await repaintRed).status()).toBe(200);

      await blueSwatch.click();
      const repaintBlue = waitForDraftPatch(page, order);
      await paintTrixel(page, order, "b5");
      expect((await repaintBlue).status()).toBe(200);
      await expect(publishBtn).toBeEnabled();

      // Publish and confirm redirect + cache revalidation on /
      const publishPromise = page.waitForResponse(
        (res) =>
          res.url().includes(`/api/hexes/${order}/publish`) &&
          res.request().method() === "POST",
      );
      await publishBtn.click();
      expect((await publishPromise).status()).toBe(200);
      publishedOrder = order;

      await expect(page).toHaveURL(new RegExp(`/#${order}$`));
      await expect(page.getByTestId("hex-wrapper")).toBeVisible();
      await expect(page.locator(`svg#id-${order}`)).toBeVisible();
      expect(
        await page.locator(`svg#id-${order} path[fill="#FB7185"]`).count(),
      ).toBeGreaterThanOrEqual(1);
      expect(
        await page.locator(`svg#id-${order} path[fill="#3B82F6"]`).count(),
      ).toBeGreaterThanOrEqual(1);
      await expect(page.getByText(`#${order}`)).toBeVisible();

      // Visiting /new again starts a fresh draft (publish cleared draft session cookie)
      const nextDraftOrder = await waitForEditorReady(page);
      expect(nextDraftOrder).not.toBe(order);
      await deleteCurrentDraftViaModal(page, nextDraftOrder);
    } finally {
      if (publishedOrder !== null) {
        await deleteHexByOrderViaAdmin(browser, publishedOrder, baseURL);
      }
    }
  });

  test("abandons a draft via the Back modal after Continue editing", async ({
    page,
  }) => {
    const order = await waitForEditorReady(page);

    const patchPromise = waitForDraftPatch(page, order);
    await paintTrixel(page, order, "c5");
    expect((await patchPromise).status()).toBe(200);

    await page.getByRole("button", { name: "Back" }).click();
    const dialog = page.getByRole("dialog", { name: "Delete draft?" });
    await expect(dialog).toBeVisible();

    await page.getByRole("button", { name: "Continue editing" }).click();
    await expect(dialog).toBeHidden();
    await expect(
      page.locator(`svg#id-${order} path[data-position="c5"]`),
    ).toHaveAttribute("fill", "#FB7185");

    await deleteCurrentDraftViaModal(page, order);
    await expect(page.getByTestId("hex-wrapper")).toBeVisible();
    await expect(page.locator(`svg#id-${order}`)).toHaveCount(0);
  });

  test.describe("Mobile editor", () => {
    test.use({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
    });

    test("shows all 21 palette swatches without overlapping hex and supports touch-drag painting", async ({
      page,
    }) => {
      const order = await waitForEditorReady(page);

      const picker = page.getByTestId("palette-picker");
      const swatches = picker.locator('[data-testid^="palette-button--"]');
      await expect(swatches).toHaveCount(21);

      const swatchCount = await swatches.count();
      for (let i = 0; i < swatchCount; i++) {
        const box = await swatches.nth(i).boundingBox();
        expect(box).not.toBeNull();
        expect(box!.x).toBeGreaterThanOrEqual(0);
        expect(box!.x + box!.width).toBeLessThanOrEqual(390);
      }

      const hexBox = await page.locator(`svg#id-${order}`).boundingBox();
      const paletteBox = await picker.boundingBox();
      expect(hexBox).not.toBeNull();
      expect(paletteBox).not.toBeNull();
      expect(hexBox!.y + hexBox!.height).toBeLessThanOrEqual(paletteBox!.y + 4);

      const patchPromise = waitForDraftPatch(page, order);
      await dragPaintTrixels(page, order, ["c5", "c6", "c7"], true);
      expect((await patchPromise).status()).toBe(200);

      let paintedCount = 0;
      for (const pos of ["c5", "c6", "c7"]) {
        const fill = await page
          .locator(`svg#id-${order} path[data-position="${pos}"]`)
          .getAttribute("fill");
        if (fill === "#FB7185") {
          paintedCount += 1;
        }
      }
      expect(paintedCount).toBeGreaterThanOrEqual(2);

      // Delete via API on mobile so next dev's bottom-left dev tools badge
      // cannot intercept the Back button (real Back modal flow is tested on desktop).
      const deleteRes = await page.request.delete(`/api/hexes/${order}`, {
        headers: { Accept: "application/json" },
      });
      expect(deleteRes.status()).toBe(200);
    });
  });
});
