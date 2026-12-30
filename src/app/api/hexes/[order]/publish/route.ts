import { metric } from "@vercel/functions";
import { revalidateTag } from "next/cache";
import { NextResponse } from "next/server";
import { z } from "zod";
import { HEXES_CACHE_TAG, publishOwnedDraftHex } from "@/lib/hex-repository";
import {
  assertSameOrigin,
  buildClearDraftCookieOptions,
  getDraftHexIdFromCookies,
} from "@/lib/session";
import { trixelsSchema } from "@/lib/trixels";

const publishBodySchema = z
  .object({
    trixels: trixelsSchema.optional(),
  })
  .optional();

function parseOrderParam(raw: string): number | null {
  if (!/^\d+$/.test(raw)) return null;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isSafeInteger(parsed) || parsed <= 0) return null;
  return parsed;
}

export async function POST(
  request: Request,
  context: { params: Promise<{ order: string }> },
) {
  if (!assertSameOrigin(request)) {
    return NextResponse.json({ error: "Invalid request origin" }, { status: 403 });
  }

  const startedAt = performance.now();
  const { order: orderParam } = await context.params;
  const order = parseOrderParam(orderParam);
  if (!order) {
    return NextResponse.json({ error: "Invalid hexagon order" }, { status: 400 });
  }

  const draftHexId = await getDraftHexIdFromCookies();
  if (!draftHexId) {
    metric("hexy.hex.published", 1, { outcome: "unauthorized" });
    return NextResponse.json({ error: "Draft session required" }, { status: 401 });
  }

  let trixelsOverride = undefined;
  const contentLength = request.headers.get("content-length");
  if (contentLength !== "0") {
    const rawText = await request.text();
    if (rawText.trim().length > 0) {
      let jsonBody: unknown;
      try {
        jsonBody = JSON.parse(rawText);
      } catch {
        return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
      }

      const parsed = publishBodySchema.safeParse(jsonBody);
      if (!parsed.success) {
        metric("hexy.hex.published", 1, { outcome: "invalid_payload" });
        return NextResponse.json(
          { error: "Invalid trixel colours" },
          { status: 400 },
        );
      }
      trixelsOverride = parsed.data?.trixels;
    }
  }

  try {
    const result = await publishOwnedDraftHex(draftHexId, order, trixelsOverride);

    if (result.status === "not_found") {
      metric("hexy.hex.published", 1, { outcome: "not_found" });
      return NextResponse.json(
        { error: "Draft hexagon not found or not owned by this session" },
        { status: 404 },
      );
    }

    if (result.status === "too_few_colours") {
      metric("hexy.hex.published", 1, { outcome: "too_few_colours" });
      return NextResponse.json(
        { error: "Use at least three colours before publishing your hexagon." },
        { status: 400 },
      );
    }

    revalidateTag(HEXES_CACHE_TAG, { expire: 0 });
    metric("hexy.hex.published", 1, { outcome: "success" });

    const response = NextResponse.json({
      status: "published",
      redirectTo: `/#${result.hex.order}`,
    });
    response.cookies.set(buildClearDraftCookieOptions());
    return response;
  } catch (error) {
    console.error("[api/hexes/[order]/publish] POST failed:", error);
    metric("hexy.hex.published", 1, { outcome: "error" });
    return NextResponse.json(
      { error: "Failed to publish hexagon" },
      { status: 500 },
    );
  } finally {
    metric("hexy.hex.publish_duration_ms", performance.now() - startedAt);
  }
}
