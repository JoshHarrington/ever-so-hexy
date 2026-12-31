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
  diffPublicHexLayers,
  getNextSyncDelayMs,
  HEX_REVEAL_ANIMATION_MS,
  HEX_SYNC_IDLE_THRESHOLD_MS,
  HEX_SYNC_VISIBILITY_MIN_GAP_MS,
  HEX_VIEWED_MIN_ZOOM_RATIO,
  isHexViewedInViewport,
} from "@/lib/hex-sync";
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
import { Cross, Hexagon, Info, Plus, ZoomOut } from "./Icons";
import { LoadingHex } from "./LoadingHex";
import { Tooltip } from "./Tooltip";

type NonEmptyHexSlot = Exclude<PublicHexSlot, { empty: true }>;

interface HomeCanvasProps {
  layers: PublicHexSlot[][];
  hexWrapperSize: HexWrapperSize;
  initialEtag?: string;
}

function parseHashOrder(): number | null {
  if (typeof window === "undefined") return null;
  const raw = window.location.hash.replace(/^#/, "");
  if (!/^\d+$/.test(raw)) return null;
  const parsed = Number.parseInt(raw, 10);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

export function HomeCanvas({
  layers: initialLayers,
  hexWrapperSize: initialHexWrapperSize,
  initialEtag,
}: HomeCanvasProps) {
  const hexWrapperRef = useRef<HTMLDivElement | null>(null);
  const focusedHexRef = useRef<SVGSVGElement | null>(null);
  const panzoomRef = useRef<PanzoomObject | null>(null);
  const panEndTimerRef = useRef<number | null>(null);
  const isPanningRef = useRef(false);
  const focusedHexOrderRef = useRef<number | null>(null);
  const layersRef = useRef<PublicHexSlot[][]>(initialLayers);
  const etagRef = useRef<string | null>(initialEtag ?? null);
  const pendingBoardUpdateRef = useRef<{
    layers: PublicHexSlot[][];
    wrapperSize: HexWrapperSize;
  } | null>(null);
  const revealTimersRef = useRef<Set<number>>(new Set());
  const newPublishedOrdersRef = useRef<number[]>([]);
  const viewedCheckRafRef = useRef<number | null>(null);

  const [layers, setLayers] = useState<PublicHexSlot[][]>(initialLayers);
  const [hexWrapperSize, setHexWrapperSize] = useState<HexWrapperSize>(
    initialHexWrapperSize,
  );
  const [recentHexOrders, setRecentHexOrders] = useState<ReadonlySet<number>>(
    () => new Set(),
  );
  const [newPublishedOrders, setNewPublishedOrders] = useState<number[]>([]);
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

  const [prevInitialLayers, setPrevInitialLayers] = useState(initialLayers);
  const [prevInitialHexWrapperSize, setPrevInitialHexWrapperSize] = useState(
    initialHexWrapperSize,
  );
  if (
    prevInitialLayers !== initialLayers ||
    prevInitialHexWrapperSize !== initialHexWrapperSize
  ) {
    setPrevInitialLayers(initialLayers);
    setPrevInitialHexWrapperSize(initialHexWrapperSize);
    setLayers(initialLayers);
    setHexWrapperSize(initialHexWrapperSize);
  }

  useEffect(() => {
    layersRef.current = layers;
  }, [layers]);

  useEffect(() => {
    if (initialEtag !== undefined) {
      etagRef.current = initialEtag;
    }
  }, [initialEtag]);

  useEffect(() => {
    const timers = revealTimersRef.current;
    return () => {
      for (const timer of timers) {
        window.clearTimeout(timer);
      }
      timers.clear();
      if (viewedCheckRafRef.current !== null) {
        window.cancelAnimationFrame(viewedCheckRafRef.current);
        viewedCheckRafRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    newPublishedOrdersRef.current = newPublishedOrders;
  }, [newPublishedOrders]);

  const checkViewedNewHexes = useCallback(() => {
    const unreadOrders = newPublishedOrdersRef.current;
    if (unreadOrders.length === 0) return;

    const panzoom = panzoomRef.current;
    if (!panzoom) return;

    const scale = panzoom.getScale();
    const viewport = { width: window.innerWidth, height: window.innerHeight };
    const targetZoom =
      viewport.width < MOBILE_BREAKPOINT
        ? MOBILE_HEX_ZOOM_LEVEL
        : HEX_ZOOM_LEVEL;

    if (scale < targetZoom * HEX_VIEWED_MIN_ZOOM_RATIO) return;

    const viewedOrders = new Set<number>();
    for (const order of unreadOrders) {
      const hexEl = document.getElementById(`id-${order}`);
      if (!hexEl) continue;
      if (
        isHexViewedInViewport({
          hexRect: hexEl.getBoundingClientRect(),
          viewport,
          scale,
          targetZoom,
        })
      ) {
        viewedOrders.add(order);
      }
    }

    if (viewedOrders.size === 0) return;
    setNewPublishedOrders((prev) =>
      prev.filter((order) => !viewedOrders.has(order)),
    );
  }, []);

  const scheduleCheckViewedNewHexes = useCallback(() => {
    if (newPublishedOrdersRef.current.length === 0) return;
    if (viewedCheckRafRef.current !== null) return;
    viewedCheckRafRef.current = window.requestAnimationFrame(() => {
      viewedCheckRafRef.current = null;
      checkViewedNewHexes();
    });
  }, [checkViewedNewHexes]);

  useEffect(() => {
    if (newPublishedOrders.length > 0) {
      scheduleCheckViewedNewHexes();
    }
  }, [newPublishedOrders, scheduleCheckViewedNewHexes]);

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

  const applyBoardUpdate = useCallback(
    (nextLayers: PublicHexSlot[][], nextWrapperSize: HexWrapperSize) => {
      const diff = diffPublicHexLayers(layersRef.current, nextLayers);
      layersRef.current = nextLayers;
      setLayers(nextLayers);
      setHexWrapperSize(nextWrapperSize);

      if (
        focusedHexOrderRef.current !== null &&
        diff.removedOrders.includes(focusedHexOrderRef.current)
      ) {
        unfocusHex();
      }

      if (diff.revealedOrders.length > 0) {
        const revealed = diff.revealedOrders;
        setRecentHexOrders((prev) => {
          const next = new Set(prev);
          for (const order of revealed) {
            next.add(order);
          }
          return next;
        });

        const timer = window.setTimeout(() => {
          revealTimersRef.current.delete(timer);
          setRecentHexOrders((prev) => {
            if (prev.size === 0) return prev;
            const next = new Set(prev);
            let changed = false;
            for (const order of revealed) {
              if (next.delete(order)) {
                changed = true;
              }
            }
            return changed ? next : prev;
          });
        }, HEX_REVEAL_ANIMATION_MS);
        revealTimersRef.current.add(timer);
      }

      if (
        diff.removedOrders.length > 0 ||
        diff.newlyPublishedOrders.length > 0
      ) {
        const removedSet = new Set(diff.removedOrders);
        setNewPublishedOrders((prev) => {
          const filtered = prev.filter((order) => !removedSet.has(order));
          const existing = new Set(filtered);
          const next = [...filtered];
          for (const order of diff.newlyPublishedOrders) {
            if (!existing.has(order) && order !== focusedHexOrderRef.current) {
              existing.add(order);
              next.push(order);
            }
          }
          return next;
        });
      }
    },
    [unfocusHex],
  );

  // Flush any deferred board update once panning/pinching finishes
  useEffect(() => {
    if (currentlyPanning || !pendingBoardUpdateRef.current) return;
    const pending = pendingBoardUpdateRef.current;
    pendingBoardUpdateRef.current = null;
    applyBoardUpdate(pending.layers, pending.wrapperSize);
  }, [applyBoardUpdate, currentlyPanning]);

  const handleSelectHex = useCallback(
    (order: number) => {
      if (isPanningRef.current) return;

      setNewPublishedOrders((prev) =>
        prev.includes(order) ? prev.filter((item) => item !== order) : prev,
      );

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

  const handleViewNewHex = useCallback(() => {
    const latestOrder = newPublishedOrders[newPublishedOrders.length - 1];
    if (latestOrder === undefined) return;
    setNewPublishedOrders([]);
    if (focusedHexOrder !== latestOrder) {
      handleSelectHex(latestOrder);
    }
  }, [focusedHexOrder, handleSelectHex, newPublishedOrders]);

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
          pinchStartMidpoint &&
          getDistance(
            getMidpoint(pointers[0]!, pointers[1]!),
            pinchStartMidpoint,
          ) >= 3
        ) {
          unfocusHex();
        }
        panzoom.pan(next.x, next.y, { animate: false });
        scheduleCheckViewedNewHexes();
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
        if (dragDistance >= 3) {
          unfocusHex();
        }

        const scale = panzoom.getScale();
        panzoom.pan(panState.origX + dx / scale, panState.origY + dy / scale, {
          animate: false,
        });
        scheduleCheckViewedNewHexes();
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
      scheduleCheckViewedNewHexes();
    };

    const onZoomOrPan = () => {
      scheduleCheckViewedNewHexes();
    };

    parent.addEventListener("wheel", onWheel, { passive: false });
    parent.addEventListener("pointerdown", onPointerDown);
    parent.addEventListener("gesturestart", onGesture, { passive: false });
    parent.addEventListener("gesturechange", onGesture, { passive: false });
    wrapper.addEventListener("panzoomzoom", onZoom);
    wrapper.addEventListener("panzoomzoom", onZoomOrPan);
    wrapper.addEventListener("panzoompan", onZoomOrPan);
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
      wrapper.removeEventListener("panzoomzoom", onZoomOrPan);
      wrapper.removeEventListener("panzoompan", onZoomOrPan);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerEnd);
      window.removeEventListener("pointercancel", onPointerEnd);
      window.removeEventListener("blur", onWindowBlur);
      window.removeEventListener("resize", updateSize);
      panzoom.destroy();
      panzoomRef.current = null;
    };
  }, [centerOnHex, resetView, scheduleCheckViewedNewHexes, unfocusHex]);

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
          scheduleCheckViewedNewHexes();
        } else if (event.key === "=") {
          panzoom.zoomIn();
          scheduleCheckViewedNewHexes();
        } else if (event.key === "0") {
          clearFocusedHex();
        }
      } else if (event.key === "Escape") {
        clearFocusedHex();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [clearFocusedHex, scheduleCheckViewedNewHexes, unfocusHex]);

  // Smart CDN-cached ETag polling for live board updates
  useEffect(() => {
    let mounted = true;
    let inFlight = false;
    let lastActivityAt = Date.now();
    let lastSyncAt = Date.now();
    let consecutiveErrors = 0;
    let timeoutId: number | null = null;
    const abortController = new AbortController();

    const clearScheduledPoll = () => {
      if (timeoutId !== null) {
        window.clearTimeout(timeoutId);
        timeoutId = null;
      }
    };

    const scheduleNextPoll = (overrideDelayMs?: number) => {
      clearScheduledPoll();
      if (!mounted) return;
      const isVisible = document.visibilityState !== "hidden";
      const isIdle = Date.now() - lastActivityAt >= HEX_SYNC_IDLE_THRESHOLD_MS;
      const delay =
        overrideDelayMs ??
        getNextSyncDelayMs({ isVisible, isIdle, consecutiveErrors });
      if (delay === null) return;
      timeoutId = window.setTimeout(() => {
        timeoutId = null;
        void syncNow();
      }, delay);
    };

    const syncNow = async () => {
      if (!mounted || inFlight || document.visibilityState === "hidden") return;
      inFlight = true;
      clearScheduledPoll();

      try {
        const headers: Record<string, string> = {
          Accept: "application/json",
        };
        if (etagRef.current) {
          headers["If-None-Match"] = etagRef.current;
        }

        const response = await fetch("/api/hexes", {
          method: "GET",
          cache: "no-store",
          signal: abortController.signal,
          headers,
        });

        if (!mounted) return;

        if (response.status === 304) {
          const responseEtag = response.headers.get("etag");
          if (responseEtag) {
            etagRef.current = responseEtag;
          }
          consecutiveErrors = 0;
          lastSyncAt = Date.now();
          return;
        }

        if (!response.ok) {
          consecutiveErrors += 1;
          return;
        }

        const data = (await response.json()) as {
          layers?: PublicHexSlot[][];
          wrapperSize?: HexWrapperSize;
          etag?: string;
        };

        if (!mounted) return;

        const nextEtag = response.headers.get("etag") ?? data?.etag;
        if (nextEtag) {
          etagRef.current = nextEtag;
        }

        consecutiveErrors = 0;
        lastSyncAt = Date.now();

        if (Array.isArray(data?.layers) && data?.wrapperSize) {
          if (isPanningRef.current) {
            pendingBoardUpdateRef.current = {
              layers: data.layers,
              wrapperSize: data.wrapperSize,
            };
          } else {
            applyBoardUpdate(data.layers, data.wrapperSize);
          }
        }
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") {
          return;
        }
        consecutiveErrors += 1;
      } finally {
        inFlight = false;
        if (mounted) {
          scheduleNextPoll();
        }
      }
    };

    const onActivity = () => {
      const wasIdle = Date.now() - lastActivityAt >= HEX_SYNC_IDLE_THRESHOLD_MS;
      lastActivityAt = Date.now();
      if (wasIdle && !inFlight && document.visibilityState !== "hidden") {
        scheduleNextPoll();
      }
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        clearScheduledPoll();
        return;
      }

      if (Date.now() - lastSyncAt >= HEX_SYNC_VISIBILITY_MIN_GAP_MS) {
        void syncNow();
      } else {
        scheduleNextPoll();
      }
    };

    const activityEvents = [
      "pointerdown",
      "wheel",
      "keydown",
      "touchstart",
    ] as const;

    for (const eventName of activityEvents) {
      window.addEventListener(eventName, onActivity, { passive: true });
    }
    document.addEventListener("visibilitychange", onVisibilityChange);

    scheduleNextPoll();

    return () => {
      mounted = false;
      clearScheduledPoll();
      abortController.abort();
      for (const eventName of activityEvents) {
        window.removeEventListener(eventName, onActivity);
      }
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [applyBoardUpdate]);

  const latestNewPublishedOrder =
    newPublishedOrders[newPublishedOrders.length - 1];
  const isMobile = windowSize !== null && windowSize.width < MOBILE_BREAKPOINT;
  const newHexCount = newPublishedOrders.length;
  const newHexLabel =
    latestNewPublishedOrder !== undefined
      ? newHexCount === 1
        ? "New hexagon"
        : "New hexagons"
      : null;

  const showInMobileToolbar =
    isReady && isMobile && !infoBlockShown && newHexLabel !== null;
  const showFloatingTopRight =
    isReady && (!isMobile || infoBlockShown) && newHexLabel !== null;

  const renderNewHexBadge = (align: "center" | "end") => (
    <Tooltip
      content={newHexLabel!}
      placement="bottom"
      align={align}
      className="panzoom-exclude"
    >
      <Badge
        ariaLabel={newHexLabel!}
        onClick={handleViewNewHex}
        className="relative"
      >
        <Hexagon className="h-6 w-6" />
        <span
          aria-hidden="true"
          className="absolute top-0.5 right-0.5 h-3 w-3 rounded-full bg-teal-500 ring-2 ring-white"
        />
      </Badge>
    </Tooltip>
  );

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
          recentHexOrders={recentHexOrders}
          onSelectHex={handleSelectHex}
          focusedHexRef={focusedHexRef}
          currentlyPanning={currentlyPanning}
        />
      </HexWrapper>

      {isReady && newHexLabel !== null ? (
        <div role="status" aria-live="polite" className="sr-only">
          {newHexLabel}
        </div>
      ) : null}

      {showFloatingTopRight ? (
        <div className="pointer-events-none fixed top-0 right-0 z-20 p-6 sm:p-8">
          {renderNewHexBadge("end")}
        </div>
      ) : null}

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
              <span className="font-bold">Josh Harrington</span> and{" "}
              <a
                href="https://www.samlester.net/"
                className="font-bold underline decoration-teal-500/40 hover:text-teal-700"
                target="_blank"
                rel="noopener noreferrer"
              >
                Sam Lester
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
            {showInMobileToolbar ? renderNewHexBadge("center") : null}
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
