import { forwardRef, type ReactNode } from "react";
import { DEFAULT_ZOOM_LEVEL, MOBILE_BREAKPOINT } from "@/lib/constants";
import type { HexWrapperSize } from "@/lib/hex-layout";

interface HexWrapperProps {
  hexWrapperSize: HexWrapperSize;
  windowSize: { width: number; height: number } | null;
  children: ReactNode;
}

export const HexWrapper = forwardRef<HTMLDivElement, HexWrapperProps>(
  function HexWrapper({ hexWrapperSize, windowSize, children }, ref) {
    const wrapperMinWidth = windowSize
      ? windowSize.width < MOBILE_BREAKPOINT
        ? windowSize.width
        : windowSize.width / DEFAULT_ZOOM_LEVEL
      : undefined;
    const wrapperMinHeight = windowSize
      ? windowSize.width < MOBILE_BREAKPOINT
        ? windowSize.height
        : windowSize.height / DEFAULT_ZOOM_LEVEL
      : undefined;

    return (
      <div className="relative h-screen w-full overflow-hidden">
        <div
          ref={ref}
          data-testid="hex-wrapper"
          className="absolute flex w-full overflow-visible bg-gray-100 shadow"
          style={{
            width: `${hexWrapperSize.width}em`,
            height: `${hexWrapperSize.height}em`,
            minWidth: wrapperMinWidth,
            minHeight: wrapperMinHeight,
          }}
        >
          {children}
        </div>
      </div>
    );
  },
);
