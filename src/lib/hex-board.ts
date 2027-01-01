import { createHash } from "node:crypto";
import {
  buildPublicHexLayers,
  type HexRecord,
  type HexWrapperSize,
  type PublicHexSlot,
} from "./hex-layout";
import { getCachedHexesOrdered } from "./hex-repository";

export interface PublicHexBoardSnapshot {
  layers: PublicHexSlot[][];
  wrapperSize: HexWrapperSize;
  etag: string;
}

export function buildPublicHexBoardSnapshot(
  hexes: readonly HexRecord[],
  nowMs = Date.now(),
): PublicHexBoardSnapshot {
  const { layers, wrapperSize } = buildPublicHexLayers(hexes, null, nowMs);
  const serialized = JSON.stringify({ layers, wrapperSize });
  const digest = createHash("sha256")
    .update(serialized)
    .digest("base64url")
    .slice(0, 24);

  return {
    layers,
    wrapperSize,
    etag: `"${digest}"`,
  };
}

function normalizeEtag(tag: string): string {
  return tag.trim().replace(/^W\//i, "");
}

export function isEtagMatch(
  ifNoneMatchHeader: string | null,
  currentEtag: string,
): boolean {
  if (!ifNoneMatchHeader) {
    return false;
  }

  const normalizedCurrent = normalizeEtag(currentEtag);

  return ifNoneMatchHeader.split(",").some((candidate) => {
    const trimmed = candidate.trim();
    return trimmed === "*" || normalizeEtag(trimmed) === normalizedCurrent;
  });
}

export async function getCachedPublicHexBoardSnapshot(
  nowMs = Date.now(),
): Promise<PublicHexBoardSnapshot> {
  const allHexes = await getCachedHexesOrdered();
  return buildPublicHexBoardSnapshot(allHexes, nowMs);
}
