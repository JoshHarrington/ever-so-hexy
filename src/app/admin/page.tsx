import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AdminDashboard } from "@/components/AdminDashboard";
import { isDraftExpired } from "@/lib/draft-expiry";
import { getAllHexesForAdmin } from "@/lib/hex-repository";
import { isAdminAuthenticated } from "@/lib/session";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Ever So Hexy | Admin",
};

async function loadSerializedAdminHexes() {
  const hexes = await getAllHexesForAdmin();
  const nowMs = Date.now();

  return hexes.map((hex) => ({
    id: hex.id,
    order: hex.order,
    draft: hex.draft,
    expired: isDraftExpired(hex, nowMs),
    countryCode: hex.countryCode,
    trixels: hex.trixels,
    createdAt:
      hex.createdAt instanceof Date ? hex.createdAt.toISOString() : hex.createdAt,
    updatedAt:
      hex.updatedAt instanceof Date ? hex.updatedAt.toISOString() : hex.updatedAt,
    expiresAt:
      hex.expiresAt instanceof Date
        ? hex.expiresAt.toISOString()
        : (hex.expiresAt ?? null),
  }));
}

export default async function AdminPage() {
  const authenticated = await isAdminAuthenticated();
  if (!authenticated) {
    redirect("/admin/login");
  }

  const serialized = await loadSerializedAdminHexes();
  return <AdminDashboard hexes={serialized} />;
}
