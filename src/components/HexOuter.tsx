import { forwardRef, memo, type MouseEventHandler, type ReactNode } from "react";

interface HexOuterProps {
  className?: string;
  focusedHexOrder: number | null;
  isNewlyRevealed?: boolean;
  onClick?: MouseEventHandler<SVGSVGElement>;
  order: number;
  newHexPage?: boolean;
  spacing: {
    top: number;
    left: number;
  };
  children: ReactNode;
}

export const HexOuter = memo(
  forwardRef<SVGSVGElement, HexOuterProps>(function HexOuter(
    {
      className,
      focusedHexOrder,
      isNewlyRevealed = false,
      onClick,
      order,
      newHexPage = false,
      spacing,
      children,
    },
    ref,
  ) {
    const isFocused = !focusedHexOrder || focusedHexOrder === order;
    const isFirstHex = order === 1;

    const cursorClass = newHexPage
      ? "cursor-default"
      : !focusedHexOrder || !isFocused
        ? "cursor-zoom-in"
        : "cursor-zoom-out";

    return (
      <svg
        id={`id-${order}`}
        data-hex-order={order}
        viewBox="0 0 156 180"
        width="300"
        className={[
          "h-[7.7em] w-[6.6em] transition-opacity duration-150",
          isFocused ? "opacity-100" : "opacity-50 hover:opacity-100",
          cursorClass,
          isFirstHex ? "relative flex-shrink-0" : "absolute",
          className ?? "",
        ]
          .filter(Boolean)
          .join(" ")}
        style={{
          transform: !isFirstHex
            ? `translate(${spacing.left}em, ${spacing.top}em)`
            : undefined,
          clipPath: "polygon(50% 0, 100% 25%, 100% 75%, 50% 100%, 0 75%, 0 25%)",
          marginTop: isFirstHex ? `${spacing.top}em` : undefined,
          marginLeft: isFirstHex ? `${spacing.left}em` : undefined,
        }}
        onClick={onClick}
        ref={ref}
      >
        <g className={isNewlyRevealed ? "animate-hex-reveal" : undefined}>
          {children}
        </g>
      </svg>
    );
  }),
);
