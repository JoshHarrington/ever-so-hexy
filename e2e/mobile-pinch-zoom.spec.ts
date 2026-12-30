import { expect, test, type Page } from "@playwright/test";
import { MOBILE_HEX_ZOOM_LEVEL } from "../src/lib/constants";

test.use({
  viewport: { width: 390, height: 844 },
  hasTouch: true,
  isMobile: true,
});

interface Point {
  x: number;
  y: number;
}

interface CanvasState {
  scale: number;
  rect: {
    left: number;
    top: number;
    width: number;
    height: number;
  };
}

async function waitFrames(page: Page, count = 2): Promise<void> {
  await page.evaluate(async (frames) => {
    for (let i = 0; i < frames; i++) {
      await new Promise<void>((resolve) => {
        requestAnimationFrame(() => resolve());
      });
    }
  }, count);
}

async function waitForMobileCanvasReady(page: Page): Promise<void> {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Ever So Hexy" }),
  ).toBeVisible();

  const hideInfoBtn = page.getByRole("button", { name: "Hide info" });
  if (await hideInfoBtn.isVisible()) {
    await hideInfoBtn.click();
  }

  await waitFrames(page, 3);
}

async function getCanvasState(page: Page): Promise<CanvasState> {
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

function getLocalPoint(state: CanvasState, screen: Point): Point {
  return {
    x: (screen.x - state.rect.left) / state.scale,
    y: (screen.y - state.rect.top) / state.scale,
  };
}

function getScreenPoint(state: CanvasState, local: Point): Point {
  return {
    x: state.rect.left + local.x * state.scale,
    y: state.rect.top + local.y * state.scale,
  };
}

async function dispatchPinchGesture(
  page: Page,
  {
    startA,
    startB,
    endA,
    endB,
    steps = 10,
  }: {
    startA: Point;
    startB: Point;
    endA: Point;
    endB: Point;
    steps?: number;
  },
): Promise<void> {
  const cdp = await page.context().newCDPSession(page);
  try {
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [{ x: startA.x, y: startA.y, id: 1 }],
    });
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [
        { x: startA.x, y: startA.y, id: 1 },
        { x: startB.x, y: startB.y, id: 2 },
      ],
    });

    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: [
          {
            x: startA.x + (endA.x - startA.x) * t,
            y: startA.y + (endA.y - startA.y) * t,
            id: 1,
          },
          {
            x: startB.x + (endB.x - startB.x) * t,
            y: startB.y + (endB.y - startB.y) * t,
            id: 2,
          },
        ],
      });
    }

    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [{ x: endA.x, y: endA.y, id: 1 }],
    });
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });
  } finally {
    await cdp.detach();
  }

  await page.waitForTimeout(100);
  await waitFrames(page, 2);
}

async function dispatchSingleTouchDrag(
  page: Page,
  start: Point,
  end: Point,
  steps = 8,
): Promise<void> {
  const cdp = await page.context().newCDPSession(page);
  try {
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [{ x: start.x, y: start.y, id: 1 }],
    });

    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: [
          {
            x: start.x + (end.x - start.x) * t,
            y: start.y + (end.y - start.y) * t,
            id: 1,
          },
        ],
      });
    }

    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });
  } finally {
    await cdp.detach();
  }

  await page.waitForTimeout(100);
  await waitFrames(page, 2);
}

test.describe("Mobile pinch to zoom", () => {
  test("two-finger spread zooms in anchored to the finger midpoint without top-left pull", async ({
    page,
  }) => {
    await waitForMobileCanvasReady(page);
    const before = await getCanvasState(page);
    const midpoint = { x: 270, y: 560 };
    const local = getLocalPoint(before, midpoint);

    await dispatchPinchGesture(page, {
      startA: { x: 230, y: 560 },
      startB: { x: 310, y: 560 },
      endA: { x: 190, y: 560 },
      endB: { x: 350, y: 560 },
    });

    const after = await getCanvasState(page);
    const ratio = after.scale / before.scale;
    expect(ratio).toBeGreaterThanOrEqual(1.85);
    expect(ratio).toBeLessThanOrEqual(2.15);

    const screenAfter = getScreenPoint(after, local);
    expect(Math.abs(screenAfter.x - midpoint.x)).toBeLessThanOrEqual(3);
    expect(Math.abs(screenAfter.y - midpoint.y)).toBeLessThanOrEqual(3);
  });

  test("two-finger pinch zooms out anchored to a different off-center midpoint", async ({
    page,
  }) => {
    await waitForMobileCanvasReady(page);

    // Zoom in first so zooming out has room to shrink
    await dispatchPinchGesture(page, {
      startA: { x: 155, y: 420 },
      startB: { x: 235, y: 420 },
      endA: { x: 95, y: 420 },
      endB: { x: 295, y: 420 },
    });

    const beforeOut = await getCanvasState(page);
    const midpointOut = { x: 140, y: 300 };
    const localOut = getLocalPoint(beforeOut, midpointOut);

    await dispatchPinchGesture(page, {
      startA: { x: 60, y: 300 },
      startB: { x: 220, y: 300 },
      endA: { x: 100, y: 300 },
      endB: { x: 180, y: 300 },
    });

    const afterOut = await getCanvasState(page);
    const ratio = afterOut.scale / beforeOut.scale;
    expect(ratio).toBeGreaterThanOrEqual(0.45);
    expect(ratio).toBeLessThanOrEqual(0.55);

    const screenAfter = getScreenPoint(afterOut, localOut);
    expect(Math.abs(screenAfter.x - midpointOut.x)).toBeLessThanOrEqual(3);
    expect(Math.abs(screenAfter.y - midpointOut.y)).toBeLessThanOrEqual(3);
  });

  test("simultaneous two-finger spread and drag follows the moving midpoint", async ({
    page,
  }) => {
    await waitForMobileCanvasReady(page);
    const before = await getCanvasState(page);
    const startMid = { x: 260, y: 540 };
    const endMid = { x: 170, y: 380 };
    const local = getLocalPoint(before, startMid);

    await dispatchPinchGesture(page, {
      startA: { x: 220, y: 540 },
      startB: { x: 300, y: 540 },
      endA: { x: 90, y: 380 },
      endB: { x: 250, y: 380 },
    });

    const after = await getCanvasState(page);
    const ratio = after.scale / before.scale;
    expect(ratio).toBeGreaterThanOrEqual(1.85);
    expect(ratio).toBeLessThanOrEqual(2.15);

    const screenAfter = getScreenPoint(after, local);
    expect(Math.abs(screenAfter.x - endMid.x)).toBeLessThanOrEqual(3);
    expect(Math.abs(screenAfter.y - endMid.y)).toBeLessThanOrEqual(3);
  });

  test("real rendered hexagon under two fingers stays pinned and is not selected", async ({
    page,
  }) => {
    await waitForMobileCanvasReady(page);

    const targetHex = await page.evaluate(() => {
      const hexes = Array.from(
        document.querySelectorAll<SVGElement>("[data-hex-order]"),
      );
      for (const hex of hexes) {
        const rect = hex.getBoundingClientRect();
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        if (cx > 80 && cx < 310 && cy > 120 && cy < 720) {
          return {
            order: hex.getAttribute("data-hex-order")!,
            cx,
            cy,
            width: rect.width,
          };
        }
      }
      return null;
    });

    expect(targetHex).not.toBeNull();
    const selector = `[data-hex-order="${targetHex!.order}"]`;

    await dispatchPinchGesture(page, {
      startA: { x: targetHex!.cx - 30, y: targetHex!.cy },
      startB: { x: targetHex!.cx + 30, y: targetHex!.cy },
      endA: { x: targetHex!.cx - 60, y: targetHex!.cy },
      endB: { x: targetHex!.cx + 60, y: targetHex!.cy },
    });

    const zoomedBox = await page.locator(selector).boundingBox();
    expect(zoomedBox).not.toBeNull();
    expect(zoomedBox!.width).toBeGreaterThan(targetHex!.width * 1.8);
    expect(
      Math.abs(zoomedBox!.x + zoomedBox!.width / 2 - targetHex!.cx),
    ).toBeLessThanOrEqual(3);
    expect(
      Math.abs(zoomedBox!.y + zoomedBox!.height / 2 - targetHex!.cy),
    ).toBeLessThanOrEqual(3);

    const hash = await page.evaluate(() => window.location.hash);
    expect(hash).toBe("");
  });

  test("single-finger touch drag pans and single-finger tap selects a hex", async ({
    page,
  }) => {
    await waitForMobileCanvasReady(page);
    const beforeDrag = await getCanvasState(page);

    await dispatchSingleTouchDrag(
      page,
      { x: 240, y: 500 },
      { x: 160, y: 420 },
    );

    const afterDrag = await getCanvasState(page);
    expect(afterDrag.scale).toBeCloseTo(beforeDrag.scale, 4);
    expect(afterDrag.rect.left - beforeDrag.rect.left).toBeLessThan(-50);
    expect(afterDrag.rect.top - beforeDrag.rect.top).toBeLessThan(-50);

    // Drag back so sparse seeded canvases (6 hexes) remain within the tap window
    await dispatchSingleTouchDrag(
      page,
      { x: 160, y: 420 },
      { x: 240, y: 500 },
    );

    const afterDragBack = await getCanvasState(page);
    expect(afterDragBack.scale).toBeCloseTo(beforeDrag.scale, 4);
    expect(afterDragBack.rect.left - afterDrag.rect.left).toBeGreaterThan(50);
    expect(afterDragBack.rect.top - afterDrag.rect.top).toBeGreaterThan(50);

    const targetHex = await page.evaluate(() => {
      const hexes = Array.from(
        document.querySelectorAll<SVGElement>("[data-hex-order]"),
      );
      for (const hex of hexes) {
        const rect = hex.getBoundingClientRect();
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        if (cx > 50 && cx < 340 && cy > 120 && cy < 720) {
          return {
            order: hex.getAttribute("data-hex-order")!,
            cx,
            cy,
          };
        }
      }
      return null;
    });

    expect(targetHex).not.toBeNull();
    await page.touchscreen.tap(targetHex!.cx, targetHex!.cy);
    await expect(page).toHaveURL(new RegExp(`#${targetHex!.order}$`));
    await waitFrames(page, 3);

    const afterTap = await getCanvasState(page);
    expect(Math.abs(afterTap.scale - MOBILE_HEX_ZOOM_LEVEL)).toBeLessThanOrEqual(
      0.05,
    );
  });

  test("two-finger pinch out from a focused hexagon clears focus without resetting zoom", async ({
    page,
  }) => {
    await waitForMobileCanvasReady(page);

    const hexes = await page.evaluate(() => {
      const elements = Array.from(
        document.querySelectorAll<SVGElement>("[data-hex-order]"),
      );
      const visible: Array<{ order: string; cx: number; cy: number }> = [];
      for (const hex of elements) {
        const rect = hex.getBoundingClientRect();
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        if (cx > 50 && cx < 340 && cy > 120 && cy < 720) {
          visible.push({
            order: hex.getAttribute("data-hex-order")!,
            cx,
            cy,
          });
        }
      }
      return visible;
    });

    expect(hexes.length).toBeGreaterThanOrEqual(2);
    const target = hexes[0]!;
    const sibling = hexes[1]!;
    const siblingLocator = page.locator(`[data-hex-order="${sibling.order}"]`);

    await page.touchscreen.tap(target.cx, target.cy);
    await expect(page).toHaveURL(new RegExp(`#${target.order}$`));
    await waitFrames(page, 3);

    const focusedState = await getCanvasState(page);
    expect(
      Math.abs(focusedState.scale - MOBILE_HEX_ZOOM_LEVEL),
    ).toBeLessThanOrEqual(0.05);
    await expect(siblingLocator).toHaveClass(/opacity-50/);
    await expect(page.getByRole("button", { name: "Zoom out" })).toBeVisible();

    // Two-finger spread (zoom in) keeps focus
    await dispatchPinchGesture(page, {
      startA: { x: 165, y: 422 },
      startB: { x: 225, y: 422 },
      endA: { x: 145, y: 422 },
      endB: { x: 245, y: 422 },
    });

    const zoomedInState = await getCanvasState(page);
    expect(zoomedInState.scale).toBeGreaterThan(MOBILE_HEX_ZOOM_LEVEL);
    await expect(page).toHaveURL(new RegExp(`#${target.order}$`));
    await expect(siblingLocator).toHaveClass(/opacity-50/);
    await expect(page.getByRole("button", { name: "Zoom out" })).toBeVisible();

    // Two-finger pinch (zoom out) clears focus without resetting zoom
    await dispatchPinchGesture(page, {
      startA: { x: 145, y: 422 },
      startB: { x: 245, y: 422 },
      endA: { x: 160, y: 422 },
      endB: { x: 230, y: 422 },
    });

    await expect(page).toHaveURL(/\/$/);
    await expect(siblingLocator).toHaveClass(/opacity-100/);
    await expect(siblingLocator).not.toHaveClass(/opacity-50/);
    await expect(
      page.getByRole("button", { name: "Zoom out" }),
    ).not.toBeVisible();

    const afterOutState = await getCanvasState(page);
    expect(afterOutState.scale).toBeGreaterThan(2.0);
    expect(afterOutState.scale).toBeLessThan(zoomedInState.scale);
  });

  test("single-finger touch drag away from a focused hexagon clears focus without resetting zoom", async ({
    page,
  }) => {
    await waitForMobileCanvasReady(page);

    const hexes = await page.evaluate(() => {
      const elements = Array.from(
        document.querySelectorAll<SVGElement>("[data-hex-order]"),
      );
      const visible: Array<{ order: string; cx: number; cy: number }> = [];
      for (const hex of elements) {
        const rect = hex.getBoundingClientRect();
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        if (cx > 50 && cx < 340 && cy > 120 && cy < 720) {
          visible.push({
            order: hex.getAttribute("data-hex-order")!,
            cx,
            cy,
          });
        }
      }
      return visible;
    });

    expect(hexes.length).toBeGreaterThanOrEqual(2);
    const target = hexes[0]!;
    const sibling = hexes[1]!;
    const siblingLocator = page.locator(`[data-hex-order="${sibling.order}"]`);

    await page.touchscreen.tap(target.cx, target.cy);
    await expect(page).toHaveURL(new RegExp(`#${target.order}$`));
    await waitFrames(page, 3);

    const beforeDrag = await getCanvasState(page);
    expect(
      Math.abs(beforeDrag.scale - MOBILE_HEX_ZOOM_LEVEL),
    ).toBeLessThanOrEqual(0.05);
    await expect(siblingLocator).toHaveClass(/opacity-50/);
    await expect(page.getByRole("button", { name: "Zoom out" })).toBeVisible();

    await dispatchSingleTouchDrag(
      page,
      { x: 240, y: 460 },
      { x: 140, y: 380 },
    );

    await expect(page).toHaveURL(/\/$/);
    await expect(siblingLocator).toHaveClass(/opacity-100/);
    await expect(siblingLocator).not.toHaveClass(/opacity-50/);
    await expect(
      page.getByRole("button", { name: "Zoom out" }),
    ).not.toBeVisible();

    const afterDrag = await getCanvasState(page);
    expect(afterDrag.rect.left - beforeDrag.rect.left).toBeLessThan(-50);
    expect(afterDrag.rect.top - beforeDrag.rect.top).toBeLessThan(-50);
    expect(
      Math.abs(afterDrag.scale - MOBILE_HEX_ZOOM_LEVEL),
    ).toBeLessThanOrEqual(0.05);
  });
});
