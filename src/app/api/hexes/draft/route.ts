import { metric } from "@vercel/functions";
import { revalidateTag } from "next/cache";
import { NextResponse } from "next/server";
import { getCountryCodeFromHeaders } from "@/lib/geo";
import {
  isDraftExpired,
  SERVER_EXPIRY_GRACE_BUFFER_MS,
} from "@/lib/draft-expiry";
import { buildPublicHexLayers } from "@/lib/hex-layout";
import {
  createDraftHex,
  expireOwnedDraftHex,
  findOwnedDraftHex,
  getAllHexesOrdered,
  HEXES_CACHE_TAG,
} from "@/lib/hex-repository";
import {
  checkRateLimit,
  getClientRateLimitKey,
  recordRateLimitHit,
} from "@/lib/rate-limit";
import {
  assertSameOrigin,
  buildDraftCookieOptions,
  createDraftSessionToken,
  getDraftHexIdFromCookies,
} from "@/lib/session";

const DRAFT_LIMIT = 20;
const DRAFT_WINDOW_MS = 60 * 60 * 1000;

export async function POST(request: Request) {
  if (!assertSameOrigin(request)) {
    return NextResponse.json({ error: "Invalid request origin" }, { status: 403 });
  }

  const startedAt = performance.now();

  try {
    const existingDraftId = await getDraftHexIdFromCookies();
    if (existingDraftId) {
      const existingDraft = await findOwnedDraftHex(existingDraftId);
      if (existingDraft) {
        const nowMs = Date.now();
        let activeDraft = existingDraft;
        let shouldReuse = !isDraftExpired(
          existingDraft,
          nowMs,
          SERVER_EXPIRY_GRACE_BUFFER_MS,
        );

        if (!shouldReuse) {
          const expireResult = await expireOwnedDraftHex(
            existingDraft.id,
            existingDraft.order,
            SERVER_EXPIRY_GRACE_BUFFER_MS,
          );
          if (expireResult.status === "active") {
            activeDraft = expireResult.hex;
            shouldReuse = true;
          } else if (expireResult.status === "deleted") {
            revalidateTag(HEXES_CACHE_TAG, { expire: 0 });
          }
        }

        if (shouldReuse) {
          const allHexes = await getAllHexesOrdered();
          const { layers, wrapperSize, currentDraftHex } = buildPublicHexLayers(
            allHexes,
            activeDraft.id,
            nowMs,
          );

          metric("hexy.draft.created", 1, { outcome: "reused" });
          return NextResponse.json({
            draftHex: currentDraftHex,
            layers,
            wrapperSize,
            serverNow: new Date(nowMs).toISOString(),
          });
        }
      }
    }

    const rateKey = getClientRateLimitKey(request);
    const rate = checkRateLimit("draft_create", rateKey, DRAFT_LIMIT, DRAFT_WINDOW_MS);
    if (!rate.allowed) {
      metric("hexy.draft.created", 1, { outcome: "rate_limited" });
      return NextResponse.json(
        { error: "Too many drafts created. Please try again later." },
        {
          status: 429,
          headers: { "Retry-After": String(rate.retryAfterSeconds) },
        },
      );
    }

    recordRateLimitHit("draft_create", rateKey, DRAFT_WINDOW_MS);
    const countryCode = getCountryCodeFromHeaders(request.headers);
    const draft = await createDraftHex(countryCode);
    const allHexes = await getAllHexesOrdered();
    const nowMs = Date.now();
    const { layers, wrapperSize, currentDraftHex } = buildPublicHexLayers(
      allHexes,
      draft.id,
      nowMs,
    );

    revalidateTag(HEXES_CACHE_TAG, { expire: 0 });
    metric("hexy.draft.created", 1, { outcome: "created" });

    const response = NextResponse.json(
      {
        draftHex: currentDraftHex,
        layers,
        wrapperSize,
        serverNow: new Date(nowMs).toISOString(),
      },
      { status: 201 },
    );

    response.cookies.set(
      buildDraftCookieOptions(createDraftSessionToken(draft.id)),
    );

    return response;
  } catch (error) {
    console.error("[api/hexes/draft] Failed to create draft hex:", error);
    metric("hexy.draft.created", 1, { outcome: "error" });
    return NextResponse.json(
      { error: "Unable to create a draft hexagon right now." },
      { status: 500 },
    );
  } finally {
    metric("hexy.draft.duration_ms", performance.now() - startedAt);
  }
}
