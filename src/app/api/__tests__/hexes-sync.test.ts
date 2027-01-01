import { beforeEach, describe, expect, it, vi } from "vitest";
import type { HexRecord } from "@/lib/hex-layout";
import { createDefaultTrixels } from "@/lib/trixels";

const mockGetCachedHexesOrdered = vi.fn<() => Promise<HexRecord[]>>();
const mockMetric = vi.fn();

vi.mock("@vercel/functions", () => ({
  metric: (...args: unknown[]) => mockMetric(...args),
  attachDatabasePool: vi.fn(),
}));

vi.mock("@/lib/hex-repository", () => ({
  getCachedHexesOrdered: () => mockGetCachedHexesOrdered(),
}));

import { GET } from "@/app/api/hexes/route";

function sampleRecords(): HexRecord[] {
  const secretDraftTrixels = createDefaultTrixels();
  secretDraftTrixels.a1 = "#3B82F6";

  return [
    {
      id: 1,
      order: 1,
      draft: false,
      countryCode: "GB",
      trixels: createDefaultTrixels(),
      createdAt: "2026-12-30T17:00:00.000Z",
      updatedAt: "2026-12-30T17:00:00.000Z",
    },
    {
      id: 2,
      order: 2,
      draft: true,
      countryCode: "US",
      trixels: secretDraftTrixels,
      createdAt: "2026-12-30T17:05:00.000Z",
      updatedAt: "2026-12-30T17:05:00.000Z",
    },
  ];
}

describe("GET /api/hexes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetCachedHexesOrdered.mockResolvedValue(sampleRecords());
  });

  it("returns 200 with CDN cache headers, ETag, and masked draft trixels", async () => {
    const response = await GET(new Request("http://localhost:3000/api/hexes"));
    const body = (await response.json()) as {
      layers: Array<Array<Record<string, unknown>>>;
      wrapperSize: { width: number; height: number };
      etag: string;
    };

    expect(response.status).toBe(200);
    const etag = response.headers.get("etag");
    expect(etag).toMatch(/^"[A-Za-z0-9_-]{24}"$/);
    expect(body.etag).toBe(etag);
    expect(response.headers.get("cache-control")).toBe(
      "public, max-age=0, must-revalidate",
    );
    expect(response.headers.get("cdn-cache-control")).toBe(
      "public, s-maxage=15, stale-while-revalidate=30",
    );
    expect(response.headers.get("vercel-cdn-cache-control")).toBe(
      "public, s-maxage=15, stale-while-revalidate=30",
    );
    expect(response.headers.get("vary")).toBeNull();

    // Draft hex (order 2) must not expose trixels or countryCode
    const flatSlots = body.layers.flat();
    const draftSlot = flatSlots.find((slot) => slot.order === 2);
    expect(draftSlot).toBeDefined();
    expect(draftSlot?.draft).toBe(true);
    expect("trixels" in (draftSlot ?? {})).toBe(false);
    expect("countryCode" in (draftSlot ?? {})).toBe(false);
    expect(mockMetric).toHaveBeenCalledWith("hexy.hexes.sync", 1, {
      outcome: "updated",
    });
  });

  it("returns 304 Not Modified for exact, weak, list, and wildcard If-None-Match", async () => {
    const initial = await GET(new Request("http://localhost:3000/api/hexes"));
    const etag = initial.headers.get("etag")!;

    for (const headerValue of [
      etag,
      `W/${etag}`,
      `"other-tag", ${etag}`,
      "*",
    ]) {
      mockMetric.mockClear();
      const response = await GET(
        new Request("http://localhost:3000/api/hexes", {
          headers: { "If-None-Match": headerValue },
        }),
      );

      expect(response.status).toBe(304);
      expect(await response.text()).toBe("");
      expect(response.headers.get("etag")).toBe(etag);
      expect(mockMetric).toHaveBeenCalledWith("hexy.hexes.sync", 1, {
        outcome: "not_modified",
      });
    }
  });

  it("returns 200 when If-None-Match is stale or different", async () => {
    const response = await GET(
      new Request("http://localhost:3000/api/hexes", {
        headers: { "If-None-Match": '"stale-etag-value"' },
      }),
    );

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.etag).toBe(response.headers.get("etag"));
  });

  it("returns 500 with no-store and hides internal errors on failure", async () => {
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    mockGetCachedHexesOrdered.mockRejectedValue(
      new Error("postgres://secret@db.internal:5432/app down"),
    );

    const response = await GET(new Request("http://localhost:3000/api/hexes"));
    const body = await response.json();

    expect(response.status).toBe(500);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(body).toEqual({ error: "Unable to load hexagons right now." });
    expect(JSON.stringify(body)).not.toContain("secret");
    expect(mockMetric).toHaveBeenCalledWith("hexy.hexes.sync", 1, {
      outcome: "error",
    });

    consoleSpy.mockRestore();
  });

  it("omits expired drafts from the board snapshot and changes the ETag as time advances", async () => {
    vi.useFakeTimers();
    try {
      const baseTime = new Date("2027-01-01T12:00:00.000Z");
      vi.setSystemTime(baseTime);

      const records = sampleRecords();
      const fixedRecords: HexRecord[] = [
        records[0]!,
        {
          ...records[1]!,
          expiresAt: "2027-01-01T12:10:00.000Z",
        },
        {
          id: 3,
          order: 3,
          draft: true,
          countryCode: "CA",
          trixels: createDefaultTrixels(),
          createdAt: "2026-12-30T17:10:00.000Z",
          updatedAt: "2026-12-30T17:10:00.000Z",
          expiresAt: null,
        },
      ];
      mockGetCachedHexesOrdered.mockResolvedValue(fixedRecords);

      const beforeRes = await GET(new Request("http://localhost:3000/api/hexes"));
      const beforeBody = (await beforeRes.json()) as {
        layers: Array<Array<Record<string, unknown>>>;
        etag: string;
      };
      const beforeOrders = beforeBody.layers
        .flat()
        .filter((slot) => !slot.empty)
        .map((slot) => slot.order);
      expect(beforeOrders).toEqual([1, 2, 3]);

      // Advance clock past draft #2's deadline with identical cached records
      vi.setSystemTime(new Date("2027-01-01T12:10:01.000Z"));

      const afterRes = await GET(new Request("http://localhost:3000/api/hexes"));
      const afterBody = (await afterRes.json()) as {
        layers: Array<Array<Record<string, unknown>>>;
        etag: string;
      };
      const afterOrders = afterBody.layers
        .flat()
        .filter((slot) => !slot.empty)
        .map((slot) => slot.order);

      expect(afterOrders).toEqual([1, 3]);
      expect(afterBody.etag).not.toBe(beforeBody.etag);
    } finally {
      vi.useRealTimers();
    }
  });
});
