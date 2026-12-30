import { memo } from "react";
import { TRIXEL_DEFINITIONS, type TrixelMap } from "@/lib/trixels";

interface TrixelsProps {
  trixels: TrixelMap;
  interactive?: boolean;
}

export const Trixels = memo(function Trixels({
  trixels,
  interactive = false,
}: TrixelsProps) {
  return (
    <>
      {TRIXEL_DEFINITIONS.map(({ position, d }) => {
        const fill = trixels[position] ?? "#FFFFFF";
        const isWhite = fill.toUpperCase() === "#FFFFFF";

        if (interactive) {
          return (
            <path
              key={position}
              data-position={position}
              fill={fill}
              d={d}
              stroke={isWhite ? "rgb(226,226,226)" : fill}
              strokeWidth={isWhite ? "1" : "0.5"}
            />
          );
        }

        return <path key={position} fill={fill} d={d} />;
      })}
    </>
  );
});
