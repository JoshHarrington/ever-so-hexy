"use client";

import Panzoom, { type PanzoomObject } from "@panzoom/panzoom";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { DEFAULT_TRIXEL_COLOUR, PALETTE_COLOURS } from "@/lib/colours";
import {
  HEX_HEIGHT,
  HEX_ZOOM_LEVEL,
  MAX_ZOOM_LEVEL,
  MIN_ZOOM_LEVEL,
  MOBILE_BREAKPOINT,
  MOBILE_HEX_ZOOM_LEVEL,
} from "@/lib/constants";
import {
  ACTIVE_KEEPALIVE_INTERVAL_MS,
  ACTIVE_RECENT_WINDOW_MS,
  formatCountdown,
  getDraftWarningWindowMs,
  parseTimestampMs,
  REFOCUS_GRACE_FLOOR_MS,
  type KeepAliveReason,
} from "@/lib/draft-expiry";
import type {
  HexWrapperSize,
  PublicHexSlot,
  VisibleHexSlot,
} from "@/lib/hex-layout";
import {
  createDefaultTrixels,
  isPublishingEnabled,
  type TrixelMap,
  type TrixelPosition,
} from "@/lib/trixels";
import { Badge, TextBadge } from "./Badge";
import { DraggyHex } from "./DraggyHex";
import { HexGrid } from "./HexGrid";
import { HexWrapper } from "./HexWrapper";
import { Back } from "./Icons";
import { LoadingHex } from "./LoadingHex";
import { Modal } from "./Modal";
import { Tooltip } from "./Tooltip";

interface HexEditorProps {
  initialLayers: PublicHexSlot[][];
  initialWrapperSize: HexWrapperSize;
  initialDraftHex: VisibleHexSlot | null;
  initialServerNow?: string;
}

type SaveState = "idle" | "saving" | "saved" | "error";

interface DraftResponsePayload {
  draftHex: VisibleHexSlot;
  layers: PublicHexSlot[][];
  wrapperSize: HexWrapperSize;
  serverNow?: string;
}

interface DraftTimingSyncMessage {
  type: "sync";
  order: number;
  expiresAt: string | null;
  touched: boolean;
  serverNow?: string;
}

const DRAFT_SYNC_CHANNEL_NAME = "hexy-draft-sync";

function computeInitialClockOffsetMs(serverNow?: string): number {
  const serverMs = parseTimestampMs(serverNow);
  return serverMs === null ? 0 : serverMs - Date.now();
}

function computeInitialRemainingMs(
  expiresAtMs: number | null,
  clockOffsetMs: number,
): number | null {
  if (expiresAtMs === null) return null;
  return Math.max(0, expiresAtMs - (Date.now() + clockOffsetMs));
}

export function HexEditor({
  initialLayers,
  initialWrapperSize,
  initialDraftHex,
  initialServerNow,
}: HexEditorProps) {
  const router = useRouter();
  const hexWrapperRef = useRef<HTMLDivElement | null>(null);
  const draftHexRef = useRef<SVGSVGElement | null>(null);
  const panzoomRef = useRef<PanzoomObject | null>(null);
  const draftRequestRef = useRef<Promise<DraftResponsePayload> | null>(null);
  const latestTrixelsRef = useRef<TrixelMap>(
    initialDraftHex?.trixels ?? createDefaultTrixels(),
  );

  const initialExpiresAtMs = parseTimestampMs(initialDraftHex?.expiresAt);
  const initialClockOffsetMs = computeInitialClockOffsetMs(initialServerNow);

  const draftGenerationRef = useRef(0);
  const latestAppliedExpiresAtMsRef = useRef<number | null>(initialExpiresAtMs);
  const latestAppliedTouchedRef = useRef<boolean>(
    Boolean(initialDraftHex?.touched),
  );
  const clockOffsetMsRef = useRef<number>(initialClockOffsetMs);
  const lastUserActivityAtRef = useRef<number>(0);
  const lastServerSyncAtRef = useRef<number>(0);
  const isDrawingRef = useRef(false);
  const isPublishingRef = useRef(false);
  const isDeletingRef = useRef(false);
  const keepAliveInFlightRef = useRef(false);
  const expireCheckInFlightRef = useRef(false);
  const refocusGraceUsedForDeadlineRef = useRef<number | null>(null);
  const broadcastChannelRef = useRef<BroadcastChannel | null>(null);
  const isWarningOpenRef = useRef(false);
  const isExpiredRef = useRef(false);
  const lastInteractionMarkRef = useRef(0);

  const [layers, setLayers] = useState<PublicHexSlot[][]>(initialLayers);
  const [wrapperSize, setWrapperSize] =
    useState<HexWrapperSize>(initialWrapperSize);
  const [draftHex, setDraftHex] = useState<VisibleHexSlot | null>(
    initialDraftHex,
  );
  const [trixels, setTrixels] = useState<TrixelMap>(
    initialDraftHex?.trixels ?? createDefaultTrixels(),
  );
  const [currentColour, setCurrentColour] = useState(PALETTE_COLOURS[0]!);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isPublishing, setIsPublishing] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isExtending, setIsExtending] = useState(false);
  const [isRecovering, setIsRecovering] = useState(false);
  const [draftModalOpen, setDraftModalOpen] = useState(false);
  const [isReady, setIsReady] = useState(false);
  const [touched, setTouched] = useState<boolean>(
    Boolean(initialDraftHex?.touched),
  );
  const [hasLocalEdits, setHasLocalEdits] = useState<boolean>(
    Boolean(initialDraftHex?.touched),
  );
  const [expiresAtMs, setExpiresAtMs] = useState<number | null>(
    initialExpiresAtMs,
  );
  const [remainingMs, setRemainingMs] = useState<number | null>(() =>
    computeInitialRemainingMs(initialExpiresAtMs, initialClockOffsetMs),
  );
  const [isExpired, setIsExpired] = useState(false);
  const [windowSize, setWindowSize] = useState<{
    width: number;
    height: number;
  } | null>(null);

  const publishEnabled = isPublishingEnabled(trixels);
  const warningWindowMs = getDraftWarningWindowMs(touched);
  const isWarningOpen = Boolean(
    draftHex &&
      !isExpired &&
      !draftModalOpen &&
      !isPublishing &&
      !isDeleting &&
      remainingMs !== null &&
      remainingMs > 0 &&
      remainingMs <= warningWindowMs,
  );

  useEffect(() => {
    isWarningOpenRef.current = isWarningOpen;
  }, [isWarningOpen]);

  useEffect(() => {
    isExpiredRef.current = isExpired;
  }, [isExpired]);

  useEffect(() => {
    const now = Date.now();
    if (lastUserActivityAtRef.current === 0) {
      lastUserActivityAtRef.current = now;
    }
    if (lastServerSyncAtRef.current === 0) {
      lastServerSyncAtRef.current = now;
    }
  }, []);

  const applyServerTiming = useCallback(
    (
      timing: {
        order?: number;
        expiresAt?: string | null;
        touched?: boolean;
        serverNow?: string;
      },
      options?: { broadcast?: boolean; replaceDraft?: boolean },
    ) => {
      const replaceDraft = Boolean(options?.replaceDraft);
      const nextExpiresAtMs =
        timing.expiresAt !== undefined
          ? parseTimestampMs(timing.expiresAt)
          : undefined;

      // Reject superseded timing snapshots for the same draft so a delayed
      // response or BroadcastChannel message cannot shorten a newer deadline.
      if (
        !replaceDraft &&
        nextExpiresAtMs !== undefined &&
        nextExpiresAtMs !== null &&
        latestAppliedExpiresAtMsRef.current !== null &&
        nextExpiresAtMs < latestAppliedExpiresAtMsRef.current
      ) {
        return false;
      }

      const serverMs = parseTimestampMs(timing.serverNow);
      if (serverMs !== null) {
        clockOffsetMsRef.current = serverMs - Date.now();
      }

      if (nextExpiresAtMs !== undefined) {
        latestAppliedExpiresAtMsRef.current = nextExpiresAtMs;
        setExpiresAtMs(nextExpiresAtMs);
        setRemainingMs(
          nextExpiresAtMs === null
            ? null
            : Math.max(0, nextExpiresAtMs - (Date.now() + clockOffsetMsRef.current)),
        );
      }

      let resolvedTouched = latestAppliedTouchedRef.current;
      if (timing.touched !== undefined) {
        resolvedTouched = replaceDraft
          ? timing.touched
          : latestAppliedTouchedRef.current || timing.touched;
        latestAppliedTouchedRef.current = resolvedTouched;
        setTouched(resolvedTouched);
      }

      lastServerSyncAtRef.current = Date.now();

      if (
        options?.broadcast !== false &&
        broadcastChannelRef.current &&
        timing.order !== undefined &&
        timing.expiresAt !== undefined
      ) {
        const message: DraftTimingSyncMessage = {
          type: "sync",
          order: timing.order,
          expiresAt: timing.expiresAt,
          touched: resolvedTouched,
          serverNow: timing.serverNow,
        };
        broadcastChannelRef.current.postMessage(message);
      }

      return true;
    },
    [],
  );

  const markActive = useCallback(() => {
    if (isWarningOpenRef.current || isExpiredRef.current) return;
    lastUserActivityAtRef.current = Date.now();
  }, []);

  const handleThrottledInteraction = useCallback(() => {
    if (isWarningOpenRef.current || isExpiredRef.current) return;
    const now = Date.now();
    if (now - lastInteractionMarkRef.current >= 1000) {
      lastInteractionMarkRef.current = now;
      lastUserActivityAtRef.current = now;
    }
  }, []);

  // Multi-tab draft expiry sync via BroadcastChannel
  useEffect(() => {
    if (typeof BroadcastChannel === "undefined" || !draftHex) return;

    const channel = new BroadcastChannel(DRAFT_SYNC_CHANNEL_NAME);
    broadcastChannelRef.current = channel;

    channel.onmessage = (event: MessageEvent<DraftTimingSyncMessage>) => {
      const data = event.data;
      if (!data || data.type !== "sync" || data.order !== draftHex.order) return;
      applyServerTiming(
        {
          order: data.order,
          expiresAt: data.expiresAt,
          touched: data.touched,
          serverNow: data.serverNow,
        },
        { broadcast: false },
      );
    };

    return () => {
      channel.close();
      if (broadcastChannelRef.current === channel) {
        broadcastChannelRef.current = null;
      }
    };
  }, [applyServerTiming, draftHex]);

  // Reserve a draft hex via POST /api/hexes/draft if the user doesn't have one yet.
  // Cache the in-flight Promise on a ref instead of aborting on cleanup so React
  // StrictMode's mount -> cleanup -> remount cycle resolves cleanly with a single POST.
  useEffect(() => {
    if (draftHex) return;

    let active = true;

    if (!draftRequestRef.current) {
      draftRequestRef.current = fetch("/api/hexes/draft", {
        method: "POST",
        headers: { Accept: "application/json" },
      }).then(async (response) => {
        if (!response.ok) {
          const payload = (await response.json().catch(() => ({}))) as {
            error?: string;
          };
          throw new Error(payload.error ?? "Unable to create draft hexagon.");
        }
        return response.json() as Promise<DraftResponsePayload>;
      });
    }

    draftRequestRef.current
      .then((data) => {
        if (!active) return;
        draftGenerationRef.current += 1;
        keepAliveInFlightRef.current = false;
        expireCheckInFlightRef.current = false;
        refocusGraceUsedForDeadlineRef.current = null;
        setLayers(data.layers);
        setWrapperSize(data.wrapperSize);
        setDraftHex(data.draftHex);
        setTrixels(data.draftHex.trixels);
        setHasLocalEdits(Boolean(data.draftHex.touched));
        latestTrixelsRef.current = data.draftHex.trixels;
        lastUserActivityAtRef.current = Date.now();
        applyServerTiming(
          {
            order: data.draftHex.order,
            expiresAt: data.draftHex.expiresAt ?? null,
            touched: Boolean(data.draftHex.touched),
            serverNow: data.serverNow,
          },
          { broadcast: false, replaceDraft: true },
        );
      })
      .catch((error: unknown) => {
        draftRequestRef.current = null;
        if (!active) return;
        setErrorMessage(
          error instanceof Error
            ? error.message
            : "Could not start a new hexagon. Please refresh.",
        );
        setIsReady(true);
      });

    return () => {
      active = false;
    };
  }, [applyServerTiming, draftHex]);

  const centerOnDraftHex = useCallback(() => {
    const panzoom = panzoomRef.current;
    const wrapper = hexWrapperRef.current;
    const hexEl = draftHexRef.current;
    if (!panzoom || !wrapper) return;
    if (!hexEl) {
      setIsReady(true);
      return;
    }

    const isMobile = window.innerWidth < MOBILE_BREAKPOINT;
    const mobileBottomReserved = 272;
    const availableHeight = isMobile
      ? Math.max(200, window.innerHeight - mobileBottomReserved)
      : window.innerHeight;
    const baseFontSize =
      Number.parseFloat(window.getComputedStyle(hexEl).fontSize) || 16;
    const desiredZoom = isMobile
      ? Math.min(
          MOBILE_HEX_ZOOM_LEVEL,
          Math.max(MIN_ZOOM_LEVEL, (availableHeight - 32) / (HEX_HEIGHT * baseFontSize)),
        )
      : HEX_ZOOM_LEVEL;

    panzoom.zoom(desiredZoom, { animate: false, force: true });

    requestAnimationFrame(() => {
      const wrapperRect = wrapper.getBoundingClientRect();
      const hexRect = hexEl.getBoundingClientRect();
      const centerX = window.innerWidth / 2 - hexRect.width / 2;
      // Leave room for the 3-row mobile palette and footer
      const centerY = isMobile
        ? Math.max(16, (availableHeight - hexRect.height) / 2)
        : window.innerHeight / 2 - hexRect.height / 2;

      const x = (-(hexRect.left - wrapperRect.left) + centerX) / desiredZoom;
      const y = (-(hexRect.top - wrapperRect.top) + centerY) / desiredZoom;

      panzoom.pan(x, y, { animate: false, force: true });
      setIsReady(true);
    });
  }, []);

  // Initialize Panzoom (pan disabled so pointer drag paints smoothly)
  useEffect(() => {
    if (!draftHex) return;
    const wrapper = hexWrapperRef.current;
    if (!wrapper) return;

    const updateWindowSize = () => {
      setWindowSize({ width: window.innerWidth, height: window.innerHeight });
    };
    updateWindowSize();

    const panzoom = Panzoom(wrapper, {
      minScale: MIN_ZOOM_LEVEL,
      maxScale: MAX_ZOOM_LEVEL,
      origin: "0 0",
      disablePan: true,
      disableZoom: true,
      noBind: true,
      cursor: "default",
    });
    panzoomRef.current = panzoom;

    let resizeTimer: number | null = null;
    const onResize = () => {
      updateWindowSize();
      if (resizeTimer !== null) window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(centerOnDraftHex, 150);
    };

    const rafId = requestAnimationFrame(centerOnDraftHex);
    window.addEventListener("resize", onResize);

    return () => {
      cancelAnimationFrame(rafId);
      if (resizeTimer !== null) window.clearTimeout(resizeTimer);
      window.removeEventListener("resize", onResize);
      panzoom.destroy();
      panzoomRef.current = null;
    };
  }, [centerOnDraftHex, draftHex]);

  // Prevent browser zoom shortcuts while editing
  useEffect(() => {
    const blockZoomKeys = (event: KeyboardEvent) => {
      if (
        (event.ctrlKey || event.metaKey) &&
        (event.key === "-" || event.key === "=" || event.key === "0")
      ) {
        event.preventDefault();
      }
    };

    window.addEventListener("keydown", blockZoomKeys);
    return () => window.removeEventListener("keydown", blockZoomKeys);
  }, []);

  const sendKeepAlive = useCallback(
    async (reason: KeepAliveReason) => {
      if (!draftHex || keepAliveInFlightRef.current || isExpiredRef.current) {
        return false;
      }

      const generation = draftGenerationRef.current;
      keepAliveInFlightRef.current = true;
      if (reason === "continue") {
        setIsExtending(true);
        setErrorMessage(null);
      }

      try {
        const response = await fetch(`/api/hexes/${draftHex.order}/keep-alive`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body: JSON.stringify({ reason }),
        });

        if (draftGenerationRef.current !== generation) {
          return false;
        }

        if (
          response.status === 401 ||
          response.status === 404 ||
          response.status === 410
        ) {
          setIsExpired(true);
          setRemainingMs(0);
          return false;
        }

        const payload = (await response.json().catch(() => ({}))) as {
          error?: string;
          expiresAt?: string | null;
          touched?: boolean;
          serverNow?: string;
        };

        if (draftGenerationRef.current !== generation) {
          return false;
        }

        if (!response.ok) {
          throw new Error(payload.error ?? "Could not extend your draft.");
        }

        if (reason === "refocus_grace") {
          const nextDeadlineMs = parseTimestampMs(payload.expiresAt);
          refocusGraceUsedForDeadlineRef.current = nextDeadlineMs;
        } else {
          refocusGraceUsedForDeadlineRef.current = null;
          lastUserActivityAtRef.current = Date.now();
        }

        applyServerTiming({
          order: draftHex.order,
          expiresAt: payload.expiresAt,
          touched: payload.touched,
          serverNow: payload.serverNow,
        });
        return true;
      } catch (error) {
        if (draftGenerationRef.current !== generation) {
          return false;
        }
        if (reason === "continue") {
          setErrorMessage(
            error instanceof Error
              ? error.message
              : "Could not extend your draft right now.",
          );
        }
        return false;
      } finally {
        if (draftGenerationRef.current === generation) {
          keepAliveInFlightRef.current = false;
          if (reason === "continue") {
            setIsExtending(false);
          }
        }
      }
    },
    [applyServerTiming, draftHex],
  );

  const handleDraftExpired = useCallback(async () => {
    if (
      !draftHex ||
      expireCheckInFlightRef.current ||
      isExpiredRef.current ||
      isPublishingRef.current ||
      isDeletingRef.current
    ) {
      return;
    }

    const generation = draftGenerationRef.current;
    expireCheckInFlightRef.current = true;
    try {
      const response = await fetch(
        `/api/hexes/${draftHex.order}?onlyIfExpired=true`,
        {
          method: "DELETE",
          headers: { Accept: "application/json" },
        },
      );

      if (draftGenerationRef.current !== generation) {
        return;
      }

      if (response.status === 409) {
        const payload = (await response.json().catch(() => ({}))) as {
          expiresAt?: string | null;
          touched?: boolean;
          serverNow?: string;
        };
        if (draftGenerationRef.current !== generation) {
          return;
        }
        applyServerTiming({
          order: draftHex.order,
          expiresAt: payload.expiresAt,
          touched: payload.touched,
          serverNow: payload.serverNow,
        });
        return;
      }

      if (
        response.ok ||
        response.status === 401 ||
        response.status === 404 ||
        response.status === 410
      ) {
        setIsExpired(true);
        setRemainingMs(0);
      }
    } catch {
      // Network error at 0:00 — keep the modal visible and let the next tick retry.
    } finally {
      if (draftGenerationRef.current === generation) {
        expireCheckInFlightRef.current = false;
      }
    }
  }, [applyServerTiming, draftHex]);

  // Countdown tick and proactive throttled activity keep-alive
  useEffect(() => {
    if (!draftHex || expiresAtMs === null || isExpired) return;

    const tick = () => {
      const nowLocal = Date.now();
      const rem = expiresAtMs - (nowLocal + clockOffsetMsRef.current);

      if (rem <= 0) {
        setRemainingMs(0);
        void handleDraftExpired();
        return;
      }

      setRemainingMs(rem);

      if (!isWarningOpenRef.current && !keepAliveInFlightRef.current) {
        const userRecentlyActive =
          isDrawingRef.current ||
          nowLocal - lastUserActivityAtRef.current <= ACTIVE_RECENT_WINDOW_MS;
        const dueForPeriodicKeepAlive =
          lastUserActivityAtRef.current > lastServerSyncAtRef.current &&
          nowLocal - lastServerSyncAtRef.current >= ACTIVE_KEEPALIVE_INTERVAL_MS;
        const aboutToEnterWarningWhileActive =
          rem <= warningWindowMs + 15_000 && userRecentlyActive;

        if (dueForPeriodicKeepAlive || aboutToEnterWarningWhileActive) {
          void sendKeepAlive("activity");
        }
      }
    };

    const intervalId = window.setInterval(tick, 1000);
    return () => window.clearInterval(intervalId);
  }, [
    draftHex,
    expiresAtMs,
    handleDraftExpired,
    isExpired,
    sendKeepAlive,
    warningWindowMs,
  ]);

  // Refocus / tab visibility handling: one-time 2-minute grace floor if < 2 min left
  useEffect(() => {
    if (!draftHex || expiresAtMs === null || isExpired) return;

    const onRefocus = () => {
      if (document.visibilityState === "hidden") return;

      const rem = expiresAtMs - (Date.now() + clockOffsetMsRef.current);
      if (rem <= 0) {
        setRemainingMs(0);
        void handleDraftExpired();
        return;
      }

      setRemainingMs(rem);
      if (
        rem < REFOCUS_GRACE_FLOOR_MS &&
        refocusGraceUsedForDeadlineRef.current !== expiresAtMs &&
        !keepAliveInFlightRef.current
      ) {
        refocusGraceUsedForDeadlineRef.current = expiresAtMs;
        void sendKeepAlive("refocus_grace");
      }
    };

    document.addEventListener("visibilitychange", onRefocus);
    window.addEventListener("focus", onRefocus);
    return () => {
      document.removeEventListener("visibilitychange", onRefocus);
      window.removeEventListener("focus", onRefocus);
    };
  }, [draftHex, expiresAtMs, handleDraftExpired, isExpired, sendKeepAlive]);

  const persistTrixels = useCallback(
    async (nextTrixels: TrixelMap) => {
      if (!draftHex) return;
      const generation = draftGenerationRef.current;
      setSaveState("saving");
      setErrorMessage(null);

      try {
        const response = await fetch(`/api/hexes/${draftHex.order}`, {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body: JSON.stringify({ trixels: nextTrixels }),
        });

        if (draftGenerationRef.current !== generation) {
          return;
        }

        if (
          response.status === 401 ||
          response.status === 404 ||
          response.status === 410
        ) {
          setIsExpired(true);
          setRemainingMs(0);
          setSaveState("idle");
          return;
        }

        const payload = (await response.json().catch(() => ({}))) as {
          error?: string;
          serverNow?: string;
          hex?: {
            touched?: boolean;
            expiresAt?: string | null;
          };
        };

        if (draftGenerationRef.current !== generation) {
          return;
        }

        if (!response.ok) {
          throw new Error(payload.error ?? "Could not save your changes.");
        }

        setSaveState("saved");
        refocusGraceUsedForDeadlineRef.current = null;
        if (payload.hex) {
          applyServerTiming({
            order: draftHex.order,
            expiresAt: payload.hex.expiresAt,
            touched: payload.hex.touched ?? true,
            serverNow: payload.serverNow,
          });
        }
      } catch (error) {
        if (draftGenerationRef.current !== generation) {
          return;
        }
        setSaveState("error");
        setErrorMessage(
          error instanceof Error
            ? error.message
            : "Could not save your changes. Please try again.",
        );
      }
    },
    [applyServerTiming, draftHex],
  );

  const handleStrokeStart = useCallback(() => {
    isDrawingRef.current = true;
    markActive();
  }, [markActive]);

  const handlePaintTrixel = useCallback(
    (position: TrixelPosition, colourHex: string) => {
      markActive();
      const upperHex = colourHex.toUpperCase();
      if (latestTrixelsRef.current[position] === upperHex) return;

      const updated: TrixelMap = {
        ...latestTrixelsRef.current,
        [position]: upperHex,
      };
      latestTrixelsRef.current = updated;
      setTrixels(updated);
      setHasLocalEdits(true);
      setSaveState("idle");
    },
    [markActive],
  );

  const handleStrokeComplete = useCallback(() => {
    isDrawingRef.current = false;
    markActive();
    void persistTrixels(latestTrixelsRef.current);
  }, [markActive, persistTrixels]);

  const handleFillAll = useCallback(
    (hexColour: string) => {
      markActive();
      const updated = createDefaultTrixels(hexColour);
      latestTrixelsRef.current = updated;
      setTrixels(updated);
      setHasLocalEdits(true);
      void persistTrixels(updated);
    },
    [markActive, persistTrixels],
  );

  const handleContinueEditing = useCallback(() => {
    void sendKeepAlive("continue");
  }, [sendKeepAlive]);

  const handlePublish = async () => {
    if (!draftHex || !publishEnabled || isPublishing) return;
    const generation = draftGenerationRef.current;
    isPublishingRef.current = true;
    setIsPublishing(true);
    setErrorMessage(null);

    try {
      const response = await fetch(`/api/hexes/${draftHex.order}/publish`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({ trixels: latestTrixelsRef.current }),
      });

      if (draftGenerationRef.current !== generation) {
        return;
      }

      if (
        response.status === 401 ||
        response.status === 404 ||
        response.status === 410
      ) {
        isPublishingRef.current = false;
        setIsPublishing(false);
        setIsExpired(true);
        setRemainingMs(0);
        return;
      }

      const payload = (await response.json().catch(() => ({}))) as {
        error?: string;
        redirectTo?: string;
      };

      if (draftGenerationRef.current !== generation) {
        return;
      }

      if (!response.ok) {
        throw new Error(payload.error ?? "Unable to publish hexagon.");
      }

      router.push(payload.redirectTo ?? `/#${draftHex.order}`);
      router.refresh();
    } catch (error) {
      if (draftGenerationRef.current !== generation) {
        return;
      }
      isPublishingRef.current = false;
      setIsPublishing(false);
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "Unable to publish hexagon right now.",
      );
    }
  };

  const handleDeleteDraft = async () => {
    if (!draftHex || isDeleting) return;
    isDeletingRef.current = true;
    setIsDeleting(true);
    setErrorMessage(null);

    try {
      const response = await fetch(`/api/hexes/${draftHex.order}`, {
        method: "DELETE",
        headers: { Accept: "application/json" },
      });

      const payload = (await response.json().catch(() => ({}))) as {
        error?: string;
        redirectTo?: string;
      };

      if (!response.ok && response.status !== 404) {
        throw new Error(payload.error ?? "Unable to delete draft.");
      }

      router.push(payload.redirectTo ?? "/");
      router.refresh();
    } catch (error) {
      isDeletingRef.current = false;
      setIsDeleting(false);
      setDraftModalOpen(false);
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "Unable to delete draft right now.",
      );
    }
  };

  const hasDesignToRecover = touched || hasLocalEdits;

  const handleRecoverInNewSpot = async () => {
    if (isRecovering) return;
    setIsRecovering(true);
    setErrorMessage(null);

    const savedDesign = latestTrixelsRef.current;
    const preserveDesign = hasDesignToRecover;

    try {
      const createRes = await fetch("/api/hexes/draft", {
        method: "POST",
        headers: { Accept: "application/json" },
      });

      const createPayload = (await createRes.json().catch(() => ({}))) as
        | DraftResponsePayload
        | { error?: string };

      if (!createRes.ok || !("draftHex" in createPayload)) {
        throw new Error(
          "error" in createPayload && createPayload.error
            ? createPayload.error
            : "Unable to reserve a new spot right now.",
        );
      }

      let nextTrixels = createPayload.draftHex.trixels;
      let nextTouched = Boolean(createPayload.draftHex.touched);
      let nextExpiresAt = createPayload.draftHex.expiresAt ?? null;
      let nextServerNow = createPayload.serverNow;

      if (preserveDesign) {
        const patchRes = await fetch(`/api/hexes/${createPayload.draftHex.order}`, {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body: JSON.stringify({ trixels: savedDesign }),
        });

        if (!patchRes.ok) {
          throw new Error("Reserved a new spot, but could not restore your design.");
        }

        const patchPayload = (await patchRes.json().catch(() => ({}))) as {
          serverNow?: string;
          hex?: { touched?: boolean; expiresAt?: string | null };
        };

        nextTrixels = savedDesign;
        nextTouched = patchPayload.hex?.touched ?? true;
        nextExpiresAt = patchPayload.hex?.expiresAt ?? nextExpiresAt;
        nextServerNow = patchPayload.serverNow ?? nextServerNow;
      }

      draftGenerationRef.current += 1;
      keepAliveInFlightRef.current = false;
      expireCheckInFlightRef.current = false;
      isPublishingRef.current = false;
      isDeletingRef.current = false;
      setIsExtending(false);
      setIsPublishing(false);
      setIsDeleting(false);
      draftRequestRef.current = null;
      refocusGraceUsedForDeadlineRef.current = null;
      lastUserActivityAtRef.current = Date.now();
      setLayers(createPayload.layers);
      setWrapperSize(createPayload.wrapperSize);
      setDraftHex(createPayload.draftHex);
      latestTrixelsRef.current = nextTrixels;
      setTrixels(nextTrixels);
      setHasLocalEdits(preserveDesign || Boolean(nextTouched));
      setSaveState(preserveDesign ? "saved" : "idle");
      setIsExpired(false);
      applyServerTiming(
        {
          order: createPayload.draftHex.order,
          expiresAt: nextExpiresAt,
          touched: nextTouched,
          serverNow: nextServerNow,
        },
        { broadcast: false, replaceDraft: true },
      );
      requestAnimationFrame(centerOnDraftHex);
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "Could not reserve a new spot. Please try again.",
      );
    } finally {
      setIsRecovering(false);
    }
  };

  return (
    <main
      className="relative h-screen w-full overflow-hidden"
      onPointerDownCapture={handleThrottledInteraction}
      onKeyDownCapture={handleThrottledInteraction}
    >
      {!isReady ? (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-gray-100">
          <LoadingHex />
        </div>
      ) : null}

      {errorMessage ? (
        <div
          role="alert"
          className="fixed top-4 left-1/2 z-40 w-[90vw] max-w-md -translate-x-1/2 rounded-xl bg-rose-600 px-4 py-3 text-sm font-medium text-white shadow-lg"
        >
          {errorMessage}
        </div>
      ) : null}

      <HexWrapper
        ref={hexWrapperRef}
        hexWrapperSize={wrapperSize}
        windowSize={windowSize}
      >
        <HexGrid
          layers={layers}
          currentDraftHexOrder={draftHex?.order ?? -1}
          focusedHexOrder={draftHex?.order ?? null}
        >
          {draftHex ? (
            <DraggyHex
              ref={draftHexRef}
              order={draftHex.order}
              trixels={trixels}
              currentColourHex={currentColour.hex}
              onStrokeStart={handleStrokeStart}
              onPaintTrixel={handlePaintTrixel}
              onStrokeComplete={handleStrokeComplete}
              spacing={{ top: draftHex.top, left: draftHex.left }}
            />
          ) : null}
        </HexGrid>
      </HexWrapper>

      {/* Responsive colour palette: floating side panel on desktop, 7x3 grid above footer on mobile */}
      {draftHex && isReady ? (
        <aside
          aria-label="Colour palette"
          className="pointer-events-none fixed inset-x-0 bottom-20 z-20 flex justify-center px-3 sm:inset-x-auto sm:top-0 sm:right-0 sm:bottom-0 sm:items-center sm:px-0"
        >
          <div
            data-testid="palette-picker"
            className="pointer-events-auto flex w-full max-w-md flex-col rounded-2xl bg-white p-3 shadow-lg sm:w-auto sm:rounded-r-none sm:rounded-l-16xl sm:p-8 sm:pr-6"
          >
            <div className="mb-3 grid grid-flow-col grid-cols-7 grid-rows-3 justify-items-center gap-1.5 sm:mb-6 sm:grid-flow-row sm:grid-cols-3 sm:grid-rows-none sm:gap-2 sm:border-b sm:border-gray-200 sm:pb-6">
              {PALETTE_COLOURS.map((colour) => {
                const isSelected = colour.hex === currentColour.hex;
                return (
                  <button
                    key={colour.name}
                    type="button"
                    data-testid={`palette-button--${colour.name}`}
                    aria-label={`Select ${colour.label}`}
                    aria-pressed={isSelected}
                    onClick={() => {
                      markActive();
                      setCurrentColour(colour);
                    }}
                    className={[
                      "h-8 w-8 shrink-0 cursor-pointer rounded-full border-2 border-white shadow-sm transition-shadow duration-150 sm:h-10 sm:w-10",
                      isSelected
                        ? "ring-2 ring-slate-600"
                        : "ring-2 ring-transparent hover:ring-slate-400",
                    ].join(" ")}
                    style={{ backgroundColor: colour.hex }}
                  />
                );
              })}
            </div>
            <div className="flex gap-2 sm:flex-col sm:gap-3">
              <button
                type="button"
                onClick={() => handleFillAll(currentColour.hex)}
                className="w-full cursor-pointer rounded-full border-2 border-white bg-slate-500 p-2 text-center text-sm font-semibold text-white ring-2 ring-transparent transition-shadow duration-150 hover:ring-slate-400 sm:text-base"
              >
                Fill all
              </button>
              <button
                type="button"
                onClick={() => handleFillAll(DEFAULT_TRIXEL_COLOUR)}
                className="w-full cursor-pointer rounded-full border-2 border-white bg-slate-500 p-2 text-center text-sm font-semibold text-white ring-2 ring-transparent transition-shadow duration-150 hover:ring-slate-400 sm:text-base"
              >
                Clear all
              </button>
            </div>
            {saveState !== "idle" ? (
              <p
                aria-live="polite"
                className="mt-2 hidden text-center text-xs font-medium text-slate-500 sm:block"
              >
                {saveState === "saving"
                  ? "Saving…"
                  : saveState === "saved"
                    ? "Saved"
                    : "Save failed"}
              </p>
            ) : null}
          </div>
        </aside>
      ) : null}

      {isWarningOpen && remainingMs !== null ? (
        <Modal
          title="Still working on this hexagon?"
          dismiss={handleContinueEditing}
          panelClassName={publishEnabled ? "max-w-lg" : "max-w-md"}
        >
          <p
            data-testid="draft-expiry-countdown"
            className="mb-5 text-slate-600"
          >
            {publishEnabled
              ? `Your hexagon is ready to add to the grid, or this draft will be lost in ${formatCountdown(remainingMs)}.`
              : `This hexagon draft will be lost in ${formatCountdown(remainingMs)}.`}
          </p>
          {publishEnabled ? (
            <>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <TextBadge
                  testId="expiry-continue-button"
                  className="w-full justify-center whitespace-nowrap sm:w-auto"
                  onClick={handleContinueEditing}
                  disabled={isExtending || isPublishing || isDeleting}
                >
                  {isExtending ? "Extending…" : "Continue editing"}
                </TextBadge>
                <TextBadge
                  testId="expiry-publish-button"
                  hasWhiteBackground
                  className="w-full justify-center whitespace-nowrap border-2 border-teal-600 sm:w-auto"
                  onClick={handlePublish}
                  disabled={isPublishing || isExtending || isDeleting}
                >
                  {isPublishing ? "Publishing…" : "Save and add to grid"}
                </TextBadge>
              </div>
              <button
                type="button"
                data-testid="expiry-delete-button"
                onClick={handleDeleteDraft}
                disabled={isDeleting || isPublishing || isExtending}
                className="mx-auto mt-4 block cursor-pointer text-sm font-medium text-slate-500 underline hover:text-rose-600 disabled:opacity-50 sm:mx-0"
              >
                {isDeleting ? "Deleting…" : "Delete draft"}
              </button>
            </>
          ) : (
            <div className="flex flex-wrap items-center gap-3">
              <TextBadge
                testId="expiry-continue-button"
                onClick={handleContinueEditing}
                disabled={isExtending || isDeleting}
              >
                {isExtending ? "Extending…" : "Continue editing"}
              </TextBadge>
              <TextBadge
                testId="expiry-delete-button"
                hasWhiteBackground
                onClick={handleDeleteDraft}
                disabled={isDeleting || isExtending}
              >
                {isDeleting ? "Deleting…" : "Delete draft"}
              </TextBadge>
            </div>
          )}
        </Modal>
      ) : null}

      {isExpired ? (
        <Modal title="Your spot was released">
          <p className="mb-5 text-slate-600">
            {hasDesignToRecover
              ? `This draft timed out after ${touched ? 30 : 10} minutes of inactivity, but your design is still here.`
              : "This untouched draft timed out after 10 minutes of inactivity."}
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <TextBadge
              testId={
                hasDesignToRecover
                  ? "expired-recover-button"
                  : "expired-restart-button"
              }
              onClick={handleRecoverInNewSpot}
              disabled={isRecovering}
            >
              {isRecovering
                ? "Reserving…"
                : hasDesignToRecover
                  ? "Continue in a new spot"
                  : "Start a new hexagon"}
            </TextBadge>
            <TextBadge
              testId="expired-home-button"
              hasWhiteBackground
              onClick={() => router.push("/")}
              disabled={isRecovering}
            >
              Return to grid
            </TextBadge>
          </div>
        </Modal>
      ) : null}

      {draftModalOpen && !isExpired ? (
        <Modal title="Delete draft?" dismiss={() => setDraftModalOpen(false)}>
          <p className="mb-5 text-slate-600">
            This hexagon draft will be permanently deleted.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <TextBadge
              onClick={handleDeleteDraft}
              disabled={isDeleting}
            >
              {isDeleting ? "Deleting…" : "Delete draft"}
            </TextBadge>
            <TextBadge
              hasWhiteBackground
              onClick={() => setDraftModalOpen(false)}
            >
              Continue editing
            </TextBadge>
          </div>
        </Modal>
      ) : null}

      {draftHex ? (
        <div className="pointer-events-none fixed bottom-0 z-20 flex w-full items-center justify-between gap-2 px-4 pb-5 sm:px-6 sm:pb-8">
          <Tooltip content="Back" align="start">
            <Badge
              ariaLabel="Back"
              onClick={() => setDraftModalOpen(true)}
            >
              <Back className="h-6 w-6" />
            </Badge>
          </Tooltip>

          <div className="flex-1 text-center">
            {publishEnabled ? (
              <TextBadge
                testId="add-hex-button"
                onClick={handlePublish}
                disabled={isPublishing}
              >
                {isPublishing ? "Publishing…" : "Save and add to grid"}
              </TextBadge>
            ) : (
              <Tooltip content="Use at least three colours to enable saving">
                <TextBadge testId="add-hex-button" disabled>
                  Save and add to grid
                </TextBadge>
              </Tooltip>
            )}
          </div>

          <div className="w-12 shrink-0" aria-hidden="true" />
        </div>
      ) : null}
    </main>
  );
}
