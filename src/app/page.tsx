import { HomeCanvas } from "@/components/HomeCanvas";
import { buildPublicHexLayers } from "@/lib/hex-layout";
import { getCachedHexesOrdered } from "@/lib/hex-repository";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const allHexes = await getCachedHexesOrdered();
  const { layers, wrapperSize } = buildPublicHexLayers(allHexes);

  return <HomeCanvas layers={layers} hexWrapperSize={wrapperSize} />;
}
