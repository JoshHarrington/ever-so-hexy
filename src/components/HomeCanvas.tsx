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
import {
  computePinchTransform,
  createPinchAnchor,
  getDistance,
  getMidpoint,
  type PinchAnchor,
  type Point,
} from "@/lib/pinch-zoom";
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
  const focusedHexOrderRef = useRef<number | null>(null);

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

  useEffect(() => {
    focusedHexOrderRef.current = focusedHexOrder;
  }, [focusedHexOrder]);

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
      if (focusedHexOrderRef.current !== order) {
        setIsReady(true);
        return;
      }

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

  const unfocusHex = useCallback(() => {
    if (focusedHexOrderRef.current === null) return;
    focusedHexOrderRef.current = null;
    setFocusedHexOrder(null);
    if (typeof window !== "undefined") {
      window.history.replaceState(null, "", window.location.pathname);
    }
  }, []);

  const clearFocusedHex = useCallback(() => {
    unfocusHex();
    if (typeof window !== "undefined" && window.location.hash) {
      window.history.replaceState(null, "", window.location.pathname);
    }
    resetView();
  }, [resetView, unfocusHex]);

  const handleSelectHex = useCallback(
    (order: number) => {
      if (isPanningRef.current) return;

      if (focusedHexOrder === order) {
        clearFocusedHex();
        return;
      }

      focusedHexOrderRef.current = order;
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
      noBind: true,
    });
    panzoomRef.current = panzoom;

    const getOrigin = (): Point => {
      const parentRect = parent.getBoundingClientRect();
      return {
        x: parentRect.left + parent.clientLeft + wrapper.offsetLeft,
        y: parentRect.top + parent.clientTop + wrapper.offsetTop,
      };
    };

    const isExcludedTarget = (target: EventTarget | null): boolean =>
      target instanceof Element && Boolean(target.closest(".panzoom-exclude"));

    const isMobileInteraction = (event: PointerEvent): boolean =>
      event.pointerType === "touch" || window.innerWidth < MOBILE_BREAKPOINT;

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

    const startPan = () => {
      if (panEndTimerRef.current !== null) {
        window.clearTimeout(panEndTimerRef.current);
        panEndTimerRef.current = null;
      }
      isPanningRef.current = true;
      setCurrentlyPanning(true);
    };

    const endPan = () => {
      if (panEndTimerRef.current !== null) {
        window.clearTimeout(panEndTimerRef.current);
      }
      panEndTimerRef.current = window.setTimeout(() => {
        isPanningRef.current = false;
        setCurrentlyPanning(false);
        panEndTimerRef.current = null;
      }, 60);
    };

    const activePointers = new Map<number, Point>();
    let panState: {
      startClientX: number;
      startClientY: number;
      origX: number;
      origY: number;
      hasDragged: boolean;
    } | null = null;
    let pinchAnchor: PinchAnchor | null = null;
    let pinchStartMidpoint: Point | null = null;
    let didPinchInGesture = false;

    const capturePinchAnchor = () => {
      const pointers = Array.from(activePointers.values());
      if (pointers.length < 2) {
        pinchAnchor = null;
        pinchStartMidpoint = null;
        return;
      }
      const pan = panzoom.getPan();
      pinchStartMidpoint = getMidpoint(pointers[0]!, pointers[1]!);
      pinchAnchor = createPinchAnchor({
        pointerA: pointers[0]!,
        pointerB: pointers[1]!,
        origin: getOrigin(),
        transform: {
          scale: panzoom.getScale(),
          x: pan.x,
          y: pan.y,
        },
      });
    };

    const onPointerDown = (event: PointerEvent) => {
      if (event.pointerType === "mouse" && event.button !== 0) return;
      if (isExcludedTarget(event.target)) return;

      // Prevent text selection / drag ghosts for mouse, but leave touch
      // pointerdown uncancelled so single-tap click events fire reliably.
      if (event.pointerType === "mouse") {
        event.preventDefault();
      }

      activePointers.set(event.pointerId, {
        x: event.clientX,
        y: event.clientY,
      });

      if (activePointers.size === 1) {
        const pan = panzoom.getPan();
        panState = {
          startClientX: event.clientX,
          startClientY: event.clientY,
          origX: pan.x,
          origY: pan.y,
          hasDragged: false,
        };
        pinchAnchor = null;
        pinchStartMidpoint = null;
        didPinchInGesture = false;
      } else if (activePointers.size === 2) {
        capturePinchAnchor();
        panState = null;
        didPinchInGesture = true;
        startPan();
      }
    };

    const onPointerMove = (event: PointerEvent) => {
      if (!activePointers.has(event.pointerId)) return;

      activePointers.set(event.pointerId, {
        x: event.clientX,
        y: event.clientY,
      });

      if (activePointers.size >= 2) {
        if (!pinchAnchor) {
          capturePinchAnchor();
          if (!pinchAnchor) return;
        }
        const pointers = Array.from(activePointers.values());
        const next = computePinchTransform({
          anchor: pinchAnchor,
          pointerA: pointers[0]!,
          pointerB: pointers[1]!,
          origin: getOrigin(),
          minScale: MIN_ZOOM_LEVEL,
          maxScale: MAX_ZOOM_LEVEL,
        });

        const currentScale = panzoom.getScale();
        if (Math.abs(next.scale - currentScale) >= 1e-6) {
          if (next.scale < currentScale) {
            unfocusHex();
          }
          panzoom.zoom(next.scale, { animate: false });
        } else if (
          isMobileInteraction(event) &&
          pinchStartMidpoint &&
          getDistance(
            getMidpoint(pointers[0]!, pointers[1]!),
            pinchStartMidpoint,
          ) >= 3
        ) {
          unfocusHex();
        }
        panzoom.pan(next.x, next.y, { animate: false });
        return;
      }

      if (activePointers.size === 1 && panState) {
        const dx = event.clientX - panState.startClientX;
        const dy = event.clientY - panState.startClientY;
        const dragDistance = Math.hypot(dx, dy);

        if (!panState.hasDragged && dragDistance < 3) return;
        if (!panState.hasDragged) {
          panState.hasDragged = true;
          startPan();
        }
        if (dragDistance >= 3 && isMobileInteraction(event)) {
          unfocusHex();
        }

        const scale = panzoom.getScale();
        panzoom.pan(panState.origX + dx / scale, panState.origY + dy / scale, {
          animate: false,
        });
      }
    };

    const onPointerEnd = (event: PointerEvent) => {
      if (!activePointers.has(event.pointerId)) return;

      activePointers.delete(event.pointerId);

      if (activePointers.size >= 2) {
        capturePinchAnchor();
      } else if (activePointers.size === 1) {
        const [remaining] = activePointers.values();
        const pan = panzoom.getPan();
        panState = {
          startClientX: remaining!.x,
          startClientY: remaining!.y,
          origX: pan.x,
          origY: pan.y,
          hasDragged: didPinchInGesture,
        };
        pinchAnchor = null;
        pinchStartMidpoint = null;
      } else {
        if (didPinchInGesture || panState?.hasDragged) {
          endPan();
        }
        panState = null;
        pinchAnchor = null;
        pinchStartMidpoint = null;
        didPinchInGesture = false;
      }
    };

    const onWindowBlur = () => {
      if (activePointers.size === 0) return;
      activePointers.clear();
      panState = null;
      pinchAnchor = null;
      pinchStartMidpoint = null;
      didPinchInGesture = false;
      endPan();
    };

    const onGesture = (event: Event) => {
      event.preventDefault();
    };

    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const delta = normalizeWheelDelta(event);
      if (delta === 0) return;

      const origin = getOrigin();

      const currentScale = panzoom.getScale();
      const target = computeWheelZoomTarget({
        currentScale,
        cursorOffset: {
          x: event.clientX - origin.x,
          y: event.clientY - origin.y,
        },
        delta,
        ctrlKey: event.ctrlKey,
        minScale: MIN_ZOOM_LEVEL,
        maxScale: MAX_ZOOM_LEVEL,
      });

      if (!target) return;
      if (target.scale < currentScale) {
        unfocusHex();
      }
      panzoom.zoom(target.scale, { animate: false, focal: target.focal });
    };

    parent.addEventListener("wheel", onWheel, { passive: false });
    parent.addEventListener("pointerdown", onPointerDown);
    parent.addEventListener("gesturestart", onGesture, { passive: false });
    parent.addEventListener("gesturechange", onGesture, { passive: false });
    wrapper.addEventListener("panzoomzoom", onZoom);
    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("pointerup", onPointerEnd, { passive: true });
    window.addEventListener("pointercancel", onPointerEnd, { passive: true });
    window.addEventListener("blur", onWindowBlur);
    window.addEventListener("resize", updateSize);

    const initialHashOrder = parseHashOrder();
    if (initialHashOrder !== null) {
      requestAnimationFrame(() => {
        focusedHexOrderRef.current = initialHashOrder;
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
      parent.removeEventListener("pointerdown", onPointerDown);
      parent.removeEventListener("gesturestart", onGesture);
      parent.removeEventListener("gesturechange", onGesture);
      wrapper.removeEventListener("panzoomzoom", onZoom);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerEnd);
      window.removeEventListener("pointercancel", onPointerEnd);
      window.removeEventListener("blur", onWindowBlur);
      window.removeEventListener("resize", updateSize);
      panzoom.destroy();
      panzoomRef.current = null;
    };
  }, [centerOnHex, resetView, unfocusHex]);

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
          unfocusHex();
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
  }, [clearFocusedHex, unfocusHex]);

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
