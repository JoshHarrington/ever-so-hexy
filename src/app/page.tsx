import { HomeCanvas } from "@/components/HomeCanvas";
import { getCachedPublicHexBoardSnapshot } from "@/lib/hex-board";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const { layers, wrapperSize, etag } = await getCachedPublicHexBoardSnapshot();

  return (
    <HomeCanvas
      layers={layers}
      hexWrapperSize={wrapperSize}
      initialEtag={etag}
    />
  );
}
