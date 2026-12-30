import type { Metadata } from "next";
import { HexEditor } from "@/components/HexEditor";
import { buildPublicHexLayers } from "@/lib/hex-layout";
import { getAllHexesOrdered } from "@/lib/hex-repository";
import { getDraftHexIdFromCookies } from "@/lib/session";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Ever So Hexy | New Hexagon",
};

export default async function NewHexPage() {
  const [draftHexId, allHexes] = await Promise.all([
    getDraftHexIdFromCookies(),
    getAllHexesOrdered(),
  ]);

  const { layers, wrapperSize, currentDraftHex } = buildPublicHexLayers(
    allHexes,
    draftHexId,
  );

  return (
    <HexEditor
      initialLayers={layers}
      initialWrapperSize={wrapperSize}
      initialDraftHex={currentDraftHex}
    />
  );
}
