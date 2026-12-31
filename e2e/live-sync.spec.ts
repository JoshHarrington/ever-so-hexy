import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { DEFAULT_ZOOM_LEVEL, HEX_ZOOM_LEVEL } from "../src/lib/constants";
import { HEX_SYNC_ACTIVE_INTERVAL_MS } from "../src/lib/hex-sync";
import {
  deleteHexByOrderViaAdmin,
  getActiveDraftOrder,
  getCanvasState,
  paintTrixel,
  waitFrames,
} from "./helpers";

function waitForHexesSyncResponse(page: Page) {
  return page.waitForResponse(
    (res) =>
      new URL(res.url()).pathname === "/api/hexes" &&
      res.request().method() === "GET",
  );
}

function waitForDraftPatch(page: Page, order: number) {
  return page.waitForResponse(
    (res) =>
      res.url().includes(`/api/hexes/${order}`) &&
      !res.url().includes("/publish") &&
      res.request().method() === "PATCH",
  );
}

test.describe("Live hexagon syncing", () => {
  test.describe.configure({ mode: "serial" });

  test("automatically displays newly created drafts and published hexagons without refreshing", async ({
    page,
    browser,
    baseURL,
  }) => {
    let creatorContext: BrowserContext | null = null;
    let createdOrder: number | null = null;

    try {
      await page.clock.install();
      await page.goto("/");
      await expect(page.getByTestId("hex-wrapper")).toBeVisible();
      await page.clock.runFor(100);
      await expect(
        page.getByRole("status", { name: "Loading hexagons" }),
      ).toBeHidden();
      await page.clock.runFor(100);

      // Zoom in manually before any sync arrives to verify view stability
      await page.mouse.move(640, 360);
      await page.mouse.wheel(0, -250);
      await page.clock.runFor(100);

      const zoomedBeforeSync = await getCanvasState(page);
      expect(zoomedBeforeSync.scale).toBeGreaterThan(DEFAULT_ZOOM_LEVEL + 0.05);

      // 1. Unchanged board returns 304 Not Modified with If-None-Match sent
      const notModifiedPromise = waitForHexesSyncResponse(page);
      await page.clock.fastForward(HEX_SYNC_ACTIVE_INTERVAL_MS + 500);
      const notModifiedResponse = await notModifiedPromise;
      expect(notModifiedResponse.status()).toBe(304);
      expect(
        await notModifiedResponse.request().headerValue("if-none-match"),
      ).toBeTruthy();

      // 2. Creator reserves a draft in a separate isolated browser context
      creatorContext = await browser.newContext(
        baseURL ? { baseURL } : undefined,
      );
      const creatorPage = await creatorContext.newPage();
      await creatorPage.goto("/new");
      await expect(creatorPage.getByTestId("palette-picker")).toBeVisible();
      await expect(
        creatorPage.getByRole("status", { name: "Loading hexagons" }),
      ).toBeHidden();
      await waitFrames(creatorPage, 4);

      createdOrder = await getActiveDraftOrder(creatorPage);
      await expect(page.locator(`svg#id-${createdOrder}`)).toHaveCount(0);

      // 3. Draft placeholder appears automatically without resetting zoom or showing pill
      const draftSyncPromise = waitForHexesSyncResponse(page);
      await page.clock.fastForward(HEX_SYNC_ACTIVE_INTERVAL_MS + 500);
      expect((await draftSyncPromise).status()).toBe(200);

      await expect(page.locator(`svg#id-${createdOrder}`)).toBeVisible();
      await expect(
        page.getByRole("button", { name: /New hexagon #/i }),
      ).toHaveCount(0);
      expect(
        Math.abs((await getCanvasState(page)).scale - zoomedBeforeSync.scale),
      ).toBeLessThanOrEqual(0.05);

      // 4. Creator paints 2 colours (3 total with white) and publishes
      const redPatchPromise = waitForDraftPatch(creatorPage, createdOrder);
      await paintTrixel(creatorPage, createdOrder, "c5");
      expect((await redPatchPromise).status()).toBe(200);

      await creatorPage.getByTestId("palette-button--blue-500").click();
      const bluePatchPromise = waitForDraftPatch(creatorPage, createdOrder);
      await paintTrixel(creatorPage, createdOrder, "b5");
      expect((await bluePatchPromise).status()).toBe(200);

      const publishBtn = creatorPage.getByTestId("add-hex-button");
      await expect(publishBtn).toBeEnabled();

      const publishPromise = creatorPage.waitForResponse(
        (res) =>
          res.url().includes(`/api/hexes/${createdOrder}/publish`) &&
          res.request().method() === "POST",
      );
      await publishBtn.click();
      expect((await publishPromise).status()).toBe(200);

      // 5. Published hexagon blooms in place, preserves zoom, and shows clickable pill
      const publishSyncPromise = waitForHexesSyncResponse(page);
      await page.clock.fastForward(HEX_SYNC_ACTIVE_INTERVAL_MS + 500);
      expect((await publishSyncPromise).status()).toBe(200);

      expect(
        await page
          .locator(`svg#id-${createdOrder} path[fill="#FB7185"]`)
          .count(),
      ).toBeGreaterThanOrEqual(1);
      expect(
        await page
          .locator(`svg#id-${createdOrder} path[fill="#3B82F6"]`)
          .count(),
      ).toBeGreaterThanOrEqual(1);
      expect(
        Math.abs((await getCanvasState(page)).scale - zoomedBeforeSync.scale),
      ).toBeLessThanOrEqual(0.05);

      const pillButton = page.getByRole("button", {
        name: new RegExp(`New hexagon #${createdOrder}`, "i"),
      });
      await expect(pillButton).toBeVisible();

      await pillButton.click();
      await page.clock.runFor(100);

      await expect(pillButton).toBeHidden();
      await expect(page).toHaveURL(new RegExp(`/#${createdOrder}$`));
      await expect(page.getByText(`#${createdOrder}`)).toBeVisible();
      expect(
        Math.abs((await getCanvasState(page)).scale - HEX_ZOOM_LEVEL),
      ).toBeLessThanOrEqual(0.05);
    } finally {
      if (creatorContext) {
        await creatorContext.close();
      }
      if (createdOrder !== null) {
        await deleteHexByOrderViaAdmin(browser, createdOrder, baseURL);
      }
    }
  });
});
