import { describe, expect, it } from "vitest";
import type { PublicHexSlot } from "@/lib/hex-layout";
import {
  diffPublicHexLayers,
  getNextSyncDelayMs,
  HEX_SYNC_ACTIVE_INTERVAL_MS,
  HEX_SYNC_IDLE_INTERVAL_MS,
  HEX_SYNC_MAX_BACKOFF_MS,
  isHexViewedInViewport,
} from "@/lib/hex-sync";
import { createDefaultTrixels } from "@/lib/trixels";

function publishedSlot(order: number): PublicHexSlot {
  return {
    empty: false,
    order,
    draft: false,
    top: 3,
    left: 3 + order * 7,
    createdAt: "2026-12-30T17:00:00.000Z",
    countryCode: "GB",
    trixels: createDefaultTrixels(),
  };
}

function draftSlot(order: number): PublicHexSlot {
  return {
    empty: false,
    order,
    draft: true,
    top: 3,
    left: 3 + order * 7,
  };
}

describe("diffPublicHexLayers", () => {
  it("reports empty diffs when board is unchanged", () => {
    const layers: PublicHexSlot[][] = [[publishedSlot(1), draftSlot(2)]];
    expect(diffPublicHexLayers(layers, layers)).toEqual({
      newlyPublishedOrders: [],
      newlyDraftOrders: [],
      removedOrders: [],
      revealedOrders: [],
    });
  });

  it("detects newly published, draft-to-published, new draft, and removed hexes", () => {
    const prev: PublicHexSlot[][] = [
      [publishedSlot(1), draftSlot(2), { empty: true }, publishedSlot(4)],
    ];
    const next: PublicHexSlot[][] = [
      [publishedSlot(1), publishedSlot(2), draftSlot(3), publishedSlot(5)],
    ];

    expect(diffPublicHexLayers(prev, next)).toEqual({
      newlyPublishedOrders: [2, 5],
      newlyDraftOrders: [3],
      removedOrders: [4],
      revealedOrders: [2, 3, 5],
    });
  });
});

describe("getNextSyncDelayMs", () => {
  it("returns null while tab is hidden", () => {
    expect(
      getNextSyncDelayMs({
        isVisible: false,
        isIdle: false,
        consecutiveErrors: 0,
      }),
    ).toBeNull();
  });

  it("returns active or idle interval when healthy", () => {
    expect(
      getNextSyncDelayMs({
        isVisible: true,
        isIdle: false,
        consecutiveErrors: 0,
      }),
    ).toBe(HEX_SYNC_ACTIVE_INTERVAL_MS);

    expect(
      getNextSyncDelayMs({
        isVisible: true,
        isIdle: true,
        consecutiveErrors: 0,
      }),
    ).toBe(HEX_SYNC_IDLE_INTERVAL_MS);
  });

  it("applies exponential backoff capped at HEX_SYNC_MAX_BACKOFF_MS", () => {
    expect(
      getNextSyncDelayMs({
        isVisible: true,
        isIdle: false,
        consecutiveErrors: 1,
      }),
    ).toBe(HEX_SYNC_ACTIVE_INTERVAL_MS * 2);

    expect(
      getNextSyncDelayMs({
        isVisible: true,
        isIdle: false,
        consecutiveErrors: 2,
      }),
    ).toBe(HEX_SYNC_ACTIVE_INTERVAL_MS * 4);

    expect(
      getNextSyncDelayMs({
        isVisible: true,
        isIdle: false,
        consecutiveErrors: 5,
      }),
    ).toBe(HEX_SYNC_MAX_BACKOFF_MS);
  });
});

describe("isHexViewedInViewport", () => {
  const makeRect = (left: number, top: number, width: number, height: number) => ({
    left,
    top,
    right: left + width,
    bottom: top + height,
    width,
    height,
  });

  it("returns true for centered focused view on desktop and mobile", () => {
    // Desktop: 1280x720, targetZoom = 4
    expect(
      isHexViewedInViewport({
        hexRect: makeRect(430, 110, 420, 490),
        viewport: { width: 1280, height: 720 },
        scale: 4,
        targetZoom: 4,
      }),
    ).toBe(true);

    // Mobile: 390x844, targetZoom = 3
    expect(
      isHexViewedInViewport({
        hexRect: makeRect(35, 232, 320, 380),
        viewport: { width: 390, height: 844 },
        scale: 3,
        targetZoom: 3,
      }),
    ).toBe(true);
  });

  it("returns true when manually zoomed to >= 75% and slightly off-center", () => {
    expect(
      isHexViewedInViewport({
        hexRect: makeRect(600, 180, 320, 370),
        viewport: { width: 1280, height: 720 },
        scale: 3.1,
        targetZoom: 4,
      }),
    ).toBe(true);
  });

  it("returns true when zoomed past viewport width (5x on mobile)", () => {
    expect(
      isHexViewedInViewport({
        hexRect: makeRect(-70, 80, 530, 620),
        viewport: { width: 390, height: 844 },
        scale: 5,
        targetZoom: 3,
      }),
    ).toBe(true);
  });

  it("returns false when zoomed out, off-center, or rect is zero-sized", () => {
    // Too zoomed out (< 75% of targetZoom)
    expect(
      isHexViewedInViewport({
        hexRect: makeRect(540, 260, 200, 220),
        viewport: { width: 1280, height: 720 },
        scale: 2.5,
        targetZoom: 4,
      }),
    ).toBe(false);

    // Off-center near edge
    expect(
      isHexViewedInViewport({
        hexRect: makeRect(950, 150, 420, 490),
        viewport: { width: 1280, height: 720 },
        scale: 4,
        targetZoom: 4,
      }),
    ).toBe(false);

    // Zero-sized rect (e.g. unmocked jsdom layout)
    expect(
      isHexViewedInViewport({
        hexRect: makeRect(0, 0, 0, 0),
        viewport: { width: 1280, height: 720 },
        scale: 4,
        targetZoom: 4,
      }),
    ).toBe(false);
  });
});
