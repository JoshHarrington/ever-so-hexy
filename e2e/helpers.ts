import { expect, type Browser, type Page } from "@playwright/test";
import pg from "pg";

export interface Point {
  x: number;
  y: number;
}

export interface CanvasState {
  scale: number;
  rect: {
    left: number;
    top: number;
    width: number;
    height: number;
  };
}

export async function waitFrames(page: Page, count = 2): Promise<void> {
  await page.evaluate(async (frames) => {
    for (let i = 0; i < frames; i++) {
      await new Promise<void>((resolve) => {
        requestAnimationFrame(() => resolve());
      });
    }
  }, count);
}

export async function getCanvasState(page: Page): Promise<CanvasState> {
  return page.evaluate(() => {
    const wrapper = document.querySelector<HTMLElement>(
      '[data-testid="hex-wrapper"]',
    );
    if (!wrapper) {
      throw new Error("Could not find hex-wrapper element");
    }

    const rect = wrapper.getBoundingClientRect();
    const transform = window.getComputedStyle(wrapper).transform;
    const match = transform.match(/^matrix\(([^)]+)\)$/);
    const scale = match ? Number.parseFloat(match[1]!.split(",")[0]!) : 1;

    return {
      scale,
      rect: {
        left: rect.left,
        top: rect.top,
        width: rect.width,
        height: rect.height,
      },
    };
  });
}

export function getAdminCredentials(): { username: string; password: string } {
  const username = process.env.ADMIN_USERNAME;
  const password = process.env.ADMIN_PASSWORD;

  if (!username || !password) {
    throw new Error(
      "ADMIN_USERNAME and ADMIN_PASSWORD must be set in the environment or .env.local to run admin E2E helpers.",
    );
  }

  return { username, password };
}

export async function signInAsAdmin(page: Page): Promise<void> {
  const { username, password } = getAdminCredentials();

  await page.goto("/admin/login");
  await page.locator("#admin-username").fill(username);
  await page.locator("#admin-password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/admin$/);
}

export async function deleteHexByOrderViaAdmin(
  browser: Browser,
  order: number,
  baseURL?: string,
): Promise<void> {
  if (order <= 6) {
    throw new Error(`Refusing to delete seeded hexagon #${order}.`);
  }

  const context = await browser.newContext(baseURL ? { baseURL } : undefined);
  try {
    const page = await context.newPage();
    await signInAsAdmin(page);

    const row = page
      .locator("tbody tr")
      .filter({ has: page.locator("td", { hasText: new RegExp(`^#${order}$`) }) });

    if ((await row.count()) === 0) {
      return;
    }

    const idText = (await row.locator("td").nth(1).textContent())?.trim();
    if (!idText) {
      return;
    }

    const response = await page.request.delete(`/api/admin/hexes/${idText}`, {
      headers: { Accept: "application/json" },
    });

    if (!response.ok() && response.status() !== 404) {
      throw new Error(
        `Failed to delete test hexagon #${order} (id=${idText}): HTTP ${response.status()}`,
      );
    }
  } finally {
    await context.close();
  }
}

export async function getTrixelCenter(
  page: Page,
  hexOrder: number,
  position: string,
): Promise<Point> {
  const locator = page.locator(
    `svg#id-${hexOrder} path[data-position="${position}"]`,
  );
  const box = await locator.boundingBox();
  if (!box) {
    throw new Error(
      `Could not find bounding box for hex #${hexOrder} trixel ${position}`,
    );
  }
  return {
    x: box.x + box.width / 2,
    y: box.y + box.height / 2,
  };
}

export async function paintTrixel(
  page: Page,
  hexOrder: number,
  position: string,
): Promise<void> {
  const center = await getTrixelCenter(page, hexOrder, position);
  await page.mouse.click(center.x, center.y);
}

export async function dragPaintTrixels(
  page: Page,
  hexOrder: number,
  positions: string[],
  isTouch = false,
): Promise<void> {
  if (positions.length === 0) {
    return;
  }

  const points: Point[] = [];
  for (const pos of positions) {
    points.push(await getTrixelCenter(page, hexOrder, pos));
  }

  if (!isTouch) {
    const first = points[0]!;
    await page.mouse.move(first.x, first.y);
    await page.mouse.down();
    for (let i = 1; i < points.length; i++) {
      await page.mouse.move(points[i]!.x, points[i]!.y, { steps: 6 });
    }
    await page.mouse.up();
    return;
  }

  const cdp = await page.context().newCDPSession(page);
  try {
    const first = points[0]!;
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [{ x: first.x, y: first.y, id: 1 }],
    });

    for (let i = 1; i < points.length; i++) {
      const prev = points[i - 1]!;
      const next = points[i]!;
      const steps = 6;
      for (let step = 1; step <= steps; step++) {
        const t = step / steps;
        await cdp.send("Input.dispatchTouchEvent", {
          type: "touchMove",
          touchPoints: [
            {
              x: prev.x + (next.x - prev.x) * t,
              y: prev.y + (next.y - prev.y) * t,
              id: 1,
            },
          ],
        });
      }
    }

    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });
  } finally {
    await cdp.detach();
  }
}

export async function getActiveDraftOrder(page: Page): Promise<number> {
  const draftSvg = page.locator("svg.cursor-crosshair[data-hex-order]");
  await expect(draftSvg).toBeVisible();
  const raw = await draftSvg.getAttribute("data-hex-order");
  const parsed = Number.parseInt(raw ?? "", 10);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new Error(`Invalid active draft order attribute: ${raw}`);
  }
  return parsed;
}

export async function deleteCurrentDraftViaModal(page: Page, order: number): Promise<void> {
  await page.getByRole("button", { name: "Back" }).click();
  await expect(page.getByRole("dialog", { name: "Delete draft?" })).toBeVisible();
  const deletePromise = page.waitForResponse(
    (res) =>
      res.url().includes(`/api/hexes/${order}`) &&
      res.request().method() === "DELETE",
  );
  await page.getByRole("button", { name: "Delete draft" }).click();
  const deleteResponse = await deletePromise;
  expect(deleteResponse.status()).toBe(200);
  await expect(page).toHaveURL(/\/$/);
}

export async function setDraftExpiresAtInDb(
  order: number,
  expiresAt: Date,
): Promise<void> {
  if (order <= 6) {
    throw new Error(`Refusing to mutate seeded hexagon #${order}.`);
  }

  const connectionString =
    process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error(
      "DATABASE_URL_UNPOOLED or DATABASE_URL must be set to update draft expiry in DB.",
    );
  }

  const client = new pg.Client({ connectionString });
  await client.connect();
  try {
    const result = await client.query(
      'UPDATE hexes SET expires_at = $1 WHERE "order" = $2 AND draft = true',
      [expiresAt, order],
    );
    if (result.rowCount === 0) {
      throw new Error(`No draft hexagon found for order #${order}.`);
    }
  } finally {
    await client.end();
  }
}
