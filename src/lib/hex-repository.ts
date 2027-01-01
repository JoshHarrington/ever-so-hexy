import { and, asc, desc, eq, isNotNull, isNull, lte, lt, or, sql } from "drizzle-orm";
import { unstable_cache } from "next/cache";
import { getDb } from "@/db";
import { hexes } from "@/db/schema";
import {
  computeDraftExpiresAt,
  isDraftExpired,
  parseTimestampMs,
  REFOCUS_GRACE_FLOOR_MS,
  SERVER_EXPIRY_GRACE_BUFFER_MS,
  shouldRevalidateBoardForExpiryExtension,
  type KeepAliveReason,
} from "./draft-expiry";
import type { HexRecord } from "./hex-layout";
import {
  createDefaultTrixels,
  isPublishingEnabled,
  type TrixelMap,
} from "./trixels";

export const HEXES_CACHE_TAG = "hexes";
const HEX_ORDER_LOCK_ID = 74839201;

export async function getAllHexesOrdered(): Promise<HexRecord[]> {
  const db = getDb();
  return db
    .select()
    .from(hexes)
    .orderBy(asc(hexes.order));
}

export const getCachedHexesOrdered = unstable_cache(
  async (): Promise<HexRecord[]> => {
    const rows = await getAllHexesOrdered();
    return rows.map((row) => ({
      ...row,
      createdAt:
        row.createdAt instanceof Date ? row.createdAt.toISOString() : row.createdAt,
      updatedAt:
        row.updatedAt instanceof Date ? row.updatedAt.toISOString() : row.updatedAt,
      expiresAt:
        row.expiresAt instanceof Date
          ? row.expiresAt.toISOString()
          : (row.expiresAt ?? null),
    }));
  },
  ["all-hexes-ordered"],
  {
    tags: [HEXES_CACHE_TAG],
    // Rely on on-demand revalidateTag(HEXES_CACHE_TAG, { expire: 0 }) from all
    // public-visible writes (draft create, publish, draft delete, admin delete,
    // and cleanup routes) so polling never wakes Neon Postgres when idle.
    revalidate: false,
  },
);

export async function getAllHexesForAdmin(): Promise<HexRecord[]> {
  const db = getDb();
  return db
    .select()
    .from(hexes)
    .orderBy(desc(hexes.createdAt));
}

export async function findOwnedDraftHex(
  id: number,
  order?: number,
): Promise<HexRecord | null> {
  const db = getDb();
  const conditions = [eq(hexes.id, id), eq(hexes.draft, true)];
  if (order !== undefined) {
    conditions.push(eq(hexes.order, order));
  }

  const [row] = await db
    .select()
    .from(hexes)
    .where(and(...conditions))
    .limit(1);

  return row ?? null;
}

export async function deleteExpiredDrafts(
  graceMs = SERVER_EXPIRY_GRACE_BUFFER_MS,
): Promise<number> {
  const db = getDb();
  const cutoff = new Date(Date.now() - graceMs);
  const deleted = await db
    .delete(hexes)
    .where(
      and(
        eq(hexes.draft, true),
        isNotNull(hexes.expiresAt),
        lte(hexes.expiresAt, cutoff),
      ),
    )
    .returning({ id: hexes.id });

  return deleted.length;
}

export async function createDraftHex(
  countryCode: string | null,
): Promise<HexRecord> {
  const db = getDb();

  return db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(${HEX_ORDER_LOCK_ID})`);

    const now = new Date();
    const expiredCutoff = new Date(now.getTime() - SERVER_EXPIRY_GRACE_BUFFER_MS);
    await tx
      .delete(hexes)
      .where(
        and(
          eq(hexes.draft, true),
          isNotNull(hexes.expiresAt),
          lte(hexes.expiresAt, expiredCutoff),
        ),
      );

    const result = await tx.execute<{ next_order: number }>(sql`
      SELECT COALESCE(
        (
          SELECT s.n::int
          FROM generate_series(
            1,
            COALESCE((SELECT MAX("order") FROM hexes), 0) + 1
          ) AS s(n)
          LEFT JOIN hexes h ON h."order" = s.n
          WHERE h.id IS NULL
          ORDER BY s.n ASC
          LIMIT 1
        ),
        1
      ) AS next_order
    `);

    const nextOrder = Number(result.rows[0]?.next_order ?? 1);

    const [created] = await tx
      .insert(hexes)
      .values({
        order: nextOrder,
        draft: true,
        touched: false,
        countryCode,
        trixels: createDefaultTrixels(),
        createdAt: now,
        updatedAt: now,
        expiresAt: computeDraftExpiresAt(now, false),
      })
      .returning();

    if (!created) {
      throw new Error("Failed to insert new draft hexagon.");
    }

    return created;
  });
}

export interface UpdateDraftResult {
  hex: HexRecord;
  shouldRevalidateBoard: boolean;
}

export async function updateOwnedDraftTrixels(
  id: number,
  order: number,
  trixels: TrixelMap,
): Promise<UpdateDraftResult | null> {
  const db = getDb();

  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(hexes)
      .where(
        and(eq(hexes.id, id), eq(hexes.order, order), eq(hexes.draft, true)),
      )
      .for("update")
      .limit(1);

    if (!existing) {
      return null;
    }

    const now = new Date();
    if (isDraftExpired(existing, now.getTime(), SERVER_EXPIRY_GRACE_BUFFER_MS)) {
      await tx
        .delete(hexes)
        .where(
          and(eq(hexes.id, id), eq(hexes.order, order), eq(hexes.draft, true)),
        );
      return null;
    }

    const nextExpiresAt = computeDraftExpiresAt(now, true);
    const shouldRevalidateBoard = shouldRevalidateBoardForExpiryExtension(
      existing.touched,
      true,
      existing.expiresAt,
      nextExpiresAt,
    );

    const [updated] = await tx
      .update(hexes)
      .set({
        trixels,
        touched: true,
        updatedAt: now,
        expiresAt: nextExpiresAt,
      })
      .where(
        and(eq(hexes.id, id), eq(hexes.order, order), eq(hexes.draft, true)),
      )
      .returning();

    if (!updated) {
      return null;
    }

    return { hex: updated, shouldRevalidateBoard };
  });
}

export type KeepAliveResult =
  | { status: "ok"; hex: HexRecord; shouldRevalidateBoard: boolean }
  | { status: "expired" }
  | { status: "not_found" };

export async function keepAliveOwnedDraftHex(
  id: number,
  order: number,
  reason: KeepAliveReason,
): Promise<KeepAliveResult> {
  const db = getDb();

  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(hexes)
      .where(
        and(eq(hexes.id, id), eq(hexes.order, order), eq(hexes.draft, true)),
      )
      .for("update")
      .limit(1);

    if (!existing) {
      return { status: "not_found" as const };
    }

    const now = new Date();
    if (isDraftExpired(existing, now.getTime(), SERVER_EXPIRY_GRACE_BUFFER_MS)) {
      await tx
        .delete(hexes)
        .where(
          and(eq(hexes.id, id), eq(hexes.order, order), eq(hexes.draft, true)),
        );
      return { status: "expired" as const };
    }

    const existingExpiresMs = parseTimestampMs(existing.expiresAt);
    const candidateExpiresAt =
      reason === "refocus_grace"
        ? new Date(now.getTime() + REFOCUS_GRACE_FLOOR_MS)
        : computeDraftExpiresAt(now, existing.touched);
    const nextExpiresAt =
      existingExpiresMs !== null &&
      existingExpiresMs > candidateExpiresAt.getTime()
        ? new Date(existingExpiresMs)
        : candidateExpiresAt;

    const shouldRevalidateBoard = shouldRevalidateBoardForExpiryExtension(
      existing.touched,
      existing.touched,
      existing.expiresAt,
      nextExpiresAt,
      { alwaysRevalidateOnAdvance: true },
    );

    const [updated] = await tx
      .update(hexes)
      .set({
        expiresAt: nextExpiresAt,
      })
      .where(
        and(eq(hexes.id, id), eq(hexes.order, order), eq(hexes.draft, true)),
      )
      .returning();

    if (!updated) {
      return { status: "not_found" as const };
    }

    return {
      status: "ok" as const,
      hex: updated,
      shouldRevalidateBoard,
    };
  });
}

export type PublishResult =
  | { status: "published"; hex: HexRecord }
  | { status: "not_found" }
  | { status: "too_few_colours" };

export async function publishOwnedDraftHex(
  id: number,
  order: number,
  trixelsOverride?: TrixelMap,
): Promise<PublishResult> {
  const db = getDb();

  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(hexes)
      .where(
        and(eq(hexes.id, id), eq(hexes.order, order), eq(hexes.draft, true)),
      )
      .for("update")
      .limit(1);

    if (!existing) {
      return { status: "not_found" as const };
    }

    const now = new Date();
    if (isDraftExpired(existing, now.getTime(), SERVER_EXPIRY_GRACE_BUFFER_MS)) {
      await tx
        .delete(hexes)
        .where(
          and(eq(hexes.id, id), eq(hexes.order, order), eq(hexes.draft, true)),
        );
      return { status: "not_found" as const };
    }

    const trixelsToPublish = trixelsOverride ?? existing.trixels;
    if (!isPublishingEnabled(trixelsToPublish)) {
      return { status: "too_few_colours" as const };
    }

    const [updated] = await tx
      .update(hexes)
      .set({
        trixels: trixelsToPublish,
        draft: false,
        expiresAt: null,
        updatedAt: now,
      })
      .where(
        and(eq(hexes.id, id), eq(hexes.order, order), eq(hexes.draft, true)),
      )
      .returning();

    if (!updated) {
      return { status: "not_found" as const };
    }

    return { status: "published" as const, hex: updated };
  });
}

export type ExpireOwnedDraftResult =
  | { status: "deleted" }
  | { status: "active"; hex: HexRecord }
  | { status: "not_found" };

export async function expireOwnedDraftHex(
  id: number,
  order: number,
  graceMs = 0,
): Promise<ExpireOwnedDraftResult> {
  const db = getDb();

  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(hexes)
      .where(
        and(eq(hexes.id, id), eq(hexes.order, order), eq(hexes.draft, true)),
      )
      .for("update")
      .limit(1);

    if (!existing) {
      return { status: "not_found" as const };
    }

    const now = new Date();
    if (!isDraftExpired(existing, now.getTime(), graceMs)) {
      return { status: "active" as const, hex: existing };
    }

    await tx
      .delete(hexes)
      .where(
        and(eq(hexes.id, id), eq(hexes.order, order), eq(hexes.draft, true)),
      );

    return { status: "deleted" as const };
  });
}

export async function deleteOwnedDraftHex(
  id: number,
  order: number,
): Promise<boolean> {
  const db = getDb();
  const deleted = await db
    .delete(hexes)
    .where(
      and(eq(hexes.id, id), eq(hexes.order, order), eq(hexes.draft, true)),
    )
    .returning({ id: hexes.id });

  return deleted.length > 0;
}

export async function deleteHexById(id: number): Promise<boolean> {
  const db = getDb();
  const deleted = await db
    .delete(hexes)
    .where(eq(hexes.id, id))
    .returning({ id: hexes.id });

  return deleted.length > 0;
}

export async function deleteStaleDrafts(olderThanHours = 24): Promise<number> {
  const db = getDb();
  const now = Date.now();
  const expiredCutoff = new Date(now - SERVER_EXPIRY_GRACE_BUFFER_MS);
  const legacyCutoff = new Date(now - olderThanHours * 60 * 60 * 1000);
  const deleted = await db
    .delete(hexes)
    .where(
      and(
        eq(hexes.draft, true),
        or(
          and(isNotNull(hexes.expiresAt), lte(hexes.expiresAt, expiredCutoff)),
          and(isNull(hexes.expiresAt), lt(hexes.updatedAt, legacyCutoff)),
        ),
      ),
    )
    .returning({ id: hexes.id });

  return deleted.length;
}
