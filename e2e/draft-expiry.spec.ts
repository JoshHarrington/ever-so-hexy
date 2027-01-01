import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import {
  EDITED_DRAFT_TTL_MS,
  EDITED_DRAFT_WARNING_MS,
  UNTOUCHED_DRAFT_TTL_MS,
  UNTOUCHED_DRAFT_WARNING_MS,
} from "../src/lib/draft-expiry";
import {
  deleteCurrentDraftViaModal,
  deleteHexByOrderViaAdmin,
  getActiveDraftOrder,
  paintTrixel,
  setDraftExpiresAtInDb,
  waitFrames,
} from "./helpers";

async function waitForEditorReadyWithClock(page: Page): Promise<number> {
  await page.clock.install();
  await page.goto("/new");
  await expect(page.getByTestId("palette-picker")).toBeVisible();
  await page.clock.runFor(100);
  await expect(
    page.getByRole("status", { name: "Loading hexagons" }),
  ).toBeHidden();
  await page.clock.runFor(100);
  return getActiveDraftOrder(page);
}

async function waitForEditorReady(page: Page): Promise<number> {
  await page.goto("/new");
  await expect(page.getByTestId("palette-picker")).toBeVisible();
  await expect(
    page.getByRole("status", { name: "Loading hexagons" }),
  ).toBeHidden();
  await waitFrames(page, 4);
  return getActiveDraftOrder(page);
}

function waitForDraftPatch(page: Page, order: number) {
  return page.waitForResponse(
    (res) =>
      res.url().includes(`/api/hexes/${order}`) &&
      !res.url().includes("/publish") &&
      !res.url().includes("/keep-alive") &&
      res.request().method() === "PATCH",
  );
}

function waitForKeepAlive(page: Page, order: number) {
  return page.waitForResponse(
    (res) =>
      res.url().includes(`/api/hexes/${order}/keep-alive`) &&
      res.request().method() === "POST",
  );
}

test.describe("Draft hexagon inactivity expiry", () => {
  test.describe.configure({ mode: "serial" });

  test("warns untouched drafts in the last 3 minutes of the 10-minute timer and resets on Continue editing", async ({
    page,
  }) => {
    const order = await waitForEditorReadyWithClock(page);
    let cleaned = false;
    try {
      const warningDialog = page.getByRole("dialog", {
        name: "Still working on this hexagon?",
      });

      await expect(warningDialog).toBeHidden();

      // Still outside warning window at 6m30s (3m30s remaining)
      await page.clock.fastForward(
        UNTOUCHED_DRAFT_TTL_MS - UNTOUCHED_DRAFT_WARNING_MS - 30_000,
      );
      await expect(warningDialog).toBeHidden();

      // Enter last 3 minutes -> warning modal appears without publish option
      await page.clock.fastForward(45_000);
      await expect(warningDialog).toBeVisible();
      await expect(page.getByTestId("draft-expiry-countdown")).toContainText(
        /minute|second/,
      );
      await expect(page.getByTestId("expiry-continue-button")).toBeVisible();
      await expect(page.getByTestId("expiry-delete-button")).toBeVisible();
      await expect(page.getByTestId("expiry-publish-button")).toHaveCount(0);

      // Continue editing resets the 10-minute untouched timer
      const keepAlivePromise = waitForKeepAlive(page, order);
      await page.getByTestId("expiry-continue-button").click();
      const keepAliveRes = await keepAlivePromise;
      expect(keepAliveRes.status()).toBe(200);
      expect(keepAliveRes.request().postDataJSON()).toEqual({
        reason: "continue",
      });

      await expect(warningDialog).toBeHidden();

      // Still no warning 5 minutes after reset
      await page.clock.fastForward(5 * 60 * 1000);
      await expect(warningDialog).toBeHidden();

      await deleteCurrentDraftViaModal(page, order);
      cleaned = true;
    } finally {
      if (!cleaned) {
        await page.request.delete(`/api/hexes/${order}`).catch(() => {});
      }
    }
  });

  test("upgrades edited drafts to 30m, keeps alive while active, and offers Save and add to grid when publishable", async ({
    page,
    browser,
    baseURL,
  }) => {
    let draftOrder: number | null = null;
    let publishedOrder: number | null = null;
    try {
      const order = await waitForEditorReadyWithClock(page);
      draftOrder = order;
      const warningDialog = page.getByRole("dialog", {
        name: "Still working on this hexagon?",
      });

      // Paint 2 colours (white + rose + blue = 3 distinct colours -> publishable)
      const redPatch = waitForDraftPatch(page, order);
      await paintTrixel(page, order, "c5");
      expect((await redPatch).status()).toBe(200);

      await page.getByTestId("palette-button--blue-500").click();
      const bluePatch = waitForDraftPatch(page, order);
      await paintTrixel(page, order, "b5");
      expect((await bluePatch).status()).toBe(200);

      // Well past the 10-minute untouched limit -> still no warning
      await page.clock.fastForward(15 * 60 * 1000);
      await expect(warningDialog).toBeHidden();

      // Interact near the warning threshold (19m30s elapsed, 10m30s remaining)
      await page.clock.fastForward(4 * 60 * 1000 + 30_000);
      const activityKeepAlivePromise = waitForKeepAlive(page, order);
      await page.getByTestId("palette-button--red-400").click();

      // Advance 30s — proactive activity keep-alive fires and suppresses warning
      await page.clock.fastForward(30_000);
      const activityKeepAliveRes = await activityKeepAlivePromise;
      expect(activityKeepAliveRes.status()).toBe(200);
      expect(activityKeepAliveRes.request().postDataJSON()).toEqual({
        reason: "activity",
      });
      await expect(warningDialog).toBeHidden();

      // Now go completely idle past the 20-minute threshold -> warning appears with publish option
      await page.clock.fastForward(
        EDITED_DRAFT_TTL_MS - EDITED_DRAFT_WARNING_MS + 15_000,
      );
      await expect(warningDialog).toBeVisible();
      await expect(page.getByTestId("draft-expiry-countdown")).toContainText(
        "ready to add to the grid",
      );
      await expect(page.getByTestId("expiry-continue-button")).toBeVisible();
      await expect(page.getByTestId("expiry-publish-button")).toHaveText(
        "Save and add to grid",
      );
      await expect(page.getByTestId("expiry-delete-button")).toHaveText(
        "Delete draft",
      );

      // Verify single-line desktop alignment with auto space between buttons
      const continueBox = await page
        .getByTestId("expiry-continue-button")
        .boundingBox();
      const publishBox = await page
        .getByTestId("expiry-publish-button")
        .boundingBox();
      expect(continueBox).not.toBeNull();
      expect(publishBox).not.toBeNull();
      expect(Math.abs(continueBox!.y - publishBox!.y)).toBeLessThanOrEqual(4);
      expect(publishBox!.x).toBeGreaterThan(
        continueBox!.x + continueBox!.width + 12,
      );

      // Publish directly from the warning modal
      const publishPromise = page.waitForResponse(
        (res) =>
          res.url().includes(`/api/hexes/${order}/publish`) &&
          res.request().method() === "POST",
      );
      await page.getByTestId("expiry-publish-button").click();
      expect((await publishPromise).status()).toBe(200);
      publishedOrder = order;

      await expect(page).toHaveURL(new RegExp(`/#${order}$`));
      await expect(page.locator(`svg#id-${order}`)).toBeVisible();
    } finally {
      if (publishedOrder !== null) {
        await deleteHexByOrderViaAdmin(browser, publishedOrder, baseURL);
      } else if (draftOrder !== null) {
        await page.request.delete(`/api/hexes/${draftOrder}`).catch(() => {});
      }
    }
  });

  test("extends timer to a 2-minute grace floor when refocusing with less than 2 minutes left", async ({
    page,
  }) => {
    const order = await waitForEditorReady(page);
    let cleaned = false;
    try {
      const warningDialog = page.getByRole("dialog", {
        name: "Still working on this hexagon?",
      });

      const patchPromise = waitForDraftPatch(page, order);
      await paintTrixel(page, order, "c5");
      expect((await patchPromise).status()).toBe(200);

      // Put the real server-side deadline 45 seconds in the future and reload so client matches server
      await setDraftExpiresAtInDb(order, new Date(Date.now() + 45_000));
      await page.reload();
      await expect(page.getByTestId("palette-picker")).toBeVisible();
      await expect(warningDialog).toBeVisible();

      // Simulate tab refocus -> server extends deadline to 2-minute grace floor
      const gracePromise = waitForKeepAlive(page, order);
      await page.evaluate(() => {
        Object.defineProperty(document, "visibilityState", {
          configurable: true,
          get: () => "visible",
        });
        document.dispatchEvent(new Event("visibilitychange"));
      });

      const graceRes = await gracePromise;
      expect(graceRes.status()).toBe(200);
      expect(graceRes.request().postDataJSON()).toEqual({
        reason: "refocus_grace",
      });

      const body = (await graceRes.json()) as {
        expiresAt: string;
        serverNow: string;
      };
      const extendedRemainingMs =
        Date.parse(body.expiresAt) - Date.parse(body.serverNow);
      expect(extendedRemainingMs).toBeGreaterThanOrEqual(115_000);
      expect(extendedRemainingMs).toBeLessThanOrEqual(125_000);

      await expect(warningDialog).toBeVisible();
      await expect(page.getByTestId("draft-expiry-countdown")).toContainText(
        /1 minute|2 minutes/,
      );
      await expect(
        page.getByRole("dialog", { name: "Your spot was released" }),
      ).toBeHidden();

      await page.getByTestId("expiry-delete-button").click();
      await expect(page).toHaveURL(/\/$/);
      cleaned = true;
    } finally {
      if (!cleaned) {
        await page.request.delete(`/api/hexes/${order}`).catch(() => {});
      }
    }
  });

  test("reclaims expired draft slots lazily for the next user and recovers edited designs in a new spot", async ({
    page,
    browser,
    baseURL,
  }) => {
    let viewerContext: BrowserContext | null = null;
    let secondCreatorContext: BrowserContext | null = null;
    let reclaimedOrder: number | null = null;
    let newOrder: number | null = null;

    try {
      // Creator opens /new and paints 2 trixels (rose + blue)
      const originalOrder = await waitForEditorReady(page);
      const redPatch = waitForDraftPatch(page, originalOrder);
      await paintTrixel(page, originalOrder, "c5");
      expect((await redPatch).status()).toBe(200);

      await page.getByTestId("palette-button--blue-500").click();
      const bluePatch = waitForDraftPatch(page, originalOrder);
      await paintTrixel(page, originalOrder, "b5");
      expect((await bluePatch).status()).toBe(200);

      // Viewer on / sees the placeholder hexagon
      viewerContext = await browser.newContext(
        baseURL ? { baseURL } : undefined,
      );
      const viewerPage = await viewerContext.newPage();
      await viewerPage.goto("/");
      await expect(viewerPage.getByTestId("hex-wrapper")).toBeVisible();
      await expect(
        viewerPage.locator(`svg#id-${originalOrder}`),
      ).toBeVisible();

      // Backdate expires_at past the 30s server grace buffer directly in Postgres
      await setDraftExpiresAtInDb(
        originalOrder,
        new Date(Date.now() - 60_000),
      );

      // Second creator opens /new and lazily reclaims originalOrder
      secondCreatorContext = await browser.newContext(
        baseURL ? { baseURL } : undefined,
      );
      const secondCreatorPage = await secondCreatorContext.newPage();
      reclaimedOrder = await waitForEditorReady(secondCreatorPage);
      expect(reclaimedOrder).toBe(originalOrder);

      // Original creator tries to paint -> server returns 404 -> calm recovery modal appears
      await paintTrixel(page, originalOrder, "a1");
      const recoveryDialog = page.getByRole("dialog", {
        name: "Your spot was released",
      });
      await expect(recoveryDialog).toBeVisible();

      // Clicking "Continue in a new spot" reserves a fresh slot and restores painted trixels
      const recoverBtn = page.getByTestId("expired-recover-button");
      await expect(recoverBtn).toHaveText("Continue in a new spot");
      const createPromise = page.waitForResponse(
        (res) =>
          new URL(res.url()).pathname === "/api/hexes/draft" &&
          res.request().method() === "POST",
      );
      await recoverBtn.click();
      expect((await createPromise).status()).toBe(201);

      await expect(recoveryDialog).toBeHidden();
      newOrder = await getActiveDraftOrder(page);
      expect(newOrder).not.toBe(originalOrder);

      await expect(
        page.locator(`svg#id-${newOrder} path[data-position="c5"]`),
      ).toHaveAttribute("fill", "#FB7185");
      await expect(
        page.locator(`svg#id-${newOrder} path[data-position="b5"]`),
      ).toHaveAttribute("fill", "#3B82F6");

      // Second creator deletes the reclaimed draft -> viewer reloads / and sees it gone
      await deleteCurrentDraftViaModal(secondCreatorPage, reclaimedOrder);
      reclaimedOrder = null;

      await viewerPage.reload();
      await expect(viewerPage.getByTestId("hex-wrapper")).toBeVisible();
      await expect(
        viewerPage.locator(`svg#id-${originalOrder}`),
      ).toHaveCount(0);

      // Clean up recovered draft
      await deleteCurrentDraftViaModal(page, newOrder);
      newOrder = null;
    } finally {
      if (secondCreatorContext) {
        if (reclaimedOrder !== null) {
          await secondCreatorContext
            .request.delete(`/api/hexes/${reclaimedOrder}`)
            .catch(() => {});
        }
        await secondCreatorContext.close();
      }
      if (newOrder !== null) {
        await page.request.delete(`/api/hexes/${newOrder}`).catch(() => {});
      }
      if (viewerContext) {
        await viewerContext.close();
      }
    }
  });

  test("preserves an edited draft when navigating away without the dedicated Back button", async ({
    page,
  }) => {
    const order = await waitForEditorReady(page);
    let cleaned = false;
    try {
      const patchPromise = waitForDraftPatch(page, order);
      await paintTrixel(page, order, "c5");
      expect((await patchPromise).status()).toBe(200);

      // Navigate directly away without clicking Back
      await page.goto("/");
      await expect(page.getByTestId("hex-wrapper")).toBeVisible();
      await expect(page.locator(`svg#id-${order}`)).toBeVisible();

      // Return to /new and verify the exact same draft and painted trixel persist
      const resumedOrder = await waitForEditorReady(page);
      expect(resumedOrder).toBe(order);
      await expect(
        page.locator(`svg#id-${order} path[data-position="c5"]`),
      ).toHaveAttribute("fill", "#FB7185");

      await deleteCurrentDraftViaModal(page, order);
      cleaned = true;
    } finally {
      if (!cleaned) {
        await page.request.delete(`/api/hexes/${order}`).catch(() => {});
      }
    }
  });

  test.describe("Mobile warning modal", () => {
    test.use({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
    });

    test("stacks publishable warning actions full-width without overflow", async ({
      page,
    }) => {
      const order = await waitForEditorReadyWithClock(page);
      let cleaned = false;
      try {
        const redPatch = waitForDraftPatch(page, order);
        await paintTrixel(page, order, "c5");
        expect((await redPatch).status()).toBe(200);

        await page.getByTestId("palette-button--blue-500").click();
        const bluePatch = waitForDraftPatch(page, order);
        await paintTrixel(page, order, "b5");
        expect((await bluePatch).status()).toBe(200);

        await page.clock.fastForward(
          EDITED_DRAFT_TTL_MS - EDITED_DRAFT_WARNING_MS + 15_000,
        );

        const warningDialog = page.getByRole("dialog", {
          name: "Still working on this hexagon?",
        });
        await expect(warningDialog).toBeVisible();

        const continueBox = await page
          .getByTestId("expiry-continue-button")
          .boundingBox();
        const publishBox = await page
          .getByTestId("expiry-publish-button")
          .boundingBox();
        const deleteBox = await page
          .getByTestId("expiry-delete-button")
          .boundingBox();

        expect(continueBox).not.toBeNull();
        expect(publishBox).not.toBeNull();
        expect(deleteBox).not.toBeNull();

        // Stacked vertically and contained inside 390px viewport
        expect(publishBox!.y).toBeGreaterThanOrEqual(
          continueBox!.y + continueBox!.height,
        );
        expect(continueBox!.x).toBeGreaterThanOrEqual(0);
        expect(continueBox!.x + continueBox!.width).toBeLessThanOrEqual(390);
        expect(publishBox!.x).toBeGreaterThanOrEqual(0);
        expect(publishBox!.x + publishBox!.width).toBeLessThanOrEqual(390);
        expect(Math.abs(continueBox!.width - publishBox!.width)).toBeLessThanOrEqual(
          2,
        );

        // No horizontal overflow
        const hasOverflow = await page.evaluate(
          () =>
            document.documentElement.scrollWidth >
            document.documentElement.clientWidth,
        );
        expect(hasOverflow).toBe(false);

        await page.screenshot({
          path: "/Users/Josh.Harrington/.gemini/antigravity/brain/7d941398-7c26-48b5-8b69-ff28f63fa336/scratch/mobile-warning-modal.png",
        });

        await page.getByTestId("expiry-delete-button").click();
        await expect(page).toHaveURL(/\/$/);
        cleaned = true;
      } finally {
        if (!cleaned) {
          await page.request.delete(`/api/hexes/${order}`).catch(() => {});
        }
      }
    });
  });
});
