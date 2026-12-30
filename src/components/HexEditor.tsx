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
}

type SaveState = "idle" | "saving" | "saved" | "error";

export function HexEditor({
  initialLayers,
  initialWrapperSize,
  initialDraftHex,
}: HexEditorProps) {
  const router = useRouter();
  const hexWrapperRef = useRef<HTMLDivElement | null>(null);
  const draftHexRef = useRef<SVGSVGElement | null>(null);
  const panzoomRef = useRef<PanzoomObject | null>(null);
  const draftRequestRef = useRef<Promise<{
    draftHex: VisibleHexSlot;
    layers: PublicHexSlot[][];
    wrapperSize: HexWrapperSize;
  }> | null>(null);
  const latestTrixelsRef = useRef<TrixelMap>(
    initialDraftHex?.trixels ?? createDefaultTrixels(),
  );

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
  const [draftModalOpen, setDraftModalOpen] = useState(false);
  const [isReady, setIsReady] = useState(false);
  const [windowSize, setWindowSize] = useState<{
    width: number;
    height: number;
  } | null>(null);

  const publishEnabled = isPublishingEnabled(trixels);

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
        return response.json() as Promise<{
          draftHex: VisibleHexSlot;
          layers: PublicHexSlot[][];
          wrapperSize: HexWrapperSize;
        }>;
      });
    }

    draftRequestRef.current
      .then((data) => {
        if (!active) return;
        setLayers(data.layers);
        setWrapperSize(data.wrapperSize);
        setDraftHex(data.draftHex);
        setTrixels(data.draftHex.trixels);
        latestTrixelsRef.current = data.draftHex.trixels;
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
  }, [draftHex]);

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

  const persistTrixels = useCallback(
    async (nextTrixels: TrixelMap) => {
      if (!draftHex) return;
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

        if (!response.ok) {
          const payload = (await response.json().catch(() => ({}))) as {
            error?: string;
          };
          throw new Error(payload.error ?? "Could not save your changes.");
        }

        setSaveState("saved");
      } catch (error) {
        setSaveState("error");
        setErrorMessage(
          error instanceof Error
            ? error.message
            : "Could not save your changes. Please try again.",
        );
      }
    },
    [draftHex],
  );

  const handlePaintTrixel = useCallback(
    (position: TrixelPosition, colourHex: string) => {
      const upperHex = colourHex.toUpperCase();
      if (latestTrixelsRef.current[position] === upperHex) return;

      const updated: TrixelMap = {
        ...latestTrixelsRef.current,
        [position]: upperHex,
      };
      latestTrixelsRef.current = updated;
      setTrixels(updated);
      setSaveState("idle");
    },
    [],
  );

  const handleStrokeComplete = useCallback(() => {
    void persistTrixels(latestTrixelsRef.current);
  }, [persistTrixels]);

  const handleFillAll = useCallback(
    (hexColour: string) => {
      const updated = createDefaultTrixels(hexColour);
      latestTrixelsRef.current = updated;
      setTrixels(updated);
      void persistTrixels(updated);
    },
    [persistTrixels],
  );

  const handlePublish = async () => {
    if (!draftHex || !publishEnabled || isPublishing) return;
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

      const payload = (await response.json().catch(() => ({}))) as {
        error?: string;
        redirectTo?: string;
      };

      if (!response.ok) {
        throw new Error(payload.error ?? "Unable to publish hexagon.");
      }

      router.push(payload.redirectTo ?? `/#${draftHex.order}`);
      router.refresh();
    } catch (error) {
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

      if (!response.ok) {
        throw new Error(payload.error ?? "Unable to delete draft.");
      }

      router.push(payload.redirectTo ?? "/");
      router.refresh();
    } catch (error) {
      setIsDeleting(false);
      setDraftModalOpen(false);
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "Unable to delete draft right now.",
      );
    }
  };

  return (
    <main className="relative h-screen w-full overflow-hidden">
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
                    onClick={() => setCurrentColour(colour)}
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

      {draftModalOpen ? (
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
