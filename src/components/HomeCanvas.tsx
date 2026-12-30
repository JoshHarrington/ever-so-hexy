"use client";

import Panzoom, { type PanzoomObject } from "@panzoom/panzoom";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  DEFAULT_ZOOM_LEVEL,
  HEX_ZOOM_LEVEL,
  MAX_ZOOM_LEVEL,
  MIN_ZOOM_LEVEL,
  MOBILE_BREAKPOINT,
  MOBILE_HEX_ZOOM_LEVEL,
} from "@/lib/constants";
import type { HexWrapperSize, PublicHexSlot } from "@/lib/hex-layout";
import { computeWheelZoomTarget, normalizeWheelDelta } from "@/lib/wheel-zoom";
import { Badge, TextBadge } from "./Badge";
import { HexGrid } from "./HexGrid";
import { HexLabel } from "./HexLabel";
import { HexWrapper } from "./HexWrapper";
import { Cross, Info, Plus, ZoomOut } from "./Icons";
import { LoadingHex } from "./LoadingHex";
import { Tooltip } from "./Tooltip";

type NonEmptyHexSlot = Exclude<PublicHexSlot, { empty: true }>;

interface HomeCanvasProps {
  layers: PublicHexSlot[][];
  hexWrapperSize: HexWrapperSize;
}

function parseHashOrder(): number | null {
  if (typeof window === "undefined") return null;
  const raw = window.location.hash.replace(/^#/, "");
  if (!/^\d+$/.test(raw)) return null;
  const parsed = Number.parseInt(raw, 10);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

export function HomeCanvas({ layers, hexWrapperSize }: HomeCanvasProps) {
  const hexWrapperRef = useRef<HTMLDivElement | null>(null);
  const focusedHexRef = useRef<SVGSVGElement | null>(null);
  const panzoomRef = useRef<PanzoomObject | null>(null);
  const panEndTimerRef = useRef<number | null>(null);
  const isPanningRef = useRef(false);

  const [focusedHexOrder, setFocusedHexOrder] = useState<number | null>(null);
  const [moreInfoShown, setMoreInfoShown] = useState(false);
  const [infoBlockShown, setInfoBlockShown] = useState(true);
  const [showResetBtn, setShowResetBtn] = useState(false);
  const [currentlyPanning, setCurrentlyPanning] = useState(false);
  const [isReady, setIsReady] = useState(false);
  const [windowSize, setWindowSize] = useState<{
    width: number;
    height: number;
  } | null>(null);

  const hexByOrder = useMemo(() => {
    const map = new Map<number, NonEmptyHexSlot>();
    for (const layer of layers) {
      for (const slot of layer) {
        if (!slot.empty) {
          map.set(slot.order, slot);
        }
      }
    }
    return map;
  }, [layers]);

  const focusedHexInfo =
    focusedHexOrder !== null ? (hexByOrder.get(focusedHexOrder) ?? null) : null;

  const resetView = useCallback(() => {
    const panzoom = panzoomRef.current;
    const wrapper = hexWrapperRef.current;
    if (!panzoom || !wrapper) return;

    const desiredZoom =
      window.innerWidth < MOBILE_BREAKPOINT ? MIN_ZOOM_LEVEL : DEFAULT_ZOOM_LEVEL;

    panzoom.zoom(desiredZoom, { animate: false, force: true });

    requestAnimationFrame(() => {
      const wrapperRect = wrapper.getBoundingClientRect();
      const x = (window.innerWidth - wrapperRect.width) / desiredZoom;
      const y = (window.innerHeight - wrapperRect.height) / desiredZoom;
      panzoom.pan(Math.min(0, x), Math.min(0, y), { animate: false, force: true });
      setCurrentlyPanning(false);
      isPanningRef.current = false;
      setIsReady(true);
    });
  }, []);

  const centerOnHex = useCallback((order: number) => {
    const panzoom = panzoomRef.current;
    const wrapper = hexWrapperRef.current;
    if (!panzoom || !wrapper) return;

    const hexEl = document.getElementById(`id-${order}`);
    if (!hexEl) {
      resetView();
      return;
    }

    const desiredZoom =
      window.innerWidth < MOBILE_BREAKPOINT
        ? MOBILE_HEX_ZOOM_LEVEL
        : HEX_ZOOM_LEVEL;

    panzoom.zoom(desiredZoom, { animate: false, force: true });

    requestAnimationFrame(() => {
      const wrapperRect = wrapper.getBoundingClientRect();
      const hexRect = hexEl.getBoundingClientRect();
      const centerX = window.innerWidth / 2 - hexRect.width / 2;
      const centerY = window.innerHeight / 2 - hexRect.height / 2;

      const x = (-(hexRect.left - wrapperRect.left) + centerX) / desiredZoom;
      const y = (-(hexRect.top - wrapperRect.top) + centerY) / desiredZoom;

      panzoom.pan(x, y, { animate: false, force: true });
      setCurrentlyPanning(false);
      isPanningRef.current = false;
      setIsReady(true);
    });
  }, [resetView]);

  const clearFocusedHex = useCallback(() => {
    setFocusedHexOrder(null);
    if (typeof window !== "undefined") {
      window.history.replaceState(null, "", window.location.pathname);
    }
    resetView();
  }, [resetView]);

  const handleSelectHex = useCallback(
    (order: number) => {
      if (isPanningRef.current) return;

      if (focusedHexOrder === order) {
        clearFocusedHex();
        return;
      }

      setFocusedHexOrder(order);
      setInfoBlockShown(false);
      window.history.replaceState(null, "", `${window.location.pathname}#${order}`);
    },
    [clearFocusedHex, focusedHexOrder],
  );

  // Sync window size and initialize single Panzoom instance
  useEffect(() => {
    const wrapper = hexWrapperRef.current;
    const parent = wrapper?.parentElement;
    if (!wrapper || !parent) return;

    const updateSize = () => {
      setWindowSize({ width: window.innerWidth, height: window.innerHeight });
    };
    updateSize();

    const panzoom = Panzoom(wrapper, {
      minScale: MIN_ZOOM_LEVEL,
      maxScale: MAX_ZOOM_LEVEL,
      origin: "0 0",
    });
    panzoomRef.current = panzoom;

    const onZoom = (event: Event) => {
      const detail = (event as CustomEvent<{ scale: number }>).detail;
      const isDefault =
        Math.abs(detail.scale - DEFAULT_ZOOM_LEVEL) < 0.01 &&
        window.innerWidth >= MOBILE_BREAKPOINT;
      const isMobileDefault =
        Math.abs(detail.scale - MIN_ZOOM_LEVEL) < 0.01 &&
        window.innerWidth < MOBILE_BREAKPOINT;
      setShowResetBtn(!isDefault && !isMobileDefault);
    };

    const onPanStart = () => {
      if (panEndTimerRef.current !== null) {
        window.clearTimeout(panEndTimerRef.current);
      }
      isPanningRef.current = true;
      setCurrentlyPanning(true);
    };

    const onPanEnd = () => {
      panEndTimerRef.current = window.setTimeout(() => {
        isPanningRef.current = false;
        setCurrentlyPanning(false);
      }, 60);
    };

    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const delta = normalizeWheelDelta(event);
      if (delta === 0) return;

      const parentRect = parent.getBoundingClientRect();
      const originX = parentRect.left + parent.clientLeft + wrapper.offsetLeft;
      const originY = parentRect.top + parent.clientTop + wrapper.offsetTop;

      const target = computeWheelZoomTarget({
        currentScale: panzoom.getScale(),
        cursorOffset: {
          x: event.clientX - originX,
          y: event.clientY - originY,
        },
        delta,
        ctrlKey: event.ctrlKey,
        minScale: MIN_ZOOM_LEVEL,
        maxScale: MAX_ZOOM_LEVEL,
      });

      if (!target) return;
      panzoom.zoom(target.scale, { animate: false, focal: target.focal });
    };

    parent.addEventListener("wheel", onWheel, { passive: false });
    wrapper.addEventListener("panzoomzoom", onZoom);
    wrapper.addEventListener("panzoompan", onPanStart);
    wrapper.addEventListener("panzoomend", onPanEnd);
    window.addEventListener("resize", updateSize);

    const initialHashOrder = parseHashOrder();
    if (initialHashOrder !== null) {
      requestAnimationFrame(() => {
        setFocusedHexOrder(initialHashOrder);
        setInfoBlockShown(false);
        centerOnHex(initialHashOrder);
      });
    } else {
      resetView();
    }

    return () => {
      if (panEndTimerRef.current !== null) {
        window.clearTimeout(panEndTimerRef.current);
      }
      parent.removeEventListener("wheel", onWheel);
      wrapper.removeEventListener("panzoomzoom", onZoom);
      wrapper.removeEventListener("panzoompan", onPanStart);
      wrapper.removeEventListener("panzoomend", onPanEnd);
      window.removeEventListener("resize", updateSize);
      panzoom.destroy();
      panzoomRef.current = null;
    };
  }, [centerOnHex, resetView]);

  // Re-center whenever focused hex changes
  useEffect(() => {
    if (!isReady) return;
    if (focusedHexOrder !== null) {
      centerOnHex(focusedHexOrder);
    }
  }, [centerOnHex, focusedHexOrder, isReady]);

  // Recenter on resize
  useEffect(() => {
    let timer: number | null = null;
    const onResize = () => {
      if (timer !== null) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        if (focusedHexOrder !== null) {
          centerOnHex(focusedHexOrder);
        } else {
          resetView();
        }
      }, 150);
    };

    window.addEventListener("resize", onResize);
    return () => {
      if (timer !== null) window.clearTimeout(timer);
      window.removeEventListener("resize", onResize);
    };
  }, [centerOnHex, focusedHexOrder, resetView]);

  // Keyboard zoom shortcuts
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const panzoom = panzoomRef.current;
      if (!panzoom) return;

      if (event.ctrlKey || event.metaKey) {
        if (event.key === "-" || event.key === "=" || event.key === "0") {
          event.preventDefault();
        }
        if (event.key === "-") {
          panzoom.zoomOut();
        } else if (event.key === "=") {
          panzoom.zoomIn();
        } else if (event.key === "0") {
          clearFocusedHex();
        }
      } else if (event.key === "Escape") {
        clearFocusedHex();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [clearFocusedHex]);

  return (
    <main className="relative h-screen w-full overflow-hidden">
      {!isReady ? (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-gray-100">
          <LoadingHex />
        </div>
      ) : null}

      <HexWrapper
        ref={hexWrapperRef}
        hexWrapperSize={hexWrapperSize}
        windowSize={windowSize}
      >
        <HexGrid
          layers={layers}
          focusedHexOrder={focusedHexOrder}
          onSelectHex={handleSelectHex}
          focusedHexRef={focusedHexRef}
          currentlyPanning={currentlyPanning}
        />
      </HexWrapper>

      {isReady && infoBlockShown ? (
        <>
          {showResetBtn ? (
            <div className="pointer-events-none fixed bottom-0 left-0 z-20 mb-8 ml-8 hidden sm:block">
              <Tooltip content="Reset Zoom" align="start">
                <Badge ariaLabel="Reset Zoom" onClick={clearFocusedHex}>
                  <ZoomOut className="h-6 w-6" />
                </Badge>
              </Tooltip>
            </div>
          ) : null}

          <aside className="fixed bottom-0 left-0 z-20 max-h-full w-screen overflow-y-auto bg-white p-8 text-slate-800 shadow sm:top-auto sm:right-0 sm:left-auto sm:max-w-xs sm:rounded-tl-16xl">
            <h1 className="mb-2 text-2xl font-black text-slate-900">
              Ever So Hexy
            </h1>
            <p className="mb-3">
              An experimental collaborative art project by{" "}
              <a
                href="https://twitter.com/Josh_Harrington"
                className="font-bold underline decoration-teal-500/40 hover:text-teal-700"
                target="_blank"
                rel="noopener noreferrer"
              >
                @Josh_Harrington
              </a>{" "}
              and{" "}
              <a
                href="https://twitter.com/samlester"
                className="font-bold underline decoration-teal-500/40 hover:text-teal-700"
                target="_blank"
                rel="noopener noreferrer"
              >
                @samlester
              </a>
            </p>
            {moreInfoShown ? (
              <div className="space-y-3 text-sm leading-relaxed text-slate-700">
                <p>
                  This project is designed to be a more pleasant way of spending
                  that spare couple of minutes in your day. It&apos;s meant to be
                  a palette-cleanser for your mind!
                </p>
                <p>
                  Create your own interesting shapes and patterns. Get inspired
                  by other people creating fun hexagon designs. Find ways to link
                  designs together in ways the creators didn&apos;t imagine.
                </p>
                <p>
                  This is a calm and welcoming place to design whatever hexagon
                  you want — bear in mind we&apos;ll be removing any hexagons
                  which don&apos;t fit that chilled mindset!
                </p>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setMoreInfoShown(true)}
                className="cursor-pointer font-bold text-teal-600 hover:text-teal-700"
              >
                More information
              </button>
            )}
            <hr className="my-5 border-gray-200" />
            <div className="flex items-center justify-between gap-3">
              <TextBadge href="/new">
                <Plus className="-ml-1 mr-2 h-5 w-5" /> Add a hexagon
              </TextBadge>

              <Tooltip content="Hide info" align="end">
                <Badge
                  ariaLabel="Hide info"
                  onClick={() => setInfoBlockShown(false)}
                >
                  <Cross className="h-6 w-6" />
                </Badge>
              </Tooltip>
            </div>
          </aside>
        </>
      ) : null}

      {isReady && !infoBlockShown ? (
        <div className="pointer-events-none fixed top-0 z-20 flex w-full justify-end p-6 sm:top-auto sm:right-0 sm:bottom-0 sm:justify-between sm:p-8">
          {focusedHexInfo ? (
            <div className="mr-auto sm:mr-16">
              <Tooltip
                content="Zoom out"
                placement="bottom"
                smPlacement="top"
                align="start"
              >
                <Badge ariaLabel="Zoom out" onClick={clearFocusedHex}>
                  <ZoomOut className="h-6 w-6" />
                </Badge>
              </Tooltip>
            </div>
          ) : null}
          <HexLabel focusedHexInfo={focusedHexInfo} />
          <div className="ml-auto flex gap-x-4">
            <Tooltip
              content="Create Hexagon"
              placement="bottom"
              smPlacement="top"
              align="center"
            >
              <Badge href="/new" ariaLabel="Create Hexagon">
                <Plus className="h-6 w-6" />
              </Badge>
            </Tooltip>
            <Tooltip
              content="Show info"
              placement="bottom"
              smPlacement="top"
              align="end"
            >
              <Badge
                ariaLabel="Show info"
                onClick={() => setInfoBlockShown(true)}
              >
                <Info className="h-6 w-6" />
              </Badge>
            </Tooltip>
          </div>
        </div>
      ) : null}
    </main>
  );
}
