export interface Point {
  x: number;
  y: number;
}

export interface CanvasTransform {
  scale: number;
  x: number;
  y: number;
}

export interface PinchAnchor {
  startScale: number;
  startDistance: number;
  anchorLocal: Point;
}

export interface CreatePinchAnchorParams {
  pointerA: Point;
  pointerB: Point;
  origin: Point;
  transform: CanvasTransform;
}

export interface ComputePinchTransformParams {
  anchor: PinchAnchor;
  pointerA: Point;
  pointerB: Point;
  origin: Point;
  minScale: number;
  maxScale: number;
}

const MIN_PINCH_DISTANCE = 1;

export function getMidpoint(a: Point, b: Point): Point {
  return {
    x: (a.x + b.x) / 2,
    y: (a.y + b.y) / 2,
  };
}

export function getDistance(a: Point, b: Point): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

export function createPinchAnchor({
  pointerA,
  pointerB,
  origin,
  transform,
}: CreatePinchAnchorParams): PinchAnchor | null {
  const startDistance = getDistance(pointerA, pointerB);
  if (startDistance < MIN_PINCH_DISTANCE) {
    return null;
  }

  const midpoint = getMidpoint(pointerA, pointerB);
  const midOffsetX = midpoint.x - origin.x;
  const midOffsetY = midpoint.y - origin.y;

  // Under transform-origin: 0 0 and CSS transform: scale(s) translate(x, y),
  // screenOffset = s * (local + x)  =>  local = screenOffset / s - x
  return {
    startScale: transform.scale,
    startDistance,
    anchorLocal: {
      x: midOffsetX / transform.scale - transform.x,
      y: midOffsetY / transform.scale - transform.y,
    },
  };
}

export function computePinchTransform({
  anchor,
  pointerA,
  pointerB,
  origin,
  minScale,
  maxScale,
}: ComputePinchTransformParams): CanvasTransform {
  const currentDistance = getDistance(pointerA, pointerB);
  const rawScale =
    currentDistance > 0
      ? anchor.startScale * (currentDistance / anchor.startDistance)
      : anchor.startScale;
  const scale = Math.min(maxScale, Math.max(minScale, rawScale));

  const midpoint = getMidpoint(pointerA, pointerB);
  const midOffsetX = midpoint.x - origin.x;
  const midOffsetY = midpoint.y - origin.y;

  return {
    scale,
    x: midOffsetX / scale - anchor.anchorLocal.x,
    y: midOffsetY / scale - anchor.anchorLocal.y,
  };
}
