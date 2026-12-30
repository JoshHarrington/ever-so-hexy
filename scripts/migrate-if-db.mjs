import { execFileSync } from "node:child_process";

const databaseUrl = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;

if (!databaseUrl) {
  console.log("[build] No DATABASE_URL configured; skipping database migrations.");
  process.exit(0);
}

console.log("[build] Running Drizzle database migrations...");
execFileSync("pnpm", ["db:migrate"], { stdio: "inherit" });
