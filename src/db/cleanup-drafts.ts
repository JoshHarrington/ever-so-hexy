import "dotenv/config";
import { config as loadEnv } from "dotenv";
import { closeDb } from "./index";
import { deleteStaleDrafts } from "@/lib/hex-repository";

loadEnv({ path: ".env.local", override: false });

async function main() {
  const hoursArg = Number(process.argv[2] ?? "24");
  const olderThanHours =
    Number.isFinite(hoursArg) && hoursArg > 0 ? hoursArg : 24;

  const deletedCount = await deleteStaleDrafts(olderThanHours);
  console.log(
    `Deleted ${deletedCount} stale draft hex(es) older than ${olderThanHours}h.`,
  );
}

main()
  .catch((error) => {
    console.error("Failed to clean up stale drafts:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeDb();
  });
