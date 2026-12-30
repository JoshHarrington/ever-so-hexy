import { createDefaultTrixels, type TrixelMap } from "@/lib/trixels";
import { Trixels } from "./Trixels";

const EMERALD_500 = "#10b981";
const EMERALD_400 = "#34d399";
const EMERALD_300 = "#6ee7b7";

const LOADING_TRIXELS: TrixelMap = {
  ...createDefaultTrixels(EMERALD_300),
  a1: EMERALD_500,
  b1: EMERALD_500,
  b2: EMERALD_500,
  b3: EMERALD_500,
  c1: EMERALD_500,
  c2: EMERALD_500,
  c3: EMERALD_500,
  c4: EMERALD_500,
  c5: EMERALD_500,
  d1: EMERALD_500,
  d2: EMERALD_500,
  d3: EMERALD_500,
  d4: EMERALD_500,
  d5: EMERALD_500,
  d6: EMERALD_400,
  d7: EMERALD_400,
  d8: EMERALD_400,
  d9: EMERALD_400,
  d10: EMERALD_400,
  d11: EMERALD_400,
  e1: EMERALD_500,
  e2: EMERALD_500,
  e3: EMERALD_500,
  e4: EMERALD_400,
  e5: EMERALD_400,
  e6: EMERALD_400,
  e7: EMERALD_400,
  e8: EMERALD_400,
  e9: EMERALD_400,
  f1: EMERALD_500,
  f2: EMERALD_400,
  f3: EMERALD_400,
  f4: EMERALD_400,
  f5: EMERALD_400,
  f6: EMERALD_400,
  f7: EMERALD_400,
};

export function LoadingHex() {
  return (
    <svg
      id="loading-hex"
      viewBox="0 0 156 180"
      width="300"
      className="relative h-72 w-64 max-w-[40vw] flex-shrink-0 animate-stepped-spin opacity-30"
      style={{
        clipPath: "polygon(50% 0, 100% 25%, 100% 75%, 50% 100%, 0 75%, 0 25%)",
      }}
      aria-label="Loading hexagons"
      role="status"
    >
      <Trixels trixels={LOADING_TRIXELS} />
    </svg>
  );
}
