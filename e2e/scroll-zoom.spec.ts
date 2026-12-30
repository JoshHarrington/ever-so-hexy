import { expect, test, type Page } from "@playwright/test";
import {
  DEFAULT_ZOOM_LEVEL,
  HEX_ZOOM_LEVEL,
  MAX_ZOOM_LEVEL,
  MIN_ZOOM_LEVEL,
} from "../src/lib/constants";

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

async function waitForCanvasReady(page: Page): Promise<void> {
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

function getLocalPointUnderCursor(
  state: CanvasState,
  cursor: { x: number; y: number },
) {
  return {
    x: (cursor.x - state.rect.left) / state.scale,
    y: (cursor.y - state.rect.top) / state.scale,
  };
}

function getScreenPoint(
  state: CanvasState,
  local: { x: number; y: number },
) {
  return {
    x: state.rect.left + local.x * state.scale,
    y: state.rect.top + local.y * state.scale,
  };
}

async function wheelSteps(
  page: Page,
  deltaY: number,
  steps: number,
): Promise<void> {
  for (let i = 0; i < steps; i++) {
    await page.mouse.wheel(0, deltaY);
  }
  await waitFrames(page, 2);
}

test.describe("Scroll to zoom", () => {
  test("gradual trackpad-style scroll zooms smoothly without runaway speed", async ({
    page,
  }) => {
    await waitForCanvasReady(page);
    const before = await getCanvasState(page);

    await page.mouse.move(500, 350);
    await wheelSteps(page, -4, 20);

    const after = await getCanvasState(page);
    const ratio = after.scale / before.scale;

    expect(after.scale).toBeGreaterThan(before.scale);
    expect(ratio).toBeGreaterThan(1.04);
    expect(ratio).toBeLessThan(1.15);
    expect(after.scale).toBeLessThan(MAX_ZOOM_LEVEL);
  });

  test("single large wheel spike is capped", async ({ page }) => {
    await waitForCanvasReady(page);
    const before = await getCanvasState(page);

    await page.mouse.move(500, 350);
    await page.mouse.wheel(0, -2000);
    await waitFrames(page, 2);

    const after = await getCanvasState(page);
    const ratio = after.scale / before.scale;

    expect(after.scale).toBeGreaterThan(before.scale);
    expect(ratio).toBeLessThanOrEqual(1.2);
  });

  test("zooming in anchors to the cursor at multiple off-center positions", async ({
    page,
  }) => {
    await waitForCanvasReady(page);

    for (const cursor of [
      { x: 240, y: 180 },
      { x: 920, y: 520 },
    ]) {
      const before = await getCanvasState(page);
      const local = getLocalPointUnderCursor(before, cursor);

      await page.mouse.move(cursor.x, cursor.y);
      await wheelSteps(page, -100, 5);

      const after = await getCanvasState(page);
      expect(after.scale).toBeGreaterThan(before.scale * 1.4);

      const screenAfter = getScreenPoint(after, local);
      expect(Math.abs(screenAfter.x - cursor.x)).toBeLessThanOrEqual(2);
      expect(Math.abs(screenAfter.y - cursor.y)).toBeLessThanOrEqual(2);

      // Reset before next cursor point
      await page.keyboard.press("Escape");
      await waitFrames(page, 3);
    }
  });

  test("zooming out anchors to the cursor and reverses zooming in", async ({
    page,
  }) => {
    await waitForCanvasReady(page);
    const initial = await getCanvasState(page);

    const zoomInCursor = { x: 300, y: 220 };
    await page.mouse.move(zoomInCursor.x, zoomInCursor.y);
    await wheelSteps(page, -100, 5);

    const zoomedIn = await getCanvasState(page);
    expect(zoomedIn.scale).toBeGreaterThan(initial.scale * 1.4);

    // Reverse at the same cursor point to verify scale & position round-trip
    await wheelSteps(page, 100, 5);
    const reversed = await getCanvasState(page);
    expect(Math.abs(reversed.scale - initial.scale)).toBeLessThanOrEqual(0.01);
    expect(Math.abs(reversed.rect.left - initial.rect.left)).toBeLessThanOrEqual(
      2,
    );
    expect(Math.abs(reversed.rect.top - initial.rect.top)).toBeLessThanOrEqual(
      2,
    );

    // Zoom in again, then zoom out at a different off-center cursor point
    await wheelSteps(page, -100, 5);
    const beforeOut = await getCanvasState(page);
    const zoomOutCursor = { x: 820, y: 440 };
    const localOut = getLocalPointUnderCursor(beforeOut, zoomOutCursor);

    await page.mouse.move(zoomOutCursor.x, zoomOutCursor.y);
    await wheelSteps(page, 100, 5);

    const afterOut = await getCanvasState(page);
    expect(afterOut.scale).toBeLessThan(beforeOut.scale);

    const screenOut = getScreenPoint(afterOut, localOut);
    expect(Math.abs(screenOut.x - zoomOutCursor.x)).toBeLessThanOrEqual(2);
    expect(Math.abs(screenOut.y - zoomOutCursor.y)).toBeLessThanOrEqual(2);
  });

  test("real rendered hexagon stays centered under the cursor while zooming in and out", async ({
    page,
  }) => {
    await waitForCanvasReady(page);

    const targetHex = await page.evaluate(() => {
      const hexes = Array.from(
        document.querySelectorAll<SVGElement>("[data-hex-order]"),
      );
      for (const hex of hexes) {
        const rect = hex.getBoundingClientRect();
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        if (cx > 100 && cx < 1180 && cy > 100 && cy < 620) {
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

    await page.mouse.move(targetHex!.cx, targetHex!.cy);
    await wheelSteps(page, -100, 4);

    const zoomedInBox = await page.locator(selector).boundingBox();
    expect(zoomedInBox).not.toBeNull();
    expect(zoomedInBox!.width).toBeGreaterThan(targetHex!.width * 1.3);
    expect(
      Math.abs(zoomedInBox!.x + zoomedInBox!.width / 2 - targetHex!.cx),
    ).toBeLessThanOrEqual(2);
    expect(
      Math.abs(zoomedInBox!.y + zoomedInBox!.height / 2 - targetHex!.cy),
    ).toBeLessThanOrEqual(2);

    await wheelSteps(page, 100, 4);

    const zoomedOutBox = await page.locator(selector).boundingBox();
    expect(zoomedOutBox).not.toBeNull();
    expect(
      Math.abs(zoomedOutBox!.width - targetHex!.width),
    ).toBeLessThanOrEqual(2);
    expect(
      Math.abs(zoomedOutBox!.x + zoomedOutBox!.width / 2 - targetHex!.cx),
    ).toBeLessThanOrEqual(2);
    expect(
      Math.abs(zoomedOutBox!.y + zoomedOutBox!.height / 2 - targetHex!.cy),
    ).toBeLessThanOrEqual(2);
  });

  test("respects min/max zoom bounds and anchors correctly after drag-panning", async ({
    page,
  }) => {
    await waitForCanvasReady(page);
    await page.mouse.move(640, 360);

    // Clamp at min scale
    await wheelSteps(page, 150, 20);
    const atMin = await getCanvasState(page);
    expect(Math.abs(atMin.scale - MIN_ZOOM_LEVEL)).toBeLessThanOrEqual(0.01);

    await wheelSteps(page, 150, 5);
    const stillAtMin = await getCanvasState(page);
    expect(Math.abs(stillAtMin.scale - MIN_ZOOM_LEVEL)).toBeLessThanOrEqual(
      0.01,
    );
    expect(Math.abs(stillAtMin.rect.left - atMin.rect.left)).toBeLessThan(0.5);
    expect(Math.abs(stillAtMin.rect.top - atMin.rect.top)).toBeLessThan(0.5);

    // Clamp at max scale
    await wheelSteps(page, -150, 25);
    const atMax = await getCanvasState(page);
    expect(Math.abs(atMax.scale - MAX_ZOOM_LEVEL)).toBeLessThanOrEqual(0.01);

    await wheelSteps(page, -150, 5);
    const stillAtMax = await getCanvasState(page);
    expect(Math.abs(stillAtMax.scale - MAX_ZOOM_LEVEL)).toBeLessThanOrEqual(
      0.01,
    );
    expect(Math.abs(stillAtMax.rect.left - atMax.rect.left)).toBeLessThan(0.5);
    expect(Math.abs(stillAtMax.rect.top - atMax.rect.top)).toBeLessThan(0.5);

    // Reset, drag-pan, then zoom at an off-center cursor point
    await page.keyboard.press("Escape");
    await waitFrames(page, 3);
    const resetState = await getCanvasState(page);
    expect(
      Math.abs(resetState.scale - DEFAULT_ZOOM_LEVEL),
    ).toBeLessThanOrEqual(0.01);

    await page.mouse.move(640, 360);
    await page.mouse.down();
    await page.mouse.move(480, 280, { steps: 5 });
    await page.mouse.up();
    await page.waitForTimeout(120);
    await waitFrames(page, 2);

    const panned = await getCanvasState(page);
    const cursor = { x: 700, y: 300 };
    const local = getLocalPointUnderCursor(panned, cursor);

    await page.mouse.move(cursor.x, cursor.y);
    await wheelSteps(page, -100, 4);

    const zoomedAfterPan = await getCanvasState(page);
    expect(zoomedAfterPan.scale).toBeGreaterThan(panned.scale);
    const screenAfter = getScreenPoint(zoomedAfterPan, local);
    expect(Math.abs(screenAfter.x - cursor.x)).toBeLessThanOrEqual(2);
    expect(Math.abs(screenAfter.y - cursor.y)).toBeLessThanOrEqual(2);
  });

  test("ignores zero-delta wheel events and anchors ctrl+wheel pinch zoom to cursor", async ({
    page,
  }) => {
    await waitForCanvasReady(page);
    const initial = await getCanvasState(page);

    await page.evaluate(() => {
      const wrapper = document.querySelector('[data-testid="hex-wrapper"]');
      const parent = wrapper?.parentElement;
      if (!parent) throw new Error("Missing hex-wrapper parent");
      parent.dispatchEvent(
        new WheelEvent("wheel", {
          deltaX: 0,
          deltaY: 0,
          clientX: 400,
          clientY: 260,
          bubbles: true,
          cancelable: true,
        }),
      );
    });
    await waitFrames(page, 2);

    const afterZero = await getCanvasState(page);
    expect(afterZero.scale).toBeCloseTo(initial.scale, 6);
    expect(afterZero.rect.left).toBeCloseTo(initial.rect.left, 2);
    expect(afterZero.rect.top).toBeCloseTo(initial.rect.top, 2);

    const pinchCursor = { x: 400, y: 260 };
    const local = getLocalPointUnderCursor(afterZero, pinchCursor);

    await page.evaluate(
      ({ x, y }) => {
        const wrapper = document.querySelector('[data-testid="hex-wrapper"]');
        const parent = wrapper?.parentElement;
        if (!parent) throw new Error("Missing hex-wrapper parent");
        for (let i = 0; i < 4; i++) {
          parent.dispatchEvent(
            new WheelEvent("wheel", {
              deltaX: 0,
              deltaY: -15,
              ctrlKey: true,
              clientX: x,
              clientY: y,
              bubbles: true,
              cancelable: true,
            }),
          );
        }
      },
      pinchCursor,
    );
    await waitFrames(page, 2);

    const afterPinch = await getCanvasState(page);
    expect(afterPinch.scale).toBeGreaterThan(afterZero.scale * 1.25);

    const screenAfterPinch = getScreenPoint(afterPinch, local);
    expect(Math.abs(screenAfterPinch.x - pinchCursor.x)).toBeLessThanOrEqual(2);
    expect(Math.abs(screenAfterPinch.y - pinchCursor.y)).toBeLessThanOrEqual(2);
  });

  test("scrolling out from a focused hexagon clears focus without resetting zoom", async ({
    page,
  }) => {
    await waitForCanvasReady(page);

    const hexes = await page.evaluate(() => {
      const elements = Array.from(
        document.querySelectorAll<SVGElement>("[data-hex-order]"),
      );
      const visible: Array<{ order: string; cx: number; cy: number }> = [];
      for (const hex of elements) {
        const rect = hex.getBoundingClientRect();
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        if (cx > 100 && cx < 1180 && cy > 100 && cy < 620) {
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

    await page.mouse.click(target.cx, target.cy);
    await expect(page).toHaveURL(new RegExp(`#${target.order}$`));
    await waitFrames(page, 3);

    const focusedState = await getCanvasState(page);
    expect(Math.abs(focusedState.scale - HEX_ZOOM_LEVEL)).toBeLessThanOrEqual(
      0.05,
    );
    await expect(siblingLocator).toHaveClass(/opacity-50/);
    await expect(page.getByRole("button", { name: "Zoom out" })).toBeVisible();

    // Zooming in keeps focus
    await page.mouse.move(640, 360);
    await wheelSteps(page, -100, 1);
    const zoomedInState = await getCanvasState(page);
    expect(zoomedInState.scale).toBeGreaterThan(HEX_ZOOM_LEVEL);
    await expect(page).toHaveURL(new RegExp(`#${target.order}$`));
    await expect(siblingLocator).toHaveClass(/opacity-50/);
    await expect(page.getByRole("button", { name: "Zoom out" })).toBeVisible();

    // Single scroll out immediately unfocuses without resetting zoom
    await wheelSteps(page, 100, 1);
    await expect(page).toHaveURL(/\/$/);
    await expect(siblingLocator).toHaveClass(/opacity-100/);
    await expect(siblingLocator).not.toHaveClass(/opacity-50/);
    await expect(
      page.getByRole("button", { name: "Zoom out" }),
    ).not.toBeVisible();

    const afterOutState = await getCanvasState(page);
    expect(afterOutState.scale).toBeGreaterThan(3.0);
    expect(afterOutState.scale).toBeLessThan(zoomedInState.scale);
  });

  test("ctrl+wheel pinch out from a focused hexagon clears focus without resetting zoom", async ({
    page,
  }) => {
    await waitForCanvasReady(page);

    const hexes = await page.evaluate(() => {
      const elements = Array.from(
        document.querySelectorAll<SVGElement>("[data-hex-order]"),
      );
      const visible: Array<{ order: string; cx: number; cy: number }> = [];
      for (const hex of elements) {
        const rect = hex.getBoundingClientRect();
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        if (cx > 100 && cx < 1180 && cy > 100 && cy < 620) {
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

    await page.mouse.click(target.cx, target.cy);
    await expect(page).toHaveURL(new RegExp(`#${target.order}$`));
    await waitFrames(page, 3);

    await expect(siblingLocator).toHaveClass(/opacity-50/);
    await expect(page.getByRole("button", { name: "Zoom out" })).toBeVisible();

    // Pinch in keeps focus
    await page.evaluate(() => {
      const wrapper = document.querySelector('[data-testid="hex-wrapper"]');
      const parent = wrapper?.parentElement;
      if (!parent) throw new Error("Missing hex-wrapper parent");
      parent.dispatchEvent(
        new WheelEvent("wheel", {
          deltaX: 0,
          deltaY: -20,
          ctrlKey: true,
          clientX: 640,
          clientY: 360,
          bubbles: true,
          cancelable: true,
        }),
      );
    });
    await waitFrames(page, 2);

    const zoomedInState = await getCanvasState(page);
    expect(zoomedInState.scale).toBeGreaterThan(HEX_ZOOM_LEVEL);
    await expect(page).toHaveURL(new RegExp(`#${target.order}$`));
    await expect(siblingLocator).toHaveClass(/opacity-50/);

    // Pinch out immediately clears focus without resetting zoom
    await page.evaluate(() => {
      const wrapper = document.querySelector('[data-testid="hex-wrapper"]');
      const parent = wrapper?.parentElement;
      if (!parent) throw new Error("Missing hex-wrapper parent");
      parent.dispatchEvent(
        new WheelEvent("wheel", {
          deltaX: 0,
          deltaY: 20,
          ctrlKey: true,
          clientX: 640,
          clientY: 360,
          bubbles: true,
          cancelable: true,
        }),
      );
    });
    await waitFrames(page, 2);

    await expect(page).toHaveURL(/\/$/);
    await expect(siblingLocator).toHaveClass(/opacity-100/);
    await expect(siblingLocator).not.toHaveClass(/opacity-50/);
    await expect(
      page.getByRole("button", { name: "Zoom out" }),
    ).not.toBeVisible();

    const afterOutState = await getCanvasState(page);
    expect(afterOutState.scale).toBeGreaterThan(3.0);
    expect(afterOutState.scale).toBeLessThan(zoomedInState.scale);
  });

  test("dragging away from a focused hexagon on desktop clears focus without resetting zoom", async ({
    page,
  }) => {
    await waitForCanvasReady(page);

    const hexes = await page.evaluate(() => {
      const elements = Array.from(
        document.querySelectorAll<SVGElement>("[data-hex-order]"),
      );
      const visible: Array<{ order: string; cx: number; cy: number }> = [];
      for (const hex of elements) {
        const rect = hex.getBoundingClientRect();
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        if (cx > 100 && cx < 1180 && cy > 100 && cy < 620) {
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

    await page.mouse.click(target.cx, target.cy);
    await expect(page).toHaveURL(new RegExp(`#${target.order}$`));
    await waitFrames(page, 3);

    const beforeDrag = await getCanvasState(page);
    expect(Math.abs(beforeDrag.scale - HEX_ZOOM_LEVEL)).toBeLessThanOrEqual(
      0.05,
    );
    await expect(siblingLocator).toHaveClass(/opacity-50/);
    await expect(page.getByRole("button", { name: "Zoom out" })).toBeVisible();

    await page.mouse.move(640, 360);
    await page.mouse.down();
    await page.mouse.move(480, 280, { steps: 5 });
    await page.mouse.up();
    await page.waitForTimeout(120);
    await waitFrames(page, 2);

    await expect(page).toHaveURL(/\/$/);
    await expect(siblingLocator).toHaveClass(/opacity-100/);
    await expect(siblingLocator).not.toHaveClass(/opacity-50/);
    await expect(
      page.getByRole("button", { name: "Zoom out" }),
    ).not.toBeVisible();

    const afterDrag = await getCanvasState(page);
    expect(afterDrag.rect.left - beforeDrag.rect.left).toBeLessThan(-50);
    expect(afterDrag.rect.top - beforeDrag.rect.top).toBeLessThan(-50);
    expect(Math.abs(afterDrag.scale - HEX_ZOOM_LEVEL)).toBeLessThanOrEqual(
      0.05,
    );
  });
});
