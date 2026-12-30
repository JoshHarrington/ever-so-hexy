import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";

export const DRAFT_COOKIE_NAME = "hexy_draft_session";
export const ADMIN_COOKIE_NAME = "hexy_admin_session";

const DRAFT_MAX_AGE_SECONDS = 60 * 60 * 24 * 7; // 7 days
const ADMIN_MAX_AGE_SECONDS = 60 * 60 * 12; // 12 hours
const DEV_FALLBACK_SECRET = "dev-only-insecure-hexy-session-secret-change-in-production";

let warnedDevSecret = false;

interface SignedPayload {
  exp: number;
}

interface DraftTokenPayload extends SignedPayload {
  kind: "draft";
  hexId: number;
}

interface AdminTokenPayload extends SignedPayload {
  kind: "admin";
  username: string;
}

export function getSessionSecret(): string {
  const secret = process.env.SESSION_SECRET;
  if (secret && secret.length >= 32) {
    return secret;
  }

  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "SESSION_SECRET environment variable must be set and at least 32 characters long in production.",
    );
  }

  if (!warnedDevSecret) {
    warnedDevSecret = true;
    console.warn(
      "[session] Using dev-only fallback SESSION_SECRET. Set a 32+ char SESSION_SECRET in .env.local.",
    );
  }

  return secret && secret.length > 0 ? secret : DEV_FALLBACK_SECRET;
}

function sha256(value: string): Buffer {
  return createHash("sha256").update(value).digest();
}

function computeSignature(encodedPayload: string, secret: string): Buffer {
  return createHmac("sha256", secret).update(encodedPayload).digest();
}

export function signToken<T extends Record<string, unknown>>(
  payload: T,
  maxAgeSeconds: number,
): string {
  const exp = Math.floor(Date.now() / 1000) + maxAgeSeconds;
  const encodedPayload = Buffer.from(
    JSON.stringify({ ...payload, exp }),
    "utf8",
  ).toString("base64url");
  const signature = computeSignature(encodedPayload, getSessionSecret()).toString(
    "base64url",
  );
  return `${encodedPayload}.${signature}`;
}

export function verifyToken<T extends SignedPayload>(token: string): T | null {
  if (!token) return null;

  const parts = token.split(".");
  if (parts.length !== 2) return null;

  const [encodedPayload, encodedSignature] = parts;
  if (!encodedPayload || !encodedSignature) return null;

  let actualSig: Buffer;
  try {
    actualSig = Buffer.from(encodedSignature, "base64url");
  } catch {
    return null;
  }

  const expectedSig = computeSignature(encodedPayload, getSessionSecret());
  if (actualSig.length !== expectedSig.length) {
    return null;
  }

  if (!timingSafeEqual(actualSig, expectedSig)) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(encodedPayload, "base64url").toString("utf8"),
    ) as T;

    if (typeof parsed.exp !== "number" || parsed.exp <= Math.floor(Date.now() / 1000)) {
      return null;
    }

    return parsed;
  } catch {
    return null;
  }
}

export function createDraftSessionToken(hexId: number): string {
  return signToken(
    { kind: "draft", hexId } satisfies Omit<DraftTokenPayload, "exp">,
    DRAFT_MAX_AGE_SECONDS,
  );
}

export function createAdminSessionToken(username: string): string {
  return signToken(
    { kind: "admin", username } satisfies Omit<AdminTokenPayload, "exp">,
    ADMIN_MAX_AGE_SECONDS,
  );
}

function isSecureCookie(): boolean {
  return process.env.NODE_ENV === "production";
}

export function buildDraftCookieOptions(token: string) {
  return {
    name: DRAFT_COOKIE_NAME,
    value: token,
    httpOnly: true,
    sameSite: "lax" as const,
    secure: isSecureCookie(),
    path: "/",
    maxAge: DRAFT_MAX_AGE_SECONDS,
  };
}

export function buildClearDraftCookieOptions() {
  return {
    name: DRAFT_COOKIE_NAME,
    value: "",
    httpOnly: true,
    sameSite: "lax" as const,
    secure: isSecureCookie(),
    path: "/",
    maxAge: 0,
  };
}

export function buildAdminCookieOptions(token: string) {
  return {
    name: ADMIN_COOKIE_NAME,
    value: token,
    httpOnly: true,
    sameSite: "lax" as const,
    secure: isSecureCookie(),
    path: "/",
    maxAge: ADMIN_MAX_AGE_SECONDS,
  };
}

export function buildClearAdminCookieOptions() {
  return {
    name: ADMIN_COOKIE_NAME,
    value: "",
    httpOnly: true,
    sameSite: "lax" as const,
    secure: isSecureCookie(),
    path: "/",
    maxAge: 0,
  };
}

export async function getDraftHexIdFromCookies(): Promise<number | null> {
  const cookieStore = await cookies();
  const raw = cookieStore.get(DRAFT_COOKIE_NAME)?.value;
  if (!raw) return null;

  const payload = verifyToken<DraftTokenPayload>(raw);
  if (!payload || payload.kind !== "draft") return null;
  if (!Number.isInteger(payload.hexId) || payload.hexId <= 0) return null;

  return payload.hexId;
}

export async function isAdminAuthenticated(): Promise<boolean> {
  const cookieStore = await cookies();
  const raw = cookieStore.get(ADMIN_COOKIE_NAME)?.value;
  if (!raw) return false;

  const payload = verifyToken<AdminTokenPayload>(raw);
  return Boolean(payload && payload.kind === "admin" && payload.username);
}

export type AdminCredentialResult =
  | { ok: true; username: string }
  | { ok: false; misconfigured: boolean };

export function verifyAdminCredentials(
  username: string,
  password: string,
): AdminCredentialResult {
  const expectedUsername = process.env.ADMIN_USERNAME;
  const expectedPassword = process.env.ADMIN_PASSWORD;

  if (!expectedUsername || !expectedPassword) {
    return { ok: false, misconfigured: true };
  }

  const userMatch = timingSafeEqual(sha256(username), sha256(expectedUsername));
  const passMatch = timingSafeEqual(sha256(password), sha256(expectedPassword));

  if (userMatch && passMatch) {
    return { ok: true, username: expectedUsername };
  }

  return { ok: false, misconfigured: false };
}

export function assertSameOrigin(request: Request): boolean {
  const host =
    request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  if (!host) {
    return false;
  }

  const expectedHost = host.split(",")[0]?.trim().toLowerCase();
  const origin = request.headers.get("origin");
  if (origin) {
    try {
      return new URL(origin).host.toLowerCase() === expectedHost;
    } catch {
      return false;
    }
  }

  const referer = request.headers.get("referer");
  if (referer) {
    try {
      return new URL(referer).host.toLowerCase() === expectedHost;
    } catch {
      return false;
    }
  }

  // Non-browser clients without Origin/Referer cannot be CSRF vectors using browser cookies
  // unless sending cookies from a cross-site context (where browsers attach Origin/Sec-Fetch-Site).
  const fetchSite = request.headers.get("sec-fetch-site");
  if (fetchSite && fetchSite !== "same-origin" && fetchSite !== "none") {
    return false;
  }

  return true;
}
