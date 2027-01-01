import { metric } from "@vercel/functions";
import { revalidateTag } from "next/cache";
import { NextResponse } from "next/server";
import { z } from "zod";
import {
  deleteOwnedDraftHex,
  expireOwnedDraftHex,
  HEXES_CACHE_TAG,
  updateOwnedDraftTrixels,
} from "@/lib/hex-repository";
import {
  assertSameOrigin,
  buildClearDraftCookieOptions,
  getDraftHexIdFromCookies,
} from "@/lib/session";
import { trixelsSchema } from "@/lib/trixels";

const updateHexBodySchema = z.object({
  trixels: trixelsSchema,
});

function parseOrderParam(raw: string): number | null {
  if (!/^\d+$/.test(raw)) return null;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isSafeInteger(parsed) || parsed <= 0) return null;
  return parsed;
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ order: string }> },
) {
  if (!assertSameOrigin(request)) {
    return NextResponse.json({ error: "Invalid request origin" }, { status: 403 });
  }

  const { order: orderParam } = await context.params;
  const order = parseOrderParam(orderParam);
  if (!order) {
    return NextResponse.json({ error: "Invalid hexagon order" }, { status: 400 });
  }

  const draftHexId = await getDraftHexIdFromCookies();
  if (!draftHexId) {
    metric("hexy.draft.updated", 1, { outcome: "unauthorized" });
    return NextResponse.json({ error: "Draft session required" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = updateHexBodySchema.safeParse(body);
  if (!parsed.success) {
    metric("hexy.draft.updated", 1, { outcome: "invalid_payload" });
    return NextResponse.json(
      { error: "Invalid trixel colours", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  try {
    const result = await updateOwnedDraftTrixels(
      draftHexId,
      order,
      parsed.data.trixels,
    );

    if (!result) {
      metric("hexy.draft.updated", 1, { outcome: "not_found" });
      return NextResponse.json(
        { error: "Draft hexagon not found or not owned by this session" },
        { status: 404 },
      );
    }

    const { hex: updated, shouldRevalidateBoard } = result;
    if (shouldRevalidateBoard) {
      revalidateTag(HEXES_CACHE_TAG, { expire: 0 });
    }

    metric("hexy.draft.updated", 1, { outcome: "success" });
    return NextResponse.json({
      status: "success",
      serverNow: new Date().toISOString(),
      hex: {
        order: updated.order,
        draft: updated.draft,
        touched: Boolean(updated.touched),
        trixels: updated.trixels,
        updatedAt:
          updated.updatedAt instanceof Date
            ? updated.updatedAt.toISOString()
            : updated.updatedAt,
        expiresAt:
          updated.expiresAt instanceof Date
            ? updated.expiresAt.toISOString()
            : (updated.expiresAt ?? null),
      },
    });
  } catch (error) {
    console.error("[api/hexes/[order]] PATCH failed:", error);
    metric("hexy.draft.updated", 1, { outcome: "error" });
    return NextResponse.json(
      { error: "Failed to save hexagon changes" },
      { status: 500 },
    );
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ order: string }> },
) {
  if (!assertSameOrigin(request)) {
    return NextResponse.json({ error: "Invalid request origin" }, { status: 403 });
  }

  const { order: orderParam } = await context.params;
  const order = parseOrderParam(orderParam);
  if (!order) {
    return NextResponse.json({ error: "Invalid hexagon order" }, { status: 400 });
  }

  const draftHexId = await getDraftHexIdFromCookies();
  if (!draftHexId) {
    metric("hexy.draft.deleted", 1, { outcome: "unauthorized" });
    return NextResponse.json({ error: "Draft session required" }, { status: 401 });
  }

  const onlyIfExpired =
    new URL(request.url).searchParams.get("onlyIfExpired") === "true";

  try {
    if (onlyIfExpired) {
      const result = await expireOwnedDraftHex(draftHexId, order);
      if (result.status === "active") {
        metric("hexy.draft.deleted", 1, { outcome: "still_active" });
        return NextResponse.json(
          {
            error: "Draft is still active",
            touched: Boolean(result.hex.touched),
            expiresAt:
              result.hex.expiresAt instanceof Date
                ? result.hex.expiresAt.toISOString()
                : (result.hex.expiresAt ?? null),
            serverNow: new Date().toISOString(),
          },
          { status: 409 },
        );
      }

      if (result.status === "not_found") {
        metric("hexy.draft.deleted", 1, { outcome: "not_found" });
        const response = NextResponse.json(
          {
            error: "Draft hexagon not found or not owned by this session",
            expired: true,
          },
          { status: 404 },
        );
        response.cookies.set(buildClearDraftCookieOptions());
        return response;
      }

      revalidateTag(HEXES_CACHE_TAG, { expire: 0 });
      metric("hexy.draft.deleted", 1, { outcome: "expired" });

      const response = NextResponse.json({ status: "deleted", redirectTo: "/" });
      response.cookies.set(buildClearDraftCookieOptions());
      return response;
    }

    const deleted = await deleteOwnedDraftHex(draftHexId, order);
    if (!deleted) {
      metric("hexy.draft.deleted", 1, { outcome: "not_found" });
      return NextResponse.json(
        { error: "Draft hexagon not found or not owned by this session" },
        { status: 404 },
      );
    }

    revalidateTag(HEXES_CACHE_TAG, { expire: 0 });
    metric("hexy.draft.deleted", 1, { outcome: "success" });

    const response = NextResponse.json({ status: "deleted", redirectTo: "/" });
    response.cookies.set(buildClearDraftCookieOptions());
    return response;
  } catch (error) {
    console.error("[api/hexes/[order]] DELETE failed:", error);
    metric("hexy.draft.deleted", 1, { outcome: "error" });
    return NextResponse.json(
      { error: "Failed to delete draft hexagon" },
      { status: 500 },
    );
  }
}
