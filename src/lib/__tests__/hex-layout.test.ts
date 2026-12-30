import { describe, expect, it } from "vitest";
import {
  buildPublicHexLayers,
  getHexWrapperSize,
  splitIntoLayers,
  type HexRecord,
} from "../hex-layout";
import { createDefaultTrixels } from "../trixels";

function makeHex(overrides: Partial<HexRecord> & { id: number; order: number }): HexRecord {
  return {
    draft: true,
    countryCode: "BR",
    trixels: createDefaultTrixels(),
    createdAt: new Date("2026-01-01T00:00:00.000Z"),
    updatedAt: new Date("2026-01-01T00:00:00.000Z"),
    ...overrides,
  };
}

describe("splitIntoLayers", () => {
  it("returns empty array when no hexes exist", () => {
    expect(splitIntoLayers([])).toEqual([]);
  });

  it("splits 60 sequential hexes into 11 layers", () => {
    const hexes = Array.from({ length: 60 }, (_, i) => ({ order: i + 1 }));
    const layers = splitIntoLayers(hexes);

    expect(layers).toHaveLength(11);
    expect(layers[0]).toHaveLength(1);
    expect(layers[0]?.[0]?.order).toBe(1);
    expect(layers[10]?.[layers[10].length - 1]?.order).toBe(60);
  });

  it("preserves null gap placeholders for missing orders", () => {
    const hexes = [{ order: 1 }, { order: 3 }, { order: 4 }, { order: 6 }];
    const layers = splitIntoLayers(hexes);

    expect(layers.flat()).toHaveLength(6);
    expect(layers[1]?.[0]).toBeNull();
    expect(layers[1]?.[1]?.order).toBe(3);
    expect(layers[2]?.[1]).toBeNull();
    expect(layers[2]?.[2]?.order).toBe(6);
  });

  it("handles 300 hexes with missing records identically in layer count", () => {
    const all = Array.from({ length: 300 }, (_, i) => ({ order: i + 1 }));
    const reduced = all.filter((h) => h.order % 7 !== 0 && h.order % 9 !== 0);

    expect(splitIntoLayers(all)).toHaveLength(35);
    expect(splitIntoLayers(reduced)).toHaveLength(35);
  });
});

describe("buildPublicHexLayers", () => {
  it("returns empty layers and default wrapper size for empty input", () => {
    const result = buildPublicHexLayers([]);
    expect(result.layers).toEqual([]);
    expect(result.wrapperSize).toEqual(getHexWrapperSize([]));
    expect(result.currentDraftHex).toBeNull();
  });

  it("positions first hex at gutter (3, 3) and hex #3 correctly", () => {
    const hexes = [
      makeHex({ id: 1, order: 1, draft: false }),
      makeHex({ id: 2, order: 3, draft: false }),
    ];

    const { layers } = buildPublicHexLayers(hexes);
    const first = layers[0]?.[0];
    const third = layers[1]?.[1];

    expect(first && !first.empty ? { top: first.top, left: first.left } : null).toEqual({
      top: 3,
      left: 3,
    });
    expect(third && !third.empty ? { top: third.top, left: third.left } : null).toEqual({
      top: 9,
      left: 6.5,
    });
  });

  it("matches exact 60-hex coordinates", () => {
    const hexes = Array.from({ length: 60 }, (_, i) =>
      makeHex({ id: i + 1, order: i + 1, draft: i % 2 === 0 }),
    );
    const { layers } = buildPublicHexLayers(hexes);

    const first = layers[0]?.[0];
    const secondLayerFirst = layers[1]?.[0];
    const lastLayerLast = layers[10]?.[layers[10].length - 1];

    expect(first && !first.empty ? { top: first.top, left: first.left } : null).toEqual({
      top: 3,
      left: 3,
    });
    expect(
      secondLayerFirst && !secondLayerFirst.empty
        ? { top: secondLayerFirst.top, left: secondLayerFirst.left }
        : null,
    ).toEqual({ top: 3, left: 10 });
    expect(
      lastLayerLast && !lastLayerLast.empty
        ? { top: lastLayerLast.top, left: lastLayerLast.left }
        : null,
    ).toEqual({ top: 27, left: 59 });
  });

  it("masks private data on other users drafts and exposes only owned draft", () => {
    const hexes = [
      makeHex({ id: 1, order: 1, draft: true }),
      makeHex({ id: 2, order: 2, draft: false }),
      makeHex({ id: 3, order: 3, draft: true }),
    ];

    const { layers, currentDraftHex } = buildPublicHexLayers(hexes, 1);

    const owned = layers[0]?.[0];
    const published = layers[1]?.[0];
    const otherDraft = layers[1]?.[1];

    expect(owned && !owned.empty && "trixels" in owned).toBe(true);
    expect(currentDraftHex?.order).toBe(1);
    expect(published && !published.empty && "trixels" in published).toBe(true);
    expect(otherDraft && !otherDraft.empty && "trixels" in otherDraft).toBe(false);
    expect(otherDraft && !otherDraft.empty && "countryCode" in otherDraft).toBe(false);
  });

  it("handles ISO string timestamps returned from JSON-serialized caches", () => {
    const iso = "2026-12-30T17:00:00.000Z";
    const hexes = [
      makeHex({
        id: 1,
        order: 1,
        draft: false,
        createdAt: iso,
        updatedAt: iso,
      }),
    ];

    const { layers } = buildPublicHexLayers(hexes);
    const slot = layers[0]?.[0];

    expect(slot && !slot.empty && "createdAt" in slot ? slot.createdAt : null).toBe(
      iso,
    );
  });
});
