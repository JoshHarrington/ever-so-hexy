export const WHEEL_ZOOM_SENSITIVITY = 0.001;
export const PINCH_ZOOM_SENSITIVITY = 0.005;
export const MAX_ZOOM_EXPONENT_PER_EVENT = 0.15;
export const LINE_DELTA_PX = 32;
export const PAGE_DELTA_PX = 400;

const DOM_DELTA_LINE = 1;
const DOM_DELTA_PAGE = 2;
const MIN_SCALE_CHANGE = 1e-6;

export interface WheelDeltaInput {
  deltaX: number;
  deltaY: number;
  deltaMode: number;
  shiftKey: boolean;
}

export interface ComputeWheelZoomParams {
  currentScale: number;
  cursorOffset: { x: number; y: number };
  delta: number;
  ctrlKey: boolean;
  minScale: number;
  maxScale: number;
}

export interface WheelZoomTarget {
  scale: number;
  focal: { x: number; y: number };
}

export function normalizeWheelDelta(event: WheelDeltaInput): number {
  const raw =
    event.deltaY === 0 && event.shiftKey && event.deltaX !== 0
      ? event.deltaX
      : event.deltaY;

  if (raw === 0) {
    return 0;
  }

  if (event.deltaMode === DOM_DELTA_LINE) {
    return raw * LINE_DELTA_PX;
  }

  if (event.deltaMode === DOM_DELTA_PAGE) {
    return raw * PAGE_DELTA_PX;
  }

  return raw;
}

export function computeWheelZoomTarget({
  currentScale,
  cursorOffset,
  delta,
  ctrlKey,
  minScale,
  maxScale,
}: ComputeWheelZoomParams): WheelZoomTarget | null {
  if (delta === 0) {
    return null;
  }

  const sensitivity = ctrlKey ? PINCH_ZOOM_SENSITIVITY : WHEEL_ZOOM_SENSITIVITY;
  const rawExponent = -delta * sensitivity;
  const exponent = Math.max(
    -MAX_ZOOM_EXPONENT_PER_EVENT,
    Math.min(MAX_ZOOM_EXPONENT_PER_EVENT, rawExponent),
  );

  const unclampedScale = currentScale * Math.exp(exponent);
  const scale = Math.min(maxScale, Math.max(minScale, unclampedScale));

  if (Math.abs(scale - currentScale) < MIN_SCALE_CHANGE) {
    return null;
  }

  // Exact focal point for transform-origin: 0 0 in @panzoom/panzoom:
  // toX = (focal.x / toScale - focal.x / scale + x * toScale) / toScale
  //     = cursorOffset.x / toScale - cursorOffset.x / scale + x
  const focal = {
    x: cursorOffset.x * scale,
    y: cursorOffset.y * scale,
  };

  return { scale, focal };
}
