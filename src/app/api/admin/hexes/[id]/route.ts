import { metric } from "@vercel/functions";
import { revalidateTag } from "next/cache";
import { NextResponse } from "next/server";
import { deleteHexById, HEXES_CACHE_TAG } from "@/lib/hex-repository";
import { assertSameOrigin, isAdminAuthenticated } from "@/lib/session";

function parseIdParam(raw: string): number | null {
  if (!/^\d+$/.test(raw)) return null;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isSafeInteger(parsed) || parsed <= 0) return null;
  return parsed;
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  if (!assertSameOrigin(request)) {
    return NextResponse.json({ error: "Invalid request origin" }, { status: 403 });
  }

  if (!(await isAdminAuthenticated())) {
    metric("hexy.admin.hex_deleted", 1, { outcome: "unauthorized" });
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id: idParam } = await context.params;
  const id = parseIdParam(idParam);
  if (!id) {
    return NextResponse.json({ error: "Invalid hexagon ID" }, { status: 400 });
  }

  try {
    const deleted = await deleteHexById(id);
    if (!deleted) {
      metric("hexy.admin.hex_deleted", 1, { outcome: "not_found" });
      return NextResponse.json({ error: "Hexagon not found" }, { status: 404 });
    }

    revalidateTag(HEXES_CACHE_TAG, { expire: 0 });
    metric("hexy.admin.hex_deleted", 1, { outcome: "success" });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("[api/admin/hexes/[id]] DELETE failed:", error);
    metric("hexy.admin.hex_deleted", 1, { outcome: "error" });
    return NextResponse.json(
      { error: "Failed to delete hexagon" },
      { status: 500 },
    );
  }
}
