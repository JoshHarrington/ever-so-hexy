"use client";

import { getCountryDisplay } from "@/lib/countries";
import type { PublicHexSlot } from "@/lib/hex-layout";
import { formatRelativeTime } from "@/lib/time";

type NonEmptyHexSlot = Exclude<PublicHexSlot, { empty: true }>;

interface HexLabelProps {
  focusedHexInfo: NonEmptyHexSlot | null;
}

export function HexLabel({ focusedHexInfo }: HexLabelProps) {
  if (!focusedHexInfo) {
    return null;
  }

  const country =
    !focusedHexInfo.draft && "countryCode" in focusedHexInfo
      ? getCountryDisplay(focusedHexInfo.countryCode)
      : null;

  return (
    <ul className="bullet-separator fixed bottom-0 left-0 w-full bg-white px-6 py-5 text-center font-bold text-slate-800 shadow sm:static sm:ml-auto sm:w-auto sm:rounded-16xl sm:py-3.5">
      {!focusedHexInfo.draft && "createdAt" in focusedHexInfo ? (
        <>
          <li className="inline-block">#{focusedHexInfo.order}</li>
          <li className="inline-block">
            {formatRelativeTime(focusedHexInfo.createdAt)}
          </li>
          {country ? (
            <li className="country block sm:inline-block">
              {country.name}
              <span className="relative top-0.5 pl-2 text-xl leading-none">
                {country.emoji}
              </span>
            </li>
          ) : null}
        </>
      ) : (
        <li className="inline-block">Someone is working on this tile…</li>
      )}
    </ul>
  );
}
