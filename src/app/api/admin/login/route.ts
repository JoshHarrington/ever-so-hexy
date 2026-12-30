import { metric } from "@vercel/functions";
import { NextResponse } from "next/server";
import { z } from "zod";
import {
  checkRateLimit,
  getClientRateLimitKey,
  recordRateLimitHit,
} from "@/lib/rate-limit";
import {
  assertSameOrigin,
  buildAdminCookieOptions,
  createAdminSessionToken,
  verifyAdminCredentials,
} from "@/lib/session";

const loginSchema = z.object({
  username: z.string().min(1).max(200),
  password: z.string().min(1).max(200),
});

const LOGIN_LIMIT = 5;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;

export async function POST(request: Request) {
  if (!assertSameOrigin(request)) {
    return NextResponse.json({ error: "Invalid request origin" }, { status: 403 });
  }

  const rateKey = getClientRateLimitKey(request);
  const rate = checkRateLimit("admin_login", rateKey, LOGIN_LIMIT, LOGIN_WINDOW_MS);
  if (!rate.allowed) {
    metric("hexy.admin.login", 1, { outcome: "rate_limited" });
    return NextResponse.json(
      { error: "Too many failed login attempts. Try again later." },
      {
        status: 429,
        headers: { "Retry-After": String(rate.retryAfterSeconds) },
      },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Username and password are required." },
      { status: 400 },
    );
  }

  const verification = verifyAdminCredentials(
    parsed.data.username,
    parsed.data.password,
  );

  if (!verification.ok) {
    if (verification.misconfigured) {
      metric("hexy.admin.login", 1, { outcome: "misconfigured" });
      return NextResponse.json(
        { error: "Admin credentials are not configured on the server." },
        { status: 503 },
      );
    }

    recordRateLimitHit("admin_login", rateKey, LOGIN_WINDOW_MS);
    metric("hexy.admin.login", 1, { outcome: "invalid" });
    return NextResponse.json(
      { error: "Invalid username or password." },
      { status: 401 },
    );
  }

  metric("hexy.admin.login", 1, { outcome: "success" });
  const response = NextResponse.json({ ok: true });
  response.cookies.set(
    buildAdminCookieOptions(createAdminSessionToken(verification.username)),
  );
  return response;
}
