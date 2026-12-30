import { sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/db";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "no-store" };

export async function GET() {
  try {
    await getDb().execute(sql`SELECT 1`);
    return NextResponse.json(
      { status: "ok", database: "ok" },
      { status: 200, headers: NO_STORE_HEADERS },
    );
  } catch (error) {
    console.error("[api/health] Database health check failed:", error);
    return NextResponse.json(
      { status: "error", database: "unreachable" },
      { status: 503, headers: NO_STORE_HEADERS },
    );
  }
}
