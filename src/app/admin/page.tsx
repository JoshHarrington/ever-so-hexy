import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AdminDashboard } from "@/components/AdminDashboard";
import { getAllHexesForAdmin } from "@/lib/hex-repository";
import { isAdminAuthenticated } from "@/lib/session";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Ever So Hexy | Admin",
};

export default async function AdminPage() {
  const authenticated = await isAdminAuthenticated();
  if (!authenticated) {
    redirect("/admin/login");
  }

  const hexes = await getAllHexesForAdmin();
  const serialized = hexes.map((hex) => ({
    id: hex.id,
    order: hex.order,
    draft: hex.draft,
    countryCode: hex.countryCode,
    trixels: hex.trixels,
    createdAt:
      hex.createdAt instanceof Date ? hex.createdAt.toISOString() : hex.createdAt,
    updatedAt:
      hex.updatedAt instanceof Date ? hex.updatedAt.toISOString() : hex.updatedAt,
  }));

  return <AdminDashboard hexes={serialized} />;
}
