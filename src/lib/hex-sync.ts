import type { PublicHexSlot } from "./hex-layout";

export const HEX_SYNC_ACTIVE_INTERVAL_MS = 20_000;
export const HEX_SYNC_IDLE_THRESHOLD_MS = 5 * 60_000;
export const HEX_SYNC_IDLE_INTERVAL_MS = 120_000;
export const HEX_SYNC_MAX_BACKOFF_MS = 120_000;
export const HEX_SYNC_VISIBILITY_MIN_GAP_MS = 5_000;
export const HEX_REVEAL_ANIMATION_MS = 900;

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
