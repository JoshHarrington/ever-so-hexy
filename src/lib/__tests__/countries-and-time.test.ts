import { describe, expect, it } from "vitest";
import { getCountryDisplay } from "../countries";
import { getCountryCodeFromHeaders } from "../geo";
import { formatRelativeTime } from "../time";

describe("countries", () => {
  it("resolves known ISO country codes to name and flag emoji", () => {
    expect(getCountryDisplay("GB")).toEqual({
      name: "United Kingdom",
      emoji: "🇬🇧",
    });
    expect(getCountryDisplay("dk")).toEqual({
      name: "Denmark",
      emoji: "🇩🇰",
    });
  });

  it("returns null safely for invalid or unknown country codes", () => {
    expect(getCountryDisplay(null)).toBeNull();
    expect(getCountryDisplay("")).toBeNull();
    expect(getCountryDisplay("XX")).toBeNull();
    expect(getCountryDisplay("123")).toBeNull();
  });
});

describe("geo", () => {
  it("reads x-vercel-ip-country header", () => {
    const headers = new Headers({ "x-vercel-ip-country": "br" });
    expect(getCountryCodeFromHeaders(headers)).toBe("BR");
  });

  it("falls back to GB outside production when header is missing", () => {
    expect(getCountryCodeFromHeaders(new Headers())).toBe("GB");
  });
});

describe("formatRelativeTime", () => {
  const now = new Date("2026-12-30T12:00:00.000Z");

  it("formats recent timestamps as 'a few seconds ago'", () => {
    expect(formatRelativeTime("2026-12-30T11:59:45.000Z", now)).toBe(
      "a few seconds ago",
    );
  });

  it("formats older timestamps with Intl.RelativeTimeFormat", () => {
    expect(formatRelativeTime("2026-12-30T11:55:00.000Z", now)).toBe(
      "5 minutes ago",
    );
    expect(formatRelativeTime("2026-12-28T12:00:00.000Z", now)).toBe(
      "2 days ago",
    );
  });

  it("returns empty string for invalid dates", () => {
    expect(formatRelativeTime("not-a-date", now)).toBe("");
  });
});
