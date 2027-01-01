import { metric } from "@vercel/functions";
import { revalidateTag } from "next/cache";
import { NextResponse } from "next/server";
import { z } from "zod";
import { HEXES_CACHE_TAG, keepAliveOwnedDraftHex } from "@/lib/hex-repository";
import {
  checkRateLimit,
  getClientRateLimitKey,
  recordRateLimitHit,
} from "@/lib/rate-limit";
import {
  assertSameOrigin,
  getDraftHexIdFromCookies,
} from "@/lib/session";

const KEEP_ALIVE_LIMIT = 30;
const KEEP_ALIVE_WINDOW_MS = 5 * 60 * 1000;

const keepAliveBodySchema = z
  .object({
    reason: z.enum(["activity", "continue", "refocus_grace"]).default("continue"),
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
    metric("hexy.draft.keep_alive", 1, { outcome: "unauthorized", reason: "none" });
    return NextResponse.json({ error: "Draft session required" }, { status: 401 });
  }

  let reason: "activity" | "continue" | "refocus_grace" = "continue";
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

      const parsed = keepAliveBodySchema.safeParse(jsonBody);
      if (!parsed.success) {
        metric("hexy.draft.keep_alive", 1, {
          outcome: "invalid_payload",
          reason: "invalid",
        });
        return NextResponse.json(
          { error: "Invalid keep-alive reason" },
          { status: 400 },
        );
      }

      if (parsed.data?.reason) {
        reason = parsed.data.reason;
      }
    }
  }

  const rateKey = getClientRateLimitKey(request);
  const rate = checkRateLimit(
    "draft_keep_alive",
    rateKey,
    KEEP_ALIVE_LIMIT,
    KEEP_ALIVE_WINDOW_MS,
  );
  if (!rate.allowed) {
    metric("hexy.draft.keep_alive", 1, { outcome: "rate_limited", reason });
    return NextResponse.json(
      { error: "Too many keep-alive requests. Please slow down." },
      {
        status: 429,
        headers: { "Retry-After": String(rate.retryAfterSeconds) },
      },
    );
  }
  recordRateLimitHit("draft_keep_alive", rateKey, KEEP_ALIVE_WINDOW_MS);

  try {
    const result = await keepAliveOwnedDraftHex(draftHexId, order, reason);

    if (result.status === "not_found") {
      metric("hexy.draft.keep_alive", 1, { outcome: "not_found", reason });
      return NextResponse.json(
        { error: "Draft hexagon not found or not owned by this session" },
        { status: 404 },
      );
    }

    if (result.status === "expired") {
      revalidateTag(HEXES_CACHE_TAG, { expire: 0 });
      metric("hexy.draft.keep_alive", 1, { outcome: "expired", reason });
      // Do not clear the shared cookie on automatic expiry: a delayed response
      // from an older tab must not wipe a replacement draft cookie.
      return NextResponse.json(
        { error: "Draft hexagon has expired", expired: true },
        { status: 410 },
      );
    }

    if (result.shouldRevalidateBoard) {
      revalidateTag(HEXES_CACHE_TAG, { expire: 0 });
    }

    metric("hexy.draft.keep_alive", 1, { outcome: "success", reason });
    return NextResponse.json({
      status: "ok",
      touched: Boolean(result.hex.touched),
      expiresAt:
        result.hex.expiresAt instanceof Date
          ? result.hex.expiresAt.toISOString()
          : (result.hex.expiresAt ?? null),
      serverNow: new Date().toISOString(),
    });
  } catch (error) {
    console.error("[api/hexes/[order]/keep-alive] POST failed:", error);
    metric("hexy.draft.keep_alive", 1, { outcome: "error", reason });
    return NextResponse.json(
      { error: "Failed to extend draft hexagon" },
      { status: 500 },
    );
  } finally {
    metric("hexy.draft.keep_alive_duration_ms", performance.now() - startedAt);
  }
}
