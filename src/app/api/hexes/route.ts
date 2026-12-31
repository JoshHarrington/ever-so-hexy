import { metric } from "@vercel/functions";
import { NextResponse } from "next/server";
import {
  getCachedPublicHexBoardSnapshot,
  isEtagMatch,
} from "@/lib/hex-board";

export const dynamic = "force-dynamic";

const CDN_CACHE_DIRECTIVE = "public, s-maxage=15, stale-while-revalidate=30";

export async function GET(request: Request) {
  const startedAt = performance.now();

  try {
    const snapshot = await getCachedPublicHexBoardSnapshot();
    const headers: Record<string, string> = {
      ETag: snapshot.etag,
      "Cache-Control": "public, max-age=0, must-revalidate",
      "CDN-Cache-Control": CDN_CACHE_DIRECTIVE,
      "Vercel-CDN-Cache-Control": CDN_CACHE_DIRECTIVE,
    };

    if (isEtagMatch(request.headers.get("if-none-match"), snapshot.etag)) {
      metric("hexy.hexes.sync", 1, { outcome: "not_modified" });
      return new NextResponse(null, { status: 304, headers });
    }

    metric("hexy.hexes.sync", 1, { outcome: "updated" });
    return NextResponse.json(
      {
        layers: snapshot.layers,
        wrapperSize: snapshot.wrapperSize,
        etag: snapshot.etag,
      },
      { status: 200, headers },
    );
  } catch (error) {
    console.error("[api/hexes] GET failed:", error);
    metric("hexy.hexes.sync", 1, { outcome: "error" });
    return NextResponse.json(
      { error: "Unable to load hexagons right now." },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  } finally {
    metric("hexy.hexes.sync_duration_ms", performance.now() - startedAt);
  }
}
