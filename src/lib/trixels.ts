import { z } from "zod";
import { DEFAULT_TRIXEL_COLOUR, isAllowedHexColour } from "./colours";

export const TRIXEL_DEFINITIONS = [
  { position: "a1", d: "M0 75L0.00962452 45L26 59.9917L0 75Z" },
  { position: "a2", d: "M26 30L25.9904 60L0 45.0083L26 30Z" },
  { position: "a3", d: "M26 60L26.0096 30L52 44.9917L26 60Z" },
  { position: "a4", d: "M52 15L51.9904 45L26 30.0083L52 15Z" },
  { position: "a5", d: "M52 45L52.0096 15L78 29.9917L52 45Z" },
  { position: "a6", d: "M78 0L77.9904 30L52 15.0083L78 0Z" },
  { position: "a7", d: "M78 30L78.0096 0L104 14.9917L78 30Z" },
  { position: "b1", d: "M0 105L0.00962452 75L26 89.9917L0 105Z" },
  { position: "b2", d: "M26 60L25.9904 90L0 75.0083L26 60Z" },
  { position: "b3", d: "M26 90L26.0096 60L52 74.9917L26 90Z" },
  { position: "b4", d: "M52 45L51.9904 75L26 60.0083L52 45Z" },
  { position: "b5", d: "M52 75L52.0096 45L78 59.9917L52 75Z" },
  { position: "b6", d: "M78 30L77.9904 60L52 45.0083L78 30Z" },
  { position: "b7", d: "M78 60L78.0096 30L104 44.9917L78 60Z" },
  { position: "b8", d: "M104 15L103.99 45L78 30.0083L104 15Z" },
  { position: "b9", d: "M104 45L104.01 15L130 29.9917L104 45Z" },
  { position: "c1", d: "M0 135L0.00962452 105L26 119.992L0 135Z" },
  { position: "c2", d: "M26 90L25.9904 120L0 105.008L26 90Z" },
  { position: "c3", d: "M26 120L26.0096 90L52 104.992L26 120Z" },
  { position: "c4", d: "M52 75L51.9904 105L26 90.0083L52 75Z" },
  { position: "c5", d: "M52 105L52.0096 75L78 89.9917L52 105Z" },
  { position: "c6", d: "M78 60L77.9904 90L52 75.0083L78 60Z" },
  { position: "c7", d: "M78 90L78.0096 60L104 74.9917L78 90Z" },
  { position: "c8", d: "M104 45L103.99 75L78 60.0083L104 45Z" },
  { position: "c9", d: "M104 75L104.01 45L130 59.9917L104 75Z" },
  { position: "c10", d: "M130 30L129.99 60L104 45.0083L130 30Z" },
  { position: "c11", d: "M130 60L130.01 30L156 44.9917L130 60Z" },
  { position: "d1", d: "M26 120L25.9904 150L0 135.008L26 120Z" },
  { position: "d2", d: "M52 105L51.9904 135L26 120.008L52 105Z" },
  { position: "d3", d: "M26 150L26.0096 120L52 134.992L26 150Z" },
  { position: "d4", d: "M52 135L52.0096 105L78 119.992L52 135Z" },
  { position: "d5", d: "M78 90L77.9904 120L52 105.008L78 90Z" },
  { position: "d6", d: "M78 120L78.0096 90L104 104.992L78 120Z" },
  { position: "d7", d: "M104 75L103.99 105L78 90.0083L104 75Z" },
  { position: "d8", d: "M104 105L104.01 75L130 89.9917L104 105Z" },
  { position: "d9", d: "M130 60L129.99 90L104 75.0083L130 60Z" },
  { position: "d10", d: "M130 90L130.01 60L156 74.9917L130 90Z" },
  { position: "d11", d: "M156 45L155.99 75L130 60.0083L156 45Z" },
  { position: "e1", d: "M52 135L51.9904 165L26 150.008L52 135Z" },
  { position: "e2", d: "M52 165L52.0096 135L78 149.992L52 165Z" },
  { position: "e3", d: "M78 120L77.9904 150L52 135.008L78 120Z" },
  { position: "e4", d: "M78 150L78.0096 120L104 134.992L78 150Z" },
  { position: "e5", d: "M104 105L103.99 135L78 120.008L104 105Z" },
  { position: "e6", d: "M104 135L104.01 105L130 119.992L104 135Z" },
  { position: "e7", d: "M130 90L129.99 120L104 105.008L130 90Z" },
  { position: "e8", d: "M130 120L130.01 90L156 104.992L130 120Z" },
  { position: "e9", d: "M156 75L155.99 105L130 90.0083L156 75Z" },
  { position: "f1", d: "M78 150L77.9904 180L52 165.008L78 150Z" },
  { position: "f2", d: "M78 180L78.0096 150L104 164.992L78 180Z" },
  { position: "f3", d: "M104 135L103.99 165L78 150.008L104 135Z" },
  { position: "f4", d: "M104 165L104.01 135L130 149.992L104 165Z" },
  { position: "f5", d: "M130 120L129.99 150L104 135.008L130 120Z" },
  { position: "f6", d: "M130 150L130.01 120L156 134.992L130 150Z" },
  { position: "f7", d: "M156 105L155.99 135L130 120.008L156 105Z" },
] as const;

export type TrixelPosition = (typeof TRIXEL_DEFINITIONS)[number]["position"];

export const TRIXEL_POSITIONS: readonly TrixelPosition[] = TRIXEL_DEFINITIONS.map(
  (item) => item.position,
);

const TRIXEL_POSITION_SET: ReadonlySet<string> = new Set(TRIXEL_POSITIONS);

export type TrixelMap = Record<TrixelPosition, string>;

export function isTrixelPosition(value: string): value is TrixelPosition {
  return TRIXEL_POSITION_SET.has(value);
}

export function createDefaultTrixels(
  colour: string = DEFAULT_TRIXEL_COLOUR,
): TrixelMap {
  const normalised = colour.toUpperCase();
  const trixels = {} as TrixelMap;
  for (const position of TRIXEL_POSITIONS) {
    trixels[position] = normalised;
  }
  return trixels;
}

const trixelColourSchema = z
  .string()
  .trim()
  .transform((value) => value.toUpperCase())
  .refine((value) => isAllowedHexColour(value), {
    message: "Colour must be one of the allowed palette hex values",
  });

const trixelShape = {} as Record<TrixelPosition, typeof trixelColourSchema>;
for (const position of TRIXEL_POSITIONS) {
  trixelShape[position] = trixelColourSchema;
}

export const trixelsSchema = z.object(trixelShape).strict() as unknown as z.ZodType<TrixelMap>;

export function countDistinctColours(trixels: TrixelMap): number {
  return new Set(
    TRIXEL_POSITIONS.map((position) => trixels[position].toUpperCase()),
  ).size;
}

export function isPublishingEnabled(trixels: TrixelMap): boolean {
  return countDistinctColours(trixels) >= 3;
}
