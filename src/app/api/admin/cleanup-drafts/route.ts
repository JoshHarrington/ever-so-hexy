import { metric } from "@vercel/functions";
import { revalidateTag } from "next/cache";
import { NextResponse } from "next/server";
import { deleteStaleDrafts, HEXES_CACHE_TAG } from "@/lib/hex-repository";
import { assertSameOrigin, isAdminAuthenticated } from "@/lib/session";

export async function POST(request: Request) {
  if (!assertSameOrigin(request)) {
    return NextResponse.json({ error: "Invalid request origin" }, { status: 403 });
  }

  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const deletedCount = await deleteStaleDrafts(24);
    if (deletedCount > 0) {
      revalidateTag(HEXES_CACHE_TAG, { expire: 0 });
    }
    metric("hexy.drafts.cleaned", deletedCount, { source: "admin" });
    return NextResponse.json({ deletedCount });
  } catch (error) {
    console.error("[api/admin/cleanup-drafts] POST failed:", error);
    return NextResponse.json(
      { error: "Failed to clean up stale drafts" },
      { status: 500 },
    );
  }
}
