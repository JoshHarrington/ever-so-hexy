const regionNames = new Intl.DisplayNames(["en"], { type: "region" });
const ISO_ALPHA_2 = /^[A-Z]{2}$/;
const REGIONAL_INDICATOR_OFFSET = 0x1f1e6 - 65;

export interface CountryDisplay {
  name: string;
  emoji: string;
}

export function countryCodeToEmoji(code: string): string {
  const first = code.charCodeAt(0) + REGIONAL_INDICATOR_OFFSET;
  const second = code.charCodeAt(1) + REGIONAL_INDICATOR_OFFSET;
  return String.fromCodePoint(first, second);
}

export function getCountryDisplay(
  code: string | null | undefined,
): CountryDisplay | null {
  if (!code) return null;

  const normalised = code.trim().toUpperCase();
  if (!ISO_ALPHA_2.test(normalised) || normalised === "XX" || normalised === "T1") {
    return null;
  }

  try {
    const name = regionNames.of(normalised);
    if (!name || name === normalised) {
      return null;
    }

    return {
      name,
      emoji: countryCodeToEmoji(normalised),
    };
  } catch {
    return null;
  }
}
