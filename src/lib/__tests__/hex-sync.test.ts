import { describe, expect, it } from "vitest";
import type { PublicHexSlot } from "@/lib/hex-layout";
import {
  diffPublicHexLayers,
  getNextSyncDelayMs,
  HEX_SYNC_ACTIVE_INTERVAL_MS,
  HEX_SYNC_IDLE_INTERVAL_MS,
  HEX_SYNC_MAX_BACKOFF_MS,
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
