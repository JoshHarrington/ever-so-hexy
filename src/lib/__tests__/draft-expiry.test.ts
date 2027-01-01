import { describe, expect, it } from "vitest";
import {
  BOARD_CACHE_REFRESH_THRESHOLD_MS,
  computeDraftExpiresAt,
  EDITED_DRAFT_TTL_MS,
  EDITED_DRAFT_WARNING_MS,
  formatCountdown,
  getDraftTtlMs,
  getDraftWarningWindowMs,
  isDraftExpired,
  shouldRevalidateBoardForExpiryExtension,
  UNTOUCHED_DRAFT_TTL_MS,
  UNTOUCHED_DRAFT_WARNING_MS,
} from "../draft-expiry";

describe("draft-expiry helpers", () => {
  it("uses 10m/3m for untouched drafts and 30m/10m for edited drafts", () => {
    expect(getDraftTtlMs(false)).toBe(UNTOUCHED_DRAFT_TTL_MS);
    expect(getDraftWarningWindowMs(false)).toBe(UNTOUCHED_DRAFT_WARNING_MS);
    expect(getDraftTtlMs(true)).toBe(EDITED_DRAFT_TTL_MS);
    expect(getDraftWarningWindowMs(true)).toBe(EDITED_DRAFT_WARNING_MS);

    const now = new Date("2027-01-01T12:00:00.000Z");
    expect(computeDraftExpiresAt(now, false).toISOString()).toBe(
      "2027-01-01T12:10:00.000Z",
    );
    expect(computeDraftExpiresAt(now, true).toISOString()).toBe(
      "2027-01-01T12:30:00.000Z",
    );
  });

  it("evaluates expiry accurately with optional grace buffer", () => {
    const nowMs = Date.parse("2027-01-01T12:00:00.000Z");

    // Published hexes never expire
    expect(
      isDraftExpired(
        { draft: false, expiresAt: "2027-01-01T11:00:00.000Z" },
        nowMs,
      ),
    ).toBe(false);

    // Legacy/seeded drafts with null expiresAt never expire automatically
    expect(isDraftExpired({ draft: true, expiresAt: null }, nowMs)).toBe(false);
    expect(isDraftExpired({ draft: true }, nowMs)).toBe(false);

    // Future draft is active
    expect(
      isDraftExpired(
        { draft: true, expiresAt: "2027-01-01T12:00:01.000Z" },
        nowMs,
      ),
    ).toBe(false);

    // Past draft is expired without grace, active within grace window
    expect(
      isDraftExpired(
        { draft: true, expiresAt: "2027-01-01T11:59:45.000Z" },
        nowMs,
      ),
    ).toBe(true);
    expect(
      isDraftExpired(
        { draft: true, expiresAt: "2027-01-01T11:59:45.000Z" },
        nowMs,
        30_000,
      ),
    ).toBe(false);
    expect(
      isDraftExpired(
        { draft: true, expiresAt: "2027-01-01T11:59:30.000Z" },
        nowMs,
        30_000,
      ),
    ).toBe(true);
  });

  it("decides when extending a draft should revalidate the public board cache", () => {
    const nowMs = Date.parse("2027-01-01T12:00:00.000Z");

    // Untouched -> touched upgrade always revalidates
    expect(
      shouldRevalidateBoardForExpiryExtension(
        false,
        true,
        new Date(nowMs + 25 * 60 * 1000),
        nowMs,
      ),
    ).toBe(true);

    // Null previous expiry always revalidates
    expect(
      shouldRevalidateBoardForExpiryExtension(true, true, null, nowMs),
    ).toBe(true);

    // Near-expiry extension revalidates
    expect(
      shouldRevalidateBoardForExpiryExtension(
        true,
        true,
        new Date(nowMs + BOARD_CACHE_REFRESH_THRESHOLD_MS),
        nowMs,
      ),
    ).toBe(true);

    // Far-from-expiry extension skips cache bust
    expect(
      shouldRevalidateBoardForExpiryExtension(
        true,
        true,
        new Date(nowMs + BOARD_CACHE_REFRESH_THRESHOLD_MS + 60_000),
        nowMs,
      ),
    ).toBe(false);
  });

  it("formats countdown text cleanly across minutes and seconds", () => {
    expect(formatCountdown(9 * 60 * 1000 + 42 * 1000)).toBe(
      "9 minutes and 42 seconds",
    );
    expect(formatCountdown(61_000)).toBe("1 minute and 1 second");
    expect(formatCountdown(120_000)).toBe("2 minutes and 0 seconds");
    expect(formatCountdown(45_000)).toBe("45 seconds");
    expect(formatCountdown(1_000)).toBe("1 second");
    expect(formatCountdown(250)).toBe("1 second");
    expect(formatCountdown(0)).toBe("0 seconds");
    expect(formatCountdown(-5_000)).toBe("0 seconds");
  });
});
