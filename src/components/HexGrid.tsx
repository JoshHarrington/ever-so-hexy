"use client";

import { Fragment, useEffect, type ReactNode, type RefObject } from "react";
import type { PublicHexSlot } from "@/lib/hex-layout";
import { HexOuter } from "./HexOuter";
import { Trixels } from "./Trixels";

interface HexGridProps {
  layers: PublicHexSlot[][];
  currentDraftHexOrder?: number | null;
  focusedHexOrder: number | null;
  recentHexOrders?: ReadonlySet<number>;
  onSelectHex?: (order: number) => void;
  focusedHexRef?: RefObject<SVGSVGElement | null>;
  currentlyPanning?: boolean;
  children?: ReactNode;
}

export function HexGrid({
  layers,
  currentDraftHexOrder = null,
  focusedHexOrder,
  recentHexOrders,
  onSelectHex,
  focusedHexRef,
  currentlyPanning = false,
  children,
}: HexGridProps) {
  useEffect(() => {
    if (typeof window !== "undefined" && "scrollRestoration" in window.history) {
      window.history.scrollRestoration = "manual";
    }
  }, []);

  const isEditorPage = currentDraftHexOrder !== null;

  return (
    <>
      {layers.map((layer, layerIndex) => (
        <Fragment key={layerIndex}>
          {layer.map((slot, slotIndex) => {
            if (slot.empty || slot.order === currentDraftHexOrder) {
              return null;
            }

            return (
              <HexOuter
                key={`${layerIndex}-${slotIndex}-${slot.order}`}
                ref={slot.order === focusedHexOrder ? focusedHexRef : undefined}
                order={slot.order}
                focusedHexOrder={focusedHexOrder}
                isNewlyRevealed={recentHexOrders?.has(slot.order) ?? false}
                newHexPage={isEditorPage}
                className={currentlyPanning ? "pointer-events-none" : undefined}
                spacing={{ top: slot.top, left: slot.left }}
                onClick={
                  !currentlyPanning && !isEditorPage && onSelectHex
                    ? () => onSelectHex(slot.order)
                    : undefined
                }
              >
                {!slot.draft && "trixels" in slot ? (
                  <Trixels trixels={slot.trixels} />
                ) : (
                  <>
                    <path
                      fillRule="evenodd"
                      clipRule="evenodd"
                      d="M78.75 0.711426L156.75 45.7114V135.711L78.75 180.711L0.75 135.711V45.7114L78.75 0.711426Z"
                      fill="#E5E7EB"
                    />
                    <path
                      d="M58.966 97C62.1659 97 64.9047 94.3151 64.9318 90.9726C64.9047 87.6849 62.1659 85 58.966 85C55.6577 85 52.9731 87.6849 53.0002 90.9726C52.9731 94.3151 55.6577 97 58.966 97ZM78.6803 97C81.8802 97 84.619 94.3151 84.6461 90.9726C84.619 87.6849 81.8802 85 78.6803 85C75.372 85 72.6874 87.6849 72.7145 90.9726C72.6874 94.3151 75.372 97 78.6803 97ZM98.3675 97C101.567 97 104.306 94.3151 104.333 90.9726C104.306 87.6849 101.567 85 98.3675 85C95.0592 85 92.3746 87.6849 92.4017 90.9726C92.3746 94.3151 95.0592 97 98.3675 97Z"
                      fill="#94A3B8"
                    />
                  </>
                )}
              </HexOuter>
            );
          })}
        </Fragment>
      ))}
      {children}
    </>
  );
}
