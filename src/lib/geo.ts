const ISO_ALPHA_2 = /^[A-Z]{2}$/;
const UNKNOWN_CODES = new Set(["XX", "T1"]);

export function getCountryCodeFromHeaders(headers: Headers): string | null {
  const raw =
    headers.get("x-vercel-ip-country") ?? headers.get("cf-ipcountry") ?? null;

  if (raw) {
    const normalised = raw.trim().toUpperCase();
    if (ISO_ALPHA_2.test(normalised) && !UNKNOWN_CODES.has(normalised)) {
      return normalised;
    }
  }

  if (process.env.NODE_ENV !== "production") {
    return "GB";
  }

  return null;
}
