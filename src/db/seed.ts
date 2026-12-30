import "dotenv/config";
import { config as loadEnv } from "dotenv";
import { count } from "drizzle-orm";
import { closeDb, getDb } from "./index";
import { hexes } from "./schema";
import { createDefaultTrixels, type TrixelMap } from "@/lib/trixels";

loadEnv({ path: ".env.local", override: false });

function pattern(entries: Partial<TrixelMap>): TrixelMap {
  return { ...createDefaultTrixels("#FFFFFF"), ...entries };
}

const SAMPLE_HEXES: Array<{
  order: number;
  countryCode: string;
  draft: boolean;
  trixels: TrixelMap;
}> = [
  {
    order: 1,
    countryCode: "DK",
    draft: false,
    trixels: pattern({
      a1: "#E11D48",
      a2: "#E11D48",
      b1: "#E11D48",
      b2: "#FB7185",
      c3: "#BE123C",
      c4: "#E11D48",
      d4: "#E11D48",
      d5: "#FB7185",
      e5: "#E11D48",
      f4: "#BE123C",
      f5: "#E11D48",
    }),
  },
  {
    order: 2,
    countryCode: "ES",
    draft: false,
    trixels: pattern({
      a3: "#FBBF24",
      a4: "#FCD34D",
      b4: "#FDE68A",
      b5: "#E11D48",
      c5: "#BE123C",
      c6: "#E11D48",
      d6: "#FBBF24",
      d7: "#FCD34D",
      e6: "#FDE68A",
      e7: "#FBBF24",
    }),
  },
  {
    order: 3,
    countryCode: "FJ",
    draft: false,
    trixels: pattern({
      a5: "#60A5FA",
      a6: "#3B82F6",
      b6: "#2563EB",
      b7: "#60A5FA",
      c7: "#34D399",
      c8: "#10B981",
      d8: "#059669",
      d9: "#34D399",
      e8: "#60A5FA",
      f6: "#3B82F6",
    }),
  },
  {
    order: 4,
    countryCode: "GB",
    draft: false,
    trixels: pattern({
      a2: "#3B82F6",
      a4: "#E11D48",
      b3: "#3B82F6",
      b5: "#E11D48",
      c4: "#FFFFFF",
      c6: "#10B981",
      d5: "#10B981",
      d7: "#A855F7",
      e4: "#9333EA",
      e6: "#C084FC",
      f3: "#3B82F6",
    }),
  },
  {
    order: 5,
    countryCode: "GL",
    draft: true,
    trixels: createDefaultTrixels("#FFFFFF"),
  },
  {
    order: 6,
    countryCode: "HT",
    draft: false,
    trixels: pattern({
      a1: "#A855F7",
      a3: "#C084FC",
      b2: "#9333EA",
      b4: "#FBBF24",
      c3: "#FCD34D",
      c5: "#A855F7",
      d4: "#C084FC",
      d6: "#9333EA",
      e3: "#34D399",
      e5: "#10B981",
      f2: "#059669",
    }),
  },
];

async function main() {
  const db = getDb();
  const force = process.argv.includes("--force");

  const [{ value: existingCount }] = await db
    .select({ value: count() })
    .from(hexes);

  if (existingCount > 0 && !force) {
    console.log(
      `Database already contains ${existingCount} hex(es). Skipping seed (pass --force to insert conflicts-ignored).`,
    );
    return;
  }

  for (const sample of SAMPLE_HEXES) {
    await db
      .insert(hexes)
      .values(sample)
      .onConflictDoNothing({ target: hexes.order });
  }

  console.log(`Seeded ${SAMPLE_HEXES.length} sample hexagons.`);
}

main()
  .catch((error) => {
    console.error("Failed to seed database:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeDb();
  });
