export const DEFAULT_TRIXEL_COLOUR = "#FFFFFF";

export interface PaletteColour {
  readonly name: string;
  readonly label: string;
  readonly hex: string;
}

export const PALETTE_COLOURS: readonly PaletteColour[] = [
  { name: "red-400", label: "Rose 400", hex: "#FB7185" },
  { name: "red-600", label: "Rose 600", hex: "#E11D48" },
  { name: "red-700", label: "Rose 700", hex: "#BE123C" },
  { name: "yellow-200", label: "Yellow 200", hex: "#FDE68A" },
  { name: "yellow-300", label: "Yellow 300", hex: "#FCD34D" },
  { name: "yellow-400", label: "Yellow 400", hex: "#FBBF24" },
  { name: "green-400", label: "Emerald 400", hex: "#34D399" },
  { name: "green-500", label: "Emerald 500", hex: "#10B981" },
  { name: "green-600", label: "Emerald 600", hex: "#059669" },
  { name: "blue-400", label: "Blue 400", hex: "#60A5FA" },
  { name: "blue-500", label: "Blue 500", hex: "#3B82F6" },
  { name: "blue-600", label: "Blue 600", hex: "#2563EB" },
  { name: "purple-400", label: "Purple 400", hex: "#C084FC" },
  { name: "purple-500", label: "Purple 500", hex: "#A855F7" },
  { name: "purple-600", label: "Purple 600", hex: "#9333EA" },
  { name: "slate-400", label: "Slate 400", hex: "#94A3B8" },
  { name: "slate-500", label: "Slate 500", hex: "#64748B" },
  { name: "slate-600", label: "Slate 600", hex: "#475569" },
  { name: "white", label: "White", hex: "#FFFFFF" },
  { name: "gray-100", label: "Gray 100", hex: "#F3F4F6" },
  { name: "gray-200", label: "Gray 200", hex: "#E5E7EB" },
] as const;

export const PALETTE_HEX_SET: ReadonlySet<string> = new Set(
  PALETTE_COLOURS.map((colour) => colour.hex),
);

export function isAllowedHexColour(value: string): boolean {
  return PALETTE_HEX_SET.has(value.toUpperCase());
}
