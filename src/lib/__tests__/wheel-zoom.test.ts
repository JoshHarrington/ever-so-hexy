import { describe, expect, it } from "vitest";
import {
  computeWheelZoomTarget,
  LINE_DELTA_PX,
  MAX_ZOOM_EXPONENT_PER_EVENT,
  normalizeWheelDelta,
  PAGE_DELTA_PX,
  PINCH_ZOOM_SENSITIVITY,
  WHEEL_ZOOM_SENSITIVITY,
} from "../wheel-zoom";

function simulatePanzoomFocalZoom(
  state: { scale: number; x: number; y: number },
  target: { scale: number; focal: { x: number; y: number } },
) {
  const { scale: toScale, focal } = target;
  const { scale, x, y } = state;
  const toX = (focal.x / toScale - focal.x / scale + x * toScale) / toScale;
  const toY = (focal.y / toScale - focal.y / scale + y * toScale) / toScale;
  return { scale: toScale, x: toX, y: toY };
}

describe("normalizeWheelDelta", () => {
  it("returns pixel deltaY directly when deltaMode is 0", () => {
    expect(
      normalizeWheelDelta({
        deltaX: 0,
        deltaY: -120,
        deltaMode: 0,
        shiftKey: false,
      }),
    ).toBe(-120);
  });

  it("converts line mode deltaY using LINE_DELTA_PX", () => {
    expect(
      normalizeWheelDelta({
        deltaX: 0,
        deltaY: 3,
        deltaMode: 1,
        shiftKey: false,
      }),
    ).toBe(3 * LINE_DELTA_PX);
  });

  it("converts page mode deltaY using PAGE_DELTA_PX", () => {
    expect(
      normalizeWheelDelta({
        deltaX: 0,
        deltaY: -1,
        deltaMode: 2,
        shiftKey: false,
      }),
    ).toBe(-PAGE_DELTA_PX);
  });

  it("returns 0 when deltaY is 0 and shiftKey is not held", () => {
    expect(
      normalizeWheelDelta({
        deltaX: 50,
        deltaY: 0,
        deltaMode: 0,
        shiftKey: false,
      }),
    ).toBe(0);
    expect(
      normalizeWheelDelta({
        deltaX: 0,
        deltaY: 0,
        deltaMode: 0,
        shiftKey: false,
      }),
    ).toBe(0);
  });

  it("falls back to deltaX when shiftKey is held and deltaY is 0", () => {
    expect(
      normalizeWheelDelta({
        deltaX: -40,
        deltaY: 0,
        deltaMode: 0,
        shiftKey: true,
      }),
    ).toBe(-40);
    expect(
      normalizeWheelDelta({
        deltaX: 2,
        deltaY: 0,
        deltaMode: 1,
        shiftKey: true,
      }),
    ).toBe(2 * LINE_DELTA_PX);
  });
});

describe("computeWheelZoomTarget", () => {
  it("returns null for zero delta", () => {
    expect(
      computeWheelZoomTarget({
        currentScale: 1.4,
        cursorOffset: { x: 400, y: 300 },
        delta: 0,
        ctrlKey: false,
        minScale: 1,
        maxScale: 5,
      }),
    ).toBeNull();
  });

  it("scales proportionally so many small trackpad events match one wheel notch", () => {
    let scale = 1.4;
    for (let i = 0; i < 25; i++) {
      const target = computeWheelZoomTarget({
        currentScale: scale,
        cursorOffset: { x: 400, y: 300 },
        delta: -4,
        ctrlKey: false,
        minScale: 1,
        maxScale: 5,
      });
      expect(target).not.toBeNull();
      scale = target!.scale;
    }

    const singleNotch = computeWheelZoomTarget({
      currentScale: 1.4,
      cursorOffset: { x: 400, y: 300 },
      delta: -100,
      ctrlKey: false,
      minScale: 1,
      maxScale: 5,
    });

    expect(singleNotch).not.toBeNull();
    expect(scale).toBeCloseTo(singleNotch!.scale, 10);
    expect(scale).toBeCloseTo(1.4 * Math.exp(100 * WHEEL_ZOOM_SENSITIVITY), 10);
  });

  it("caps single large wheel spikes by MAX_ZOOM_EXPONENT_PER_EVENT", () => {
    const zoomIn = computeWheelZoomTarget({
      currentScale: 2,
      cursorOffset: { x: 300, y: 200 },
      delta: -2000,
      ctrlKey: false,
      minScale: 1,
      maxScale: 5,
    });
    expect(zoomIn?.scale).toBeCloseTo(
      2 * Math.exp(MAX_ZOOM_EXPONENT_PER_EVENT),
      10,
    );

    const zoomOut = computeWheelZoomTarget({
      currentScale: 2,
      cursorOffset: { x: 300, y: 200 },
      delta: 2000,
      ctrlKey: false,
      minScale: 1,
      maxScale: 5,
    });
    expect(zoomOut?.scale).toBeCloseTo(
      2 * Math.exp(-MAX_ZOOM_EXPONENT_PER_EVENT),
      10,
    );
  });

  it("reverses exactly when zooming in and out by equal deltas", () => {
    const startScale = 1.4;
    const zoomIn = computeWheelZoomTarget({
      currentScale: startScale,
      cursorOffset: { x: 500, y: 350 },
      delta: -100,
      ctrlKey: false,
      minScale: 1,
      maxScale: 5,
    });
    expect(zoomIn).not.toBeNull();

    const zoomOut = computeWheelZoomTarget({
      currentScale: zoomIn!.scale,
      cursorOffset: { x: 500, y: 350 },
      delta: 100,
      ctrlKey: false,
      minScale: 1,
      maxScale: 5,
    });
    expect(zoomOut).not.toBeNull();
    expect(zoomOut!.scale).toBeCloseTo(startScale, 10);
  });

  it("clamps to minScale and maxScale and returns null when already at bounds", () => {
    const atMin = computeWheelZoomTarget({
      currentScale: 1,
      cursorOffset: { x: 300, y: 200 },
      delta: 100,
      ctrlKey: false,
      minScale: 1,
      maxScale: 5,
    });
    expect(atMin).toBeNull();

    const nearMin = computeWheelZoomTarget({
      currentScale: 1.02,
      cursorOffset: { x: 300, y: 200 },
      delta: 100,
      ctrlKey: false,
      minScale: 1,
      maxScale: 5,
    });
    expect(nearMin?.scale).toBe(1);

    const atMax = computeWheelZoomTarget({
      currentScale: 5,
      cursorOffset: { x: 300, y: 200 },
      delta: -100,
      ctrlKey: false,
      minScale: 1,
      maxScale: 5,
    });
    expect(atMax).toBeNull();

    const nearMax = computeWheelZoomTarget({
      currentScale: 4.9,
      cursorOffset: { x: 300, y: 200 },
      delta: -100,
      ctrlKey: false,
      minScale: 1,
      maxScale: 5,
    });
    expect(nearMax?.scale).toBe(5);
  });

  it("uses higher sensitivity for pinch (ctrlKey) events and still caps spikes", () => {
    const pinch = computeWheelZoomTarget({
      currentScale: 1.4,
      cursorOffset: { x: 400, y: 260 },
      delta: -15,
      ctrlKey: true,
      minScale: 1,
      maxScale: 5,
    });
    expect(pinch?.scale).toBeCloseTo(
      1.4 * Math.exp(15 * PINCH_ZOOM_SENSITIVITY),
      10,
    );

    const pinchSpike = computeWheelZoomTarget({
      currentScale: 1.4,
      cursorOffset: { x: 400, y: 260 },
      delta: -200,
      ctrlKey: true,
      minScale: 1,
      maxScale: 5,
    });
    expect(pinchSpike?.scale).toBeCloseTo(
      1.4 * Math.exp(MAX_ZOOM_EXPONENT_PER_EVENT),
      10,
    );
  });

  it("keeps the local canvas point under the cursor fixed under Panzoom origin 0 0 math", () => {
    const cases = [
      { state: { scale: 1.4, x: -120, y: -80 }, cursor: { x: 240, y: 180 }, delta: -100 },
      { state: { scale: 2.3, x: -45.5, y: 30.25 }, cursor: { x: 920, y: 520 }, delta: -100 },
      { state: { scale: 3.1, x: 15, y: -210 }, cursor: { x: 820, y: 440 }, delta: 100 },
      { state: { scale: 1.05, x: 0, y: 0 }, cursor: { x: 100, y: 600 }, delta: 100 },
    ];

    for (const { state, cursor, delta } of cases) {
      const target = computeWheelZoomTarget({
        currentScale: state.scale,
        cursorOffset: cursor,
        delta,
        ctrlKey: false,
        minScale: 1,
        maxScale: 5,
      });
      expect(target).not.toBeNull();

      // Local coordinate under cursor before zoom: screen = scale * (local + x)
      const localX = cursor.x / state.scale - state.x;
      const localY = cursor.y / state.scale - state.y;

      const next = simulatePanzoomFocalZoom(state, target!);

      // Screen coordinate of the same local point after zoom
      const screenXAfter = next.scale * (localX + next.x);
      const screenYAfter = next.scale * (localY + next.y);

      expect(screenXAfter).toBeCloseTo(cursor.x, 8);
      expect(screenYAfter).toBeCloseTo(cursor.y, 8);
    }
  });
});
