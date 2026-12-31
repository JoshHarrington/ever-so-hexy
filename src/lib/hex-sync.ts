import type { PublicHexSlot } from "./hex-layout";

export const HEX_SYNC_ACTIVE_INTERVAL_MS = 20_000;
export const HEX_SYNC_IDLE_THRESHOLD_MS = 5 * 60_000;
export const HEX_SYNC_IDLE_INTERVAL_MS = 120_000;
export const HEX_SYNC_MAX_BACKOFF_MS = 120_000;
export const HEX_SYNC_VISIBILITY_MIN_GAP_MS = 5_000;
export const HEX_REVEAL_ANIMATION_MS = 900;
export const HEX_VIEWED_MIN_ZOOM_RATIO = 0.75;
export const HEX_VIEWED_MAX_CENTER_OFFSET_RATIO = 0.25;
export const HEX_VIEWED_MIN_VISIBLE_AREA_RATIO = 0.6;

export interface ViewportRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

export function isHexViewedInViewport(params: {
  hexRect: ViewportRect;
  viewport: { width: number; height: number };
  scale: number;
  targetZoom: number;
}): boolean {
  const { hexRect, viewport, scale, targetZoom } = params;
  if (
    hexRect.width <= 0 ||
    hexRect.height <= 0 ||
    viewport.width <= 0 ||
    viewport.height <= 0
  ) {
    return false;
  }

  if (scale < targetZoom * HEX_VIEWED_MIN_ZOOM_RATIO) {
    return false;
  }

  const hexCenterX = hexRect.left + hexRect.width / 2;
  const hexCenterY = hexRect.top + hexRect.height / 2;
  const viewportCenterX = viewport.width / 2;
  const viewportCenterY = viewport.height / 2;

  if (
    Math.abs(hexCenterX - viewportCenterX) >
      viewport.width * HEX_VIEWED_MAX_CENTER_OFFSET_RATIO ||
    Math.abs(hexCenterY - viewportCenterY) >
      viewport.height * HEX_VIEWED_MAX_CENTER_OFFSET_RATIO
  ) {
    return false;
  }

  const visibleLeft = Math.max(0, hexRect.left);
  const visibleTop = Math.max(0, hexRect.top);
  const visibleRight = Math.min(viewport.width, hexRect.right);
  const visibleBottom = Math.min(viewport.height, hexRect.bottom);
  const visibleWidth = Math.max(0, visibleRight - visibleLeft);
  const visibleHeight = Math.max(0, visibleBottom - visibleTop);
  const visibleArea = visibleWidth * visibleHeight;
  const minArea = Math.min(
    hexRect.width * hexRect.height,
    viewport.width * viewport.height,
  );

  return minArea > 0 && visibleArea / minArea >= HEX_VIEWED_MIN_VISIBLE_AREA_RATIO;
}

type NonEmptyHexSlot = Exclude<PublicHexSlot, { empty: true }>;

export interface PublicHexBoardDiff {
  newlyPublishedOrders: number[];
  newlyDraftOrders: number[];
  removedOrders: number[];
  revealedOrders: number[];
}

function indexNonEmptySlots(
  layers: readonly (readonly PublicHexSlot[])[],
): Map<number, NonEmptyHexSlot> {
  const map = new Map<number, NonEmptyHexSlot>();
  for (const layer of layers) {
    for (const slot of layer) {
      if (!slot.empty) {
        map.set(slot.order, slot);
      }
    }
  }
  return map;
}

export function diffPublicHexLayers(
  prevLayers: readonly (readonly PublicHexSlot[])[],
  nextLayers: readonly (readonly PublicHexSlot[])[],
): PublicHexBoardDiff {
  const prevByOrder = indexNonEmptySlots(prevLayers);
  const nextByOrder = indexNonEmptySlots(nextLayers);

  const newlyPublishedOrders: number[] = [];
  const newlyDraftOrders: number[] = [];
  const removedOrders: number[] = [];

  for (const [order, nextSlot] of nextByOrder) {
    const prevSlot = prevByOrder.get(order);
    if (!nextSlot.draft && (!prevSlot || prevSlot.draft)) {
      newlyPublishedOrders.push(order);
    } else if (nextSlot.draft && !prevSlot) {
      newlyDraftOrders.push(order);
    }
  }

  for (const order of prevByOrder.keys()) {
    if (!nextByOrder.has(order)) {
      removedOrders.push(order);
    }
  }

  const compareNumeric = (a: number, b: number) => a - b;
  newlyPublishedOrders.sort(compareNumeric);
  newlyDraftOrders.sort(compareNumeric);
  removedOrders.sort(compareNumeric);

  const revealedOrders = [...newlyPublishedOrders, ...newlyDraftOrders].sort(
    compareNumeric,
  );

  return {
    newlyPublishedOrders,
    newlyDraftOrders,
    removedOrders,
    revealedOrders,
  };
}

export function getNextSyncDelayMs(params: {
  isVisible: boolean;
  isIdle: boolean;
  consecutiveErrors: number;
}): number | null {
  if (!params.isVisible) {
    return null;
  }

  const base = params.isIdle
    ? HEX_SYNC_IDLE_INTERVAL_MS
    : HEX_SYNC_ACTIVE_INTERVAL_MS;

  if (params.consecutiveErrors > 0) {
    return Math.min(
      HEX_SYNC_MAX_BACKOFF_MS,
      base * 2 ** Math.min(params.consecutiveErrors, 3),
    );
  }

  return base;
}
