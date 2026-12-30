import { describe, expect, it } from "vitest";
import { PALETTE_COLOURS } from "../colours";
import {
  TRIXEL_DEFINITIONS,
  TRIXEL_POSITIONS,
  countDistinctColours,
  createDefaultTrixels,
  isPublishingEnabled,
  trixelsSchema,
} from "../trixels";

describe("trixels", () => {
  it("defines all 54 unique trixel positions", () => {
    expect(TRIXEL_DEFINITIONS).toHaveLength(54);
    expect(new Set(TRIXEL_POSITIONS).size).toBe(54);
  });

  it("exposes all 21 palette colours", () => {
    expect(PALETTE_COLOURS).toHaveLength(21);
  });

  it("normalises valid lowercase hex colours", () => {
    const trixels = createDefaultTrixels("#ffffff");
    trixels.a1 = "#fb7185";

    const parsed = trixelsSchema.parse(trixels);
    expect(parsed.a1).toBe("#FB7185");
    expect(parsed.a2).toBe("#FFFFFF");
  });

  it("rejects non-palette strings, named colours like 'white', and SVG injections", () => {
    const invalidNamed = createDefaultTrixels();
    invalidNamed.a1 = "white";
    expect(trixelsSchema.safeParse(invalidNamed).success).toBe(false);

    const invalidInjection = createDefaultTrixels();
    invalidInjection.a1 = "url(https://evil.example/payload)";
    expect(trixelsSchema.safeParse(invalidInjection).success).toBe(false);

    const invalidArbitraryHex = createDefaultTrixels();
    invalidArbitraryHex.a1 = "#123456";
    expect(trixelsSchema.safeParse(invalidArbitraryHex).success).toBe(false);
  });

  it("requires at least 3 distinct colours to enable publishing", () => {
    const trixels = createDefaultTrixels("#FFFFFF");
    expect(countDistinctColours(trixels)).toBe(1);
    expect(isPublishingEnabled(trixels)).toBe(false);

    trixels.a1 = "#FB7185";
    expect(countDistinctColours(trixels)).toBe(2);
    expect(isPublishingEnabled(trixels)).toBe(false);

    trixels.a2 = "#10B981";
    expect(countDistinctColours(trixels)).toBe(3);
    expect(isPublishingEnabled(trixels)).toBe(true);
  });
});
