"use client";

import type { ReactNode } from "react";

interface TooltipProps {
  content: string;
  className?: string;
  placement?: "top" | "bottom";
  smPlacement?: "top" | "bottom";
  align?: "center" | "start" | "end";
  children: ReactNode;
}

export function Tooltip({
  content,
  className,
  placement = "top",
  smPlacement,
  align = "center",
  children,
}: TooltipProps) {
  const verticalClasses =
    placement === "bottom" ? "top-full mt-2" : "bottom-full mb-2";

  const smVerticalClasses =
    smPlacement && smPlacement !== placement
      ? smPlacement === "top"
        ? "sm:top-auto sm:bottom-full sm:mt-0 sm:mb-2"
        : "sm:bottom-auto sm:top-full sm:mb-0 sm:mt-2"
      : "";

  const horizontalClasses =
    align === "start"
      ? "left-0"
      : align === "end"
        ? "right-0"
        : "left-1/2 -translate-x-1/2";

  return (
    <span
      className={`group relative inline-flex ${className ?? ""}`}
      aria-label={content}
    >
      {children}
      <span
        role="tooltip"
        className={`pointer-events-none absolute z-40 w-max max-w-[calc(100vw-2rem)] whitespace-normal rounded-sm bg-[#2d2d2d] px-2 py-1.5 text-center text-sm font-medium text-white opacity-0 shadow-sm transition-opacity duration-150 group-hover:opacity-100 group-focus-within:opacity-100 ${verticalClasses} ${smVerticalClasses} ${horizontalClasses}`}
      >
        {content}
      </span>
    </span>
  );
}
