import { isDraftExpired } from "./draft-expiry";
import {
  HEX_HEIGHT,
  HEX_WIDTH,
  HEX_WRAPPER_GUTTER,
  LAYER_SIZE_LIMIT,
} from "./constants";
import type { TrixelMap } from "./trixels";

export interface HexRecord {
  id: number;
  order: number;
  draft: boolean;
  touched?: boolean;
  countryCode: string | null;
  trixels: TrixelMap;
  createdAt: Date | string;
  updatedAt: Date | string;
  expiresAt?: Date | string | null;
}

export interface EmptyHexSlot {
  empty: true;
}

export interface MaskedDraftHexSlot {
  empty: false;
  order: number;
  draft: true;
  top: number;
  left: number;
}

export interface VisibleHexSlot {
  empty: false;
  order: number;
  draft: boolean;
  top: number;
  left: number;
  createdAt: string;
  countryCode: string | null;
  trixels: TrixelMap;
  touched?: boolean;
  expiresAt?: string | null;
}

export type PublicHexSlot = EmptyHexSlot | MaskedDraftHexSlot | VisibleHexSlot;

export interface HexWrapperSize {
  width: number;
  height: number;
}

export function splitIntoLayers<T extends { order: number }>(
  hexes: readonly T[],
): Array<Array<T | null>> {
  if (hexes.length === 0) {
    return [];
  }

  let remaining = [...hexes].sort((a, b) => a.order - b.order);
  let layerSize = 1;
  let lastOrderInLayer = 0;
  const layers: Array<Array<T | null>> = [];

  while (remaining.length > 0) {
    lastOrderInLayer += layerSize;
    const firstOrderInLayer = lastOrderInLayer - layerSize + 1;

    if (layerSize < LAYER_SIZE_LIMIT) {
      layerSize += 1;
    }

    const inLayer = remaining.filter((item) => item.order <= lastOrderInLayer);
    remaining = remaining.filter((item) => item.order > lastOrderInLayer);

    if (inLayer.length === 0) {
      continue;
    }

    const byOrder = new Map<number, T>();
    for (const item of inLayer) {
      byOrder.set(item.order, item);
    }

    const slots: Array<T | null> = [];
    let lastFoundOrder = firstOrderInLayer - 1;
    const maxPresentOrder = inLayer[inLayer.length - 1]!.order;

    for (let order = firstOrderInLayer; order <= lastOrderInLayer; order++) {
      const found = byOrder.get(order);
      if (found) {
        slots.push(found);
        lastFoundOrder = order;
      } else if (order < maxPresentOrder || lastOrderInLayer === maxPresentOrder || remaining.length > 0) {
        slots.push(null);
      }
    }

    // Preserve exact length parity for non-empty layers with trailing missing orders
    void lastFoundOrder;
    layers.push(slots);
  }

  return layers.filter((layer) => layer.length > 0);
}

export function getHexSpacing(
  order: number,
  layerIndex: number,
  positionInLayer: number,
): { top: number; left: number } {
  if (order === 1) {
    return {
      top: HEX_WRAPPER_GUTTER,
      left: HEX_WRAPPER_GUTTER,
    };
  }

  return {
    top: positionInLayer * 6 - HEX_WRAPPER_GUTTER,
    left: layerIndex * 7 - positionInLayer * 3.5 + HEX_WRAPPER_GUTTER + 3.5,
  };
}

export function getSizeOfLargestLayer<T>(layers: readonly (readonly T[])[]): number {
  if (layers.length <= 1) {
    return 1;
  }

  let max = 0;
  for (const layer of layers) {
    if (layer.length > max) {
      max = layer.length;
    }
  }
  return max;
}

export function getHexWrapperSize<T>(
  layers: readonly (readonly T[])[],
): HexWrapperSize {
  if (layers.length === 0) {
    return {
      width: HEX_WRAPPER_GUTTER * 2 + HEX_WIDTH,
      height: HEX_WRAPPER_GUTTER * 2 + HEX_HEIGHT,
    };
  }

  return {
    width: (layers.length - 1) * 7 + HEX_WRAPPER_GUTTER * 2 + HEX_WIDTH,
    height:
      (getSizeOfLargestLayer(layers) - 1) * 6 +
      HEX_WRAPPER_GUTTER * 2 +
      HEX_HEIGHT,
  };
}

export function buildPublicHexLayers(
  hexes: readonly HexRecord[],
  currentDraftHexId?: number | null,
  nowMs = Date.now(),
): {
  layers: PublicHexSlot[][];
  wrapperSize: HexWrapperSize;
  currentDraftHex: VisibleHexSlot | null;
} {
  const visibleHexes = hexes.filter(
    (hex) =>
      !hex.draft ||
      (currentDraftHexId != null && hex.id === currentDraftHexId) ||
      !isDraftExpired(hex, nowMs),
  );
  const rawLayers = splitIntoLayers(visibleHexes);
  let currentDraftHex: VisibleHexSlot | null = null;

  const layers: PublicHexSlot[][] = rawLayers.map((layer, layerIndex) =>
    layer.map((hex, indexInLayer) => {
      if (!hex) {
        return { empty: true };
      }

      const { top, left } = getHexSpacing(hex.order, layerIndex, indexInLayer + 1);
      const isOwnedDraft =
        currentDraftHexId != null && hex.draft && hex.id === currentDraftHexId;

      if (hex.draft && !isOwnedDraft) {
        return {
          empty: false,
          order: hex.order,
          draft: true,
          top,
          left,
        };
      }

      const visible: VisibleHexSlot = {
        empty: false,
        order: hex.order,
        draft: hex.draft,
        top,
        left,
        createdAt:
          hex.createdAt instanceof Date
            ? hex.createdAt.toISOString()
            : hex.createdAt,
        countryCode: hex.countryCode,
        trixels: hex.trixels,
        ...(isOwnedDraft
          ? {
              touched: Boolean(hex.touched),
              expiresAt:
                hex.expiresAt instanceof Date
                  ? hex.expiresAt.toISOString()
                  : (hex.expiresAt ?? null),
            }
          : {}),
      };

      if (isOwnedDraft) {
        currentDraftHex = visible;
      }

      return visible;
    }),
  );

  return {
    layers,
    wrapperSize: getHexWrapperSize(rawLayers),
    currentDraftHex,
  };
}
