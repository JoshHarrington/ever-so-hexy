import { describe, expect, it } from "vitest";
import {
  computePinchTransform,
  createPinchAnchor,
  getDistance,
  getMidpoint,
  type CanvasTransform,
  type Point,
} from "../pinch-zoom";

function localToScreen(local: Point, transform: CanvasTransform, origin: Point) {
  return {
    x: origin.x + transform.scale * (local.x + transform.x),
    y: origin.y + transform.scale * (local.y + transform.y),
  };
}

function screenToLocal(screen: Point, transform: CanvasTransform, origin: Point) {
  return {
    x: (screen.x - origin.x) / transform.scale - transform.x,
    y: (screen.y - origin.y) / transform.scale - transform.y,
  };
}

describe("getMidpoint and getDistance", () => {
  it("computes midpoint between two pointers", () => {
    expect(getMidpoint({ x: 100, y: 200 }, { x: 300, y: 500 })).toEqual({
      x: 200,
      y: 350,
    });
  });

  it("computes euclidean distance between two pointers", () => {
    expect(getDistance({ x: 10, y: 20 }, { x: 13, y: 24 })).toBeCloseTo(5, 10);
  });
});

describe("createPinchAnchor", () => {
  it("returns null when fingers are closer than 1px", () => {
    expect(
      createPinchAnchor({
        pointerA: { x: 200, y: 300 },
        pointerB: { x: 200.4, y: 300.4 },
        origin: { x: 0, y: 0 },
        transform: { scale: 1, x: 0, y: 0 },
      }),
    ).toBeNull();
  });
});

describe("computePinchTransform", () => {
  it("keeps midpoint and individual finger points anchored during a 2x spread", () => {
    const origin = { x: 0, y: 0 };
    const startTransform: CanvasTransform = { scale: 1, x: -120, y: -240 };
    const startA = { x: 230, y: 560 };
    const startB = { x: 310, y: 560 };
    const endA = { x: 190, y: 560 };
    const endB = { x: 350, y: 560 };

    const anchor = createPinchAnchor({
      pointerA: startA,
      pointerB: startB,
      origin,
      transform: startTransform,
    });
    expect(anchor).not.toBeNull();

    const midLocal = screenToLocal(getMidpoint(startA, startB), startTransform, origin);
    const localA = screenToLocal(startA, startTransform, origin);
    const localB = screenToLocal(startB, startTransform, origin);

    const next = computePinchTransform({
      anchor: anchor!,
      pointerA: endA,
      pointerB: endB,
      origin,
      minScale: 1,
      maxScale: 5,
    });

    expect(next.scale).toBeCloseTo(2, 10);

    const midAfter = localToScreen(midLocal, next, origin);
    expect(midAfter.x).toBeCloseTo(270, 8);
    expect(midAfter.y).toBeCloseTo(560, 8);

    const screenAAfter = localToScreen(localA, next, origin);
    expect(screenAAfter.x).toBeCloseTo(endA.x, 8);
    expect(screenAAfter.y).toBeCloseTo(endA.y, 8);

    const screenBAfter = localToScreen(localB, next, origin);
    expect(screenBAfter.x).toBeCloseTo(endB.x, 8);
    expect(screenBAfter.y).toBeCloseTo(endB.y, 8);
  });

  it("keeps midpoint anchored during a 0.5x pinch out", () => {
    const origin = { x: 0, y: 0 };
    const startTransform: CanvasTransform = { scale: 2.5, x: -50, y: -90 };
    const startA = { x: 60, y: 300 };
    const startB = { x: 220, y: 300 };
    const endA = { x: 100, y: 300 };
    const endB = { x: 180, y: 300 };

    const anchor = createPinchAnchor({
      pointerA: startA,
      pointerB: startB,
      origin,
      transform: startTransform,
    })!;

    const midLocal = screenToLocal(getMidpoint(startA, startB), startTransform, origin);
    const next = computePinchTransform({
      anchor,
      pointerA: endA,
      pointerB: endB,
      origin,
      minScale: 1,
      maxScale: 5,
    });

    expect(next.scale).toBeCloseTo(1.25, 10);
    const midAfter = localToScreen(midLocal, next, origin);
    expect(midAfter.x).toBeCloseTo(140, 8);
    expect(midAfter.y).toBeCloseTo(300, 8);
  });

  it("follows the moving midpoint during simultaneous spread and drag", () => {
    const origin = { x: 0, y: 0 };
    const startTransform: CanvasTransform = { scale: 1.2, x: -30, y: -70 };
    const startA = { x: 220, y: 540 };
    const startB = { x: 300, y: 540 };
    const endA = { x: 90, y: 380 };
    const endB = { x: 250, y: 380 };

    const anchor = createPinchAnchor({
      pointerA: startA,
      pointerB: startB,
      origin,
      transform: startTransform,
    })!;

    const startMidLocal = screenToLocal(
      getMidpoint(startA, startB),
      startTransform,
      origin,
    );

    const next = computePinchTransform({
      anchor,
      pointerA: endA,
      pointerB: endB,
      origin,
      minScale: 1,
      maxScale: 5,
    });

    expect(next.scale).toBeCloseTo(2.4, 10);
    const midAfter = localToScreen(startMidLocal, next, origin);
    expect(midAfter.x).toBeCloseTo(170, 8);
    expect(midAfter.y).toBeCloseTo(380, 8);
  });

  it("clamps scale to minScale and maxScale while keeping midpoint pinned", () => {
    const origin = { x: 0, y: 0 };
    const startTransform: CanvasTransform = { scale: 3, x: -40, y: -60 };
    const startA = { x: 150, y: 400 };
    const startB = { x: 250, y: 400 };

    const anchor = createPinchAnchor({
      pointerA: startA,
      pointerB: startB,
      origin,
      transform: startTransform,
    })!;
    const midLocal = screenToLocal(getMidpoint(startA, startB), startTransform, origin);

    const zoomedMax = computePinchTransform({
      anchor,
      pointerA: { x: 50, y: 400 },
      pointerB: { x: 350, y: 400 },
      origin,
      minScale: 1,
      maxScale: 5,
    });
    expect(zoomedMax.scale).toBe(5);
    expect(localToScreen(midLocal, zoomedMax, origin).x).toBeCloseTo(200, 8);
    expect(localToScreen(midLocal, zoomedMax, origin).y).toBeCloseTo(400, 8);

    const zoomedMin = computePinchTransform({
      anchor,
      pointerA: { x: 190, y: 400 },
      pointerB: { x: 210, y: 400 },
      origin,
      minScale: 1,
      maxScale: 5,
    });
    expect(zoomedMin.scale).toBe(1);
    expect(localToScreen(midLocal, zoomedMin, origin).x).toBeCloseTo(200, 8);
    expect(localToScreen(midLocal, zoomedMin, origin).y).toBeCloseTo(400, 8);
  });

  it("respects a non-zero container origin offset", () => {
    const origin = { x: 24, y: 56 };
    const startTransform: CanvasTransform = { scale: 1.5, x: -15, y: -25 };
    const startA = { x: 140, y: 320 };
    const startB = { x: 220, y: 360 };
    const endA = { x: 100, y: 260 };
    const endB = { x: 260, y: 340 };

    const anchor = createPinchAnchor({
      pointerA: startA,
      pointerB: startB,
      origin,
      transform: startTransform,
    })!;
    const midLocal = screenToLocal(getMidpoint(startA, startB), startTransform, origin);

    const next = computePinchTransform({
      anchor,
      pointerA: endA,
      pointerB: endB,
      origin,
      minScale: 1,
      maxScale: 5,
    });

    const endMid = getMidpoint(endA, endB);
    const midAfter = localToScreen(midLocal, next, origin);
    expect(midAfter.x).toBeCloseTo(endMid.x, 8);
    expect(midAfter.y).toBeCloseTo(endMid.y, 8);
  });
});
