export const UNTOUCHED_DRAFT_TTL_MS = 10 * 60 * 1000;
export const UNTOUCHED_DRAFT_WARNING_MS = 3 * 60 * 1000;

export const EDITED_DRAFT_TTL_MS = 30 * 60 * 1000;
export const EDITED_DRAFT_WARNING_MS = 10 * 60 * 1000;

export const REFOCUS_GRACE_FLOOR_MS = 2 * 60 * 1000;

export const ACTIVE_KEEPALIVE_INTERVAL_MS = 5 * 60 * 1000;
export const ACTIVE_RECENT_WINDOW_MS = 60 * 1000;

export const SERVER_EXPIRY_GRACE_BUFFER_MS = 30 * 1000;
export const BOARD_CACHE_REFRESH_BUCKET_MS = 5 * 60 * 1000;

export type KeepAliveReason = "activity" | "continue" | "refocus_grace";

export function getDraftTtlMs(touched: boolean): number {
  return touched ? EDITED_DRAFT_TTL_MS : UNTOUCHED_DRAFT_TTL_MS;
}

export function getDraftWarningWindowMs(touched: boolean): number {
  return touched ? EDITED_DRAFT_WARNING_MS : UNTOUCHED_DRAFT_WARNING_MS;
}

export function computeDraftExpiresAt(now: Date, touched: boolean): Date {
  return new Date(now.getTime() + getDraftTtlMs(touched));
}

export function parseTimestampMs(
  value: Date | string | null | undefined,
): number | null {
  if (value == null) return null;
  const ms = value instanceof Date ? value.getTime() : Date.parse(value);
  return Number.isFinite(ms) ? ms : null;
}

export function isDraftExpired(
  hex: { draft: boolean; expiresAt?: Date | string | null },
  nowMs = Date.now(),
  graceMs = 0,
): boolean {
  if (!hex.draft) return false;
  const expiresMs = parseTimestampMs(hex.expiresAt);
  if (expiresMs === null) return false;
  return expiresMs + graceMs <= nowMs;
}

export function shouldRevalidateBoardForExpiryExtension(
  previousTouched: boolean,
  nextTouched: boolean,
  previousExpiresAt: Date | string | null | undefined,
  nextExpiresAt: Date | string | null | undefined,
  options?: { alwaysRevalidateOnAdvance?: boolean },
): boolean {
  if (previousTouched !== nextTouched) return true;
  const prevMs = parseTimestampMs(previousExpiresAt);
  const nextMs = parseTimestampMs(nextExpiresAt);
  if (prevMs === null || nextMs === null) return true;
  if (nextMs <= prevMs) return false;
  if (options?.alwaysRevalidateOnAdvance) return true;
  return (
    Math.floor(prevMs / BOARD_CACHE_REFRESH_BUCKET_MS) !==
    Math.floor(nextMs / BOARD_CACHE_REFRESH_BUCKET_MS)
  );
}

export function formatCountdown(remainingMs: number): string {
  const totalSeconds = Math.max(0, Math.ceil(remainingMs / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  const secondLabel = seconds === 1 ? "second" : "seconds";

  if (minutes <= 0) {
    return `${seconds} ${secondLabel}`;
  }

  const minuteLabel = minutes === 1 ? "minute" : "minutes";
  return `${minutes} ${minuteLabel} and ${seconds} ${secondLabel}`;
}
