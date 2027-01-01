import type { Metadata } from "next";
import { HexEditor } from "@/components/HexEditor";
import {
  isDraftExpired,
  SERVER_EXPIRY_GRACE_BUFFER_MS,
} from "@/lib/draft-expiry";
import { buildPublicHexLayers } from "@/lib/hex-layout";
import { getAllHexesOrdered } from "@/lib/hex-repository";
import { getDraftHexIdFromCookies } from "@/lib/session";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Ever So Hexy | New Hexagon",
};

async function loadNewHexPageData() {
  const [draftHexId, fetchedHexes] = await Promise.all([
    getDraftHexIdFromCookies(),
    getAllHexesOrdered(),
  ]);

  const nowMs = Date.now();
  let allHexes = fetchedHexes;
  let effectiveDraftHexId = draftHexId;

  if (draftHexId !== null) {
    const owned = fetchedHexes.find(
      (hex) => hex.draft && hex.id === draftHexId,
    );
    if (owned && isDraftExpired(owned, nowMs, SERVER_EXPIRY_GRACE_BUFFER_MS)) {
      // Keep rendering read-only; POST /api/hexes/draft performs atomic cleanup and revalidation.
      allHexes = fetchedHexes.filter((hex) => hex.id !== owned.id);
      effectiveDraftHexId = null;
    }
  }

  const { layers, wrapperSize, currentDraftHex } = buildPublicHexLayers(
    allHexes,
    effectiveDraftHexId,
    nowMs,
  );

  return {
    layers,
    wrapperSize,
    currentDraftHex,
    serverNow: new Date(nowMs).toISOString(),
  };
}

export default async function NewHexPage() {
  const { layers, wrapperSize, currentDraftHex, serverNow } =
    await loadNewHexPageData();

  return (
    <HexEditor
      initialLayers={layers}
      initialWrapperSize={wrapperSize}
      initialDraftHex={currentDraftHex}
      initialServerNow={serverNow}
    />
  );
}
