"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { getCountryDisplay } from "@/lib/countries";
import { formatRelativeTime } from "@/lib/time";
import type { TrixelMap } from "@/lib/trixels";
import { Trixels } from "./Trixels";

export interface AdminHexItem {
  id: number;
  order: number;
  draft: boolean;
  expired?: boolean;
  countryCode: string | null;
  trixels: TrixelMap;
  createdAt: string;
  updatedAt: string;
  expiresAt?: string | null;
}

interface AdminDashboardProps {
  hexes: AdminHexItem[];
}

export function AdminDashboard({ hexes: initialHexes }: AdminDashboardProps) {
  const router = useRouter();
  const [items, setItems] = useState(initialHexes);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [cleaning, setCleaning] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const publishedCount = items.filter((item) => !item.draft).length;
  const draftCount = items.length - publishedCount;

  const handleDelete = async (id: number, order: number) => {
    if (!window.confirm(`Delete hexagon #${order}? This cannot be undone.`)) {
      return;
    }

    setBusyId(id);
    setErrorMessage(null);
    setStatusMessage(null);

    try {
      const response = await fetch(`/api/admin/hexes/${id}`, {
        method: "DELETE",
        headers: { Accept: "application/json" },
      });

      if (!response.ok) {
        const data = (await response.json().catch(() => ({}))) as {
          error?: string;
        };
        throw new Error(data.error ?? "Failed to delete hexagon.");
      }

      setItems((prev) => prev.filter((item) => item.id !== id));
      setStatusMessage(`Deleted hexagon #${order}.`);
      router.refresh();
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : "Failed to delete hexagon.",
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleCleanupDrafts = async () => {
    setCleaning(true);
    setErrorMessage(null);
    setStatusMessage(null);

    try {
      const response = await fetch("/api/admin/cleanup-drafts", {
        method: "POST",
        headers: { Accept: "application/json" },
      });

      const data = (await response.json().catch(() => ({}))) as {
        deletedCount?: number;
        error?: string;
      };

      if (!response.ok) {
        throw new Error(data.error ?? "Failed to clean up drafts.");
      }

      setStatusMessage(
        `Cleaned up ${data.deletedCount ?? 0} stale draft hexagon(s).`,
      );
      router.refresh();
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : "Failed to clean up drafts.",
      );
    } finally {
      setCleaning(false);
    }
  };

  const handleLogout = async () => {
    await fetch("/api/admin/logout", { method: "POST" });
    router.push("/admin/login");
    router.refresh();
  };

  return (
    <main className="mx-auto max-w-5xl p-6 sm:p-10">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-slate-900">All hexes</h1>
          <p className="text-sm text-slate-500">
            {publishedCount} published · {draftCount} drafts
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Link
            href="/"
            className="rounded-full border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            View canvas
          </Link>
          <button
            type="button"
            disabled={cleaning}
            onClick={handleCleanupDrafts}
            className="cursor-pointer rounded-full bg-slate-700 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
          >
            {cleaning ? "Cleaning…" : "Clean expired drafts"}
          </button>
          <button
            type="button"
            onClick={handleLogout}
            className="cursor-pointer rounded-full border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            Sign out
          </button>
        </div>
      </div>

      {statusMessage ? (
        <div
          role="status"
          className="mb-4 rounded-xl bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800"
        >
          {statusMessage}
        </div>
      ) : null}

      {errorMessage ? (
        <div
          role="alert"
          className="mb-4 rounded-xl bg-rose-50 px-4 py-3 text-sm font-medium text-rose-800"
        >
          {errorMessage}
        </div>
      ) : null}

      <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
        <table className="w-full table-auto text-left text-sm">
          <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-4 py-3">Preview</th>
              <th className="px-4 py-3">ID</th>
              <th className="px-4 py-3">Order</th>
              <th className="px-4 py-3">Created</th>
              <th className="px-4 py-3">Country</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {items.length === 0 ? (
              <tr>
                <td
                  colSpan={7}
                  className="px-4 py-10 text-center text-slate-500"
                >
                  No hexagons found.
                </td>
              </tr>
            ) : (
              items.map((hex) => {
                const country = getCountryDisplay(hex.countryCode);
                return (
                  <tr key={hex.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <svg
                        viewBox="0 0 156 180"
                        className="h-12 w-10"
                        style={{
                          clipPath:
                            "polygon(50% 0, 100% 25%, 100% 75%, 50% 100%, 0 75%, 0 25%)",
                        }}
                        aria-hidden="true"
                      >
                        <Trixels trixels={hex.trixels} />
                      </svg>
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-600">
                      {hex.id}
                    </td>
                    <td className="px-4 py-3 font-bold text-slate-900">
                      #{hex.order}
                    </td>
                    <td className="px-4 py-3">
                      <div>{new Date(hex.createdAt).toLocaleString()}</div>
                      <span className="text-xs text-slate-500">
                        {formatRelativeTime(hex.createdAt)}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      {country ? (
                        <span>
                          {country.emoji} {country.name}
                        </span>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {hex.draft ? (
                        hex.expired ? (
                          <span className="rounded-full bg-rose-100 px-2.5 py-1 text-xs font-semibold text-rose-800">
                            Expired
                          </span>
                        ) : (
                          <span className="rounded-full bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-800">
                            Draft
                          </span>
                        )
                      ) : (
                        <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-semibold text-emerald-800">
                          Published
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-2">
                        <Link
                          href={`/#${hex.order}`}
                          className="rounded-full border-2 border-teal-600 px-3 py-1 text-xs font-bold text-teal-600 hover:bg-teal-50"
                        >
                          View
                        </Link>
                        <button
                          type="button"
                          disabled={busyId === hex.id}
                          onClick={() => handleDelete(hex.id, hex.order)}
                          className="cursor-pointer rounded-full bg-rose-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-50"
                        >
                          {busyId === hex.id ? "Deleting…" : "Destroy"}
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </main>
  );
}
