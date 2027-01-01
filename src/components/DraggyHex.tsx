"use client";

import { forwardRef, useEffect, useRef, type PointerEvent } from "react";
import { isTrixelPosition, type TrixelMap, type TrixelPosition } from "@/lib/trixels";
import { Trixels } from "./Trixels";

interface DraggyHexProps {
  order: number;
  trixels: TrixelMap;
  currentColourHex: string;
  onPaintTrixel: (position: TrixelPosition, colourHex: string) => void;
  onStrokeStart?: () => void;
  onStrokeComplete: () => void;
  spacing: {
    top: number;
    left: number;
  };
}

function getTrixelPositionFromElement(
  el: EventTarget | Element | null,
): TrixelPosition | null {
  if (!(el instanceof Element) || el.tagName.toLowerCase() !== "path") {
    return null;
  }

  const pos = el.getAttribute("data-position");
  if (!pos || !isTrixelPosition(pos)) {
    return null;
  }

  return pos;
}

function getTrixelPositionForMove(
  event: PointerEvent<SVGSVGElement>,
): TrixelPosition | null {
  if (event.pointerType === "mouse") {
    return getTrixelPositionFromElement(event.target);
  }

  const hit =
    typeof document.elementFromPoint === "function"
      ? document.elementFromPoint(event.clientX, event.clientY)
      : null;

  return (
    getTrixelPositionFromElement(hit) ??
    getTrixelPositionFromElement(event.target)
  );
}

export const DraggyHex = forwardRef<SVGSVGElement, DraggyHexProps>(
  function DraggyHex(
    {
      order,
      trixels,
      currentColourHex,
      onPaintTrixel,
      onStrokeStart,
      onStrokeComplete,
      spacing,
    },
    ref,
  ) {
    const isDrawingRef = useRef(false);
    const activePointerIdRef = useRef<number | null>(null);
    const lastPositionRef = useRef<TrixelPosition | null>(null);
    const strokeCompleteRef = useRef(onStrokeComplete);
    const isFirstHex = order === 1;

    useEffect(() => {
      strokeCompleteRef.current = onStrokeComplete;
    }, [onStrokeComplete]);

    useEffect(() => {
      const finishStroke = () => {
        if (!isDrawingRef.current) return;
        isDrawingRef.current = false;
        activePointerIdRef.current = null;
        lastPositionRef.current = null;
        strokeCompleteRef.current();
      };

      window.addEventListener("pointerup", finishStroke);
      window.addEventListener("pointercancel", finishStroke);
      return () => {
        window.removeEventListener("pointerup", finishStroke);
        window.removeEventListener("pointercancel", finishStroke);
      };
    }, []);

    const handlePointerDown = (event: PointerEvent<SVGSVGElement>) => {
      const target = event.target;
      const position = getTrixelPositionFromElement(target);
      if (!position) {
        return;
      }

      event.preventDefault();
      // Release implicit touch pointer capture so pointermove hits sibling trixels
      if (
        target instanceof Element &&
        target.hasPointerCapture?.(event.pointerId)
      ) {
        target.releasePointerCapture(event.pointerId);
      }

      isDrawingRef.current = true;
      activePointerIdRef.current = event.pointerId;
      lastPositionRef.current = position;
      onStrokeStart?.();
      onPaintTrixel(position, currentColourHex);
    };

    const handlePointerMove = (event: PointerEvent<SVGSVGElement>) => {
      if (
        !isDrawingRef.current ||
        activePointerIdRef.current !== event.pointerId
      ) {
        return;
      }

      const position = getTrixelPositionForMove(event);
      if (!position || position === lastPositionRef.current) {
        return;
      }

      lastPositionRef.current = position;
      onPaintTrixel(position, currentColourHex);
    };

    const handlePointerEnd = (event: PointerEvent<SVGSVGElement>) => {
      if (
        !isDrawingRef.current ||
        activePointerIdRef.current !== event.pointerId
      ) {
        return;
      }

      isDrawingRef.current = false;
      activePointerIdRef.current = null;
      lastPositionRef.current = null;
      onStrokeComplete();
    };

    return (
      <svg
        id={`id-${order}`}
        data-hex-order={order}
        viewBox="0 0 156 180"
        width="300"
        className={[
          "panzoom-exclude z-10 h-[7.7em] w-[6.6em] cursor-crosshair select-none opacity-100",
          isFirstHex ? "relative flex-shrink-0" : "absolute",
        ].join(" ")}
        style={{
          transform: !isFirstHex
            ? `translate(${spacing.left}em, ${spacing.top}em)`
            : undefined,
          clipPath: "polygon(50% 0, 100% 25%, 100% 75%, 50% 100%, 0 75%, 0 25%)",
          marginTop: isFirstHex ? `${spacing.top}em` : undefined,
          marginLeft: isFirstHex ? `${spacing.left}em` : undefined,
          touchAction: "none",
        }}
        ref={ref}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
      >
        <Trixels trixels={trixels} interactive />
      </svg>
    );
  },
);
