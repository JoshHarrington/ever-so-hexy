import { expect, test, type Browser } from "@playwright/test";
import {
  deleteHexByOrderViaAdmin,
  getActiveDraftOrder,
  getAdminCredentials,
  paintTrixel,
  signInAsAdmin,
  waitFrames,
} from "./helpers";

async function createPublishedDisposableHex(
  browser: Browser,
  baseURL?: string,
): Promise<number> {
  const context = await browser.newContext(baseURL ? { baseURL } : undefined);
  try {
    const page = await context.newPage();
    await page.goto("/new");
    await expect(page.getByTestId("palette-picker")).toBeVisible();
    await expect(
      page.getByRole("status", { name: "Loading hexagons" }),
    ).toBeHidden();
    await waitFrames(page, 4);

    const order = await getActiveDraftOrder(page);

    const redPatch = page.waitForResponse(
      (res) =>
        res.url().includes(`/api/hexes/${order}`) &&
        !res.url().includes("/publish") &&
        res.request().method() === "PATCH",
    );
    await paintTrixel(page, order, "c5");
    expect((await redPatch).status()).toBe(200);

    await page.getByTestId("palette-button--blue-500").click();
    const bluePatch = page.waitForResponse(
      (res) =>
        res.url().includes(`/api/hexes/${order}`) &&
        !res.url().includes("/publish") &&
        res.request().method() === "PATCH",
    );
    await paintTrixel(page, order, "b5");
    expect((await bluePatch).status()).toBe(200);

    const publishBtn = page.getByTestId("add-hex-button");
    await expect(publishBtn).toBeEnabled();

    const publishPromise = page.waitForResponse(
      (res) =>
        res.url().includes(`/api/hexes/${order}/publish`) &&
        res.request().method() === "POST",
    );
    await publishBtn.click();
    expect((await publishPromise).status()).toBe(200);
    await expect(page).toHaveURL(new RegExp(`/#${order}$`));

    return order;
  } finally {
    await context.close();
  }
}

test.describe("Admin authentication and moderation", () => {
  test.describe.configure({ mode: "serial" });

  test("protects /admin, handles invalid login, signs in, and links to canvas view", async ({
    page,
  }) => {
    const { username, password } = getAdminCredentials();

    // Unauthenticated /admin redirects to /admin/login
    await page.goto("/admin");
    await expect(page).toHaveURL(/\/admin\/login$/);

    // Single invalid login attempt displays error alert
    await page.locator("#admin-username").fill(username);
    await page.locator("#admin-password").fill(`${password}-wrong`);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(
      page.getByRole("alert").filter({ hasText: "Invalid username or password." }),
    ).toBeVisible();
    await expect(page).toHaveURL(/\/admin\/login$/);

    // Valid credentials sign in and render dashboard with seeded hexes
    await page.locator("#admin-password").fill(password);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page).toHaveURL(/\/admin$/);

    await expect(page.getByRole("heading", { name: "All hexes" })).toBeVisible();
    await expect(page.getByText(/\d+ published · \d+ drafts/)).toBeVisible();

    const row1 = page
      .locator("tbody tr")
      .filter({ has: page.locator("td", { hasText: /^#1$/ }) });
    await expect(row1).toBeVisible();
    await expect(row1.getByText("Published")).toBeVisible();

    const row5 = page
      .locator("tbody tr")
      .filter({ has: page.locator("td", { hasText: /^#5$/ }) });
    await expect(row5).toBeVisible();
    await expect(row5.getByText("Draft")).toBeVisible();

    // Authenticated /admin/login redirects back to /admin
    await page.goto("/admin/login");
    await expect(page).toHaveURL(/\/admin$/);

    // View link navigates to /#1 on the home canvas
    await row1.getByRole("link", { name: "View" }).click();
    await expect(page).toHaveURL(/\/#1$/);
  });

  test("destroys a hexagon after confirmation, cleans stale drafts, and signs out", async ({
    page,
    browser,
    baseURL,
  }) => {
    const disposableOrder = await createPublishedDisposableHex(browser, baseURL);
    let destroyed = false;

    try {
      await signInAsAdmin(page);

      const targetRow = page.locator("tbody tr").filter({
        has: page.locator("td", { hasText: new RegExp(`^#${disposableOrder}$`) }),
      });
      await expect(targetRow).toBeVisible();

      // Dismissing the confirm dialog keeps the hexagon intact
      page.once("dialog", (dialog) => dialog.dismiss());
      await targetRow.getByRole("button", { name: "Destroy" }).click();
      await expect(targetRow).toBeVisible();

      // Accepting the confirm dialog deletes the hexagon and updates status banner
      const deletePromise = page.waitForResponse(
        (res) =>
          res.url().includes("/api/admin/hexes/") &&
          res.request().method() === "DELETE",
      );
      page.once("dialog", (dialog) => dialog.accept());
      await targetRow.getByRole("button", { name: "Destroy" }).click();
      expect((await deletePromise).status()).toBe(200);
      destroyed = true;

      await expect(
        page
          .getByRole("status")
          .filter({ hasText: `Deleted hexagon #${disposableOrder}.` }),
      ).toBeVisible();
      await expect(targetRow).toHaveCount(0);

      // Deleted hex is also gone from the public canvas
      await page.goto("/");
      await expect(page.getByTestId("hex-wrapper")).toBeVisible();
      await expect(page.locator(`svg#id-${disposableOrder}`)).toHaveCount(0);

      // Cleanup stale drafts button posts cleanly and shows status banner
      await page.goto("/admin");
      const cleanupPromise = page.waitForResponse(
        (res) =>
          res.url().includes("/api/admin/cleanup-drafts") &&
          res.request().method() === "POST",
      );
      await page
        .getByRole("button", { name: "Clean stale drafts (24h+)" })
        .click();
      expect((await cleanupPromise).status()).toBe(200);
      await expect(
        page
          .getByRole("status")
          .filter({ hasText: /Cleaned up \d+ stale draft hexagon\(s\)\./ }),
      ).toBeVisible();

      // Sign out clears session cookie and protects /admin again
      await page.getByRole("button", { name: "Sign out" }).click();
      await expect(page).toHaveURL(/\/admin\/login$/);
      await page.goto("/admin");
      await expect(page).toHaveURL(/\/admin\/login$/);
    } finally {
      if (!destroyed) {
        await deleteHexByOrderViaAdmin(browser, disposableOrder, baseURL);
      }
    }
  });
});
