import { attachDatabasePool } from "@vercel/functions";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

export type AppDatabase = NodePgDatabase<typeof schema>;

let pool: Pool | null = null;
let dbInstance: AppDatabase | null = null;

export function getDb(): AppDatabase {
  if (!dbInstance) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) {
      throw new Error("DATABASE_URL environment variable is not configured.");
    }

    pool = new Pool({
      connectionString,
      max: 5,
    });
    attachDatabasePool(pool);
    dbInstance = drizzle(pool, { schema });
  }

  return dbInstance;
}

export async function closeDb(): Promise<void> {
  if (pool) {
    const current = pool;
    pool = null;
    dbInstance = null;
    await current.end();
  }
}
