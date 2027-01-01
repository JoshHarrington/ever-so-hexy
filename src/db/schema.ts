import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  serial,
  timestamp,
  varchar,
} from "drizzle-orm/pg-core";
import type { TrixelMap } from "@/lib/trixels";

export const hexes = pgTable(
  "hexes",
  {
    id: serial("id").primaryKey(),
    order: integer("order").notNull().unique(),
    draft: boolean("draft").notNull().default(true),
    touched: boolean("touched").notNull().default(false),
    countryCode: varchar("country_code", { length: 2 }),
    trixels: jsonb("trixels").$type<TrixelMap>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
  },
  (table) => [
    index("hexes_draft_updated_at_idx").on(table.draft, table.updatedAt),
    index("hexes_draft_expires_at_idx").on(table.draft, table.expiresAt),
  ],
);

export type HexRow = typeof hexes.$inferSelect;
export type NewHexRow = typeof hexes.$inferInsert;
