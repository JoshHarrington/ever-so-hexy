import { NextResponse } from "next/server";
import { assertSameOrigin, buildClearAdminCookieOptions } from "@/lib/session";

export async function POST(request: Request) {
  if (!assertSameOrigin(request)) {
    return NextResponse.json({ error: "Invalid request origin" }, { status: 403 });
  }

  const response = NextResponse.json({ ok: true });
  response.cookies.set(buildClearAdminCookieOptions());
  return response;
}
