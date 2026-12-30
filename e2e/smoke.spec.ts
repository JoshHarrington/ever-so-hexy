import { expect, test } from "@playwright/test";

const hasBypass = Boolean(process.env.VERCEL_AUTOMATION_BYPASS_SECRET?.trim());

test.describe("Deployment smoke tests (read-only)", () => {
  test("home page returns 200 with security headers and no SSO redirect", async ({
    request,
  }) => {
    const res = await request.get("/", { maxRedirects: hasBypass ? 2 : 0 });
    const location = res.headers()["location"] ?? "";
    expect(new URL(res.url()).hostname).not.toBe("vercel.com");
    expect(
      res.status(),
      `Expected 200 OK from "/", received ${res.status()}${location ? ` (redirect to ${location})` : ""}`,
    ).toBe(200);

    expect(res.headers()["content-type"] ?? "").toContain("text/html");
    expect(res.headers()["content-security-policy"]).toBeTruthy();
    expect(res.headers()["x-content-type-options"]).toBe("nosniff");
    expect(res.headers()["x-frame-options"]).toBe("DENY");
  });

  test("health endpoint confirms app and database connectivity", async ({
    request,
  }) => {
    const res = await request.get("/api/health", {
      maxRedirects: hasBypass ? 2 : 0,
    });
    const location = res.headers()["location"] ?? "";
    expect(new URL(res.url()).hostname).not.toBe("vercel.com");
    expect(
      res.status(),
      `Expected 200 OK from "/api/health", received ${res.status()}${location ? ` (redirect to ${location})` : ""}`,
    ).toBe(200);

    expect(res.headers()["cache-control"] ?? "").toContain("no-store");
    expect(await res.json()).toEqual({ status: "ok", database: "ok" });
  });

  test("home canvas loads hexagons without runtime errors and supports selection", async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];
    const failedResponses: string[] = [];

    page.on("pageerror", (error) => {
      pageErrors.push(error.message);
    });
    page.on("console", (msg) => {
      if (msg.type() === "error") {
        const text = msg.text();
        if (hasBypass && text.includes("vercel.live/_next-live/feedback/")) {
          return;
        }
        consoleErrors.push(text);
      }
    });
    page.on("response", (res) => {
      const status = res.status();
      const url = res.url();
      if (status >= 500 || (url.includes("/_next/static/") && status >= 400)) {
        failedResponses.push(`${status} ${url}`);
      }
    });

    await page.goto("/");
    expect(new URL(page.url()).hostname).not.toBe("vercel.com");

    await expect(
      page.getByRole("status", { name: "Loading hexagons" }),
    ).toBeHidden();
    await expect(
      page.getByRole("heading", { name: "Ever So Hexy" }),
    ).toBeVisible();
    await expect(page.getByTestId("hex-wrapper")).toBeVisible();
    expect(
      await page.locator("[data-hex-order]").count(),
    ).toBeGreaterThanOrEqual(1);

    await page.getByRole("button", { name: "Hide info" }).click();

    const targetHex = await page.evaluate(() => {
      const hexes = Array.from(
        document.querySelectorAll<SVGElement>("[data-hex-order]"),
      );
      for (const hex of hexes) {
        const rect = hex.getBoundingClientRect();
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        if (cx > 50 && cx < 1230 && cy > 50 && cy < 670) {
          return {
            order: hex.getAttribute("data-hex-order")!,
          };
        }
      }
      return null;
    });

    expect(targetHex).not.toBeNull();
    await page.locator(`svg#id-${targetHex!.order}`).click();
    await expect(page).toHaveURL(new RegExp(`/#${targetHex!.order}$`));
    await expect(page.getByRole("button", { name: "Zoom out" })).toBeVisible();

    await page.getByRole("button", { name: "Zoom out" }).click();
    await expect(page).toHaveURL(/\/$/);

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
    expect(failedResponses).toEqual([]);
  });

  test("admin route enforces authentication and API rejects unauthenticated writes", async ({
    page,
    request,
  }) => {
    await page.goto("/admin");
    await expect(page).toHaveURL(/\/admin\/login$/);
    await expect(
      page.getByRole("heading", { name: "Ever So Hexy Admin" }),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();

    const patchRes = await request.patch("/api/hexes/1", { data: {} });
    expect(patchRes.status()).toBe(401);
  });
});
