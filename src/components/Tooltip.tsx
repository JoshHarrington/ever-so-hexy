"use client";

import type { ReactNode } from "react";

interface TooltipProps {
  content: string;
  className?: string;
  placement?: "top" | "bottom";
  children: ReactNode;
}

export function Tooltip({
  content,
  className,
  placement = "top",
  children,
}: TooltipProps) {
  const positionClasses =
    placement === "bottom"
      ? "top-full left-1/2 mt-2 -translate-x-1/2"
      : "bottom-full left-1/2 mb-2 -translate-x-1/2";

  return (
    <span
      className={`group relative inline-flex ${className ?? ""}`}
      aria-label={content}
    >
      {children}
      <span
        role="tooltip"
        className={`pointer-events-none absolute z-40 whitespace-nowrap rounded-sm bg-[#2d2d2d] px-2 py-1.5 text-sm font-medium text-white opacity-0 shadow-sm transition-opacity duration-150 group-hover:opacity-100 group-focus-within:opacity-100 ${positionClasses}`}
      >
        {content}
      </span>
    </span>
  );
}
