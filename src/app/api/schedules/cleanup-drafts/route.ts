import { metric } from "@vercel/functions";
import { handleSchedule } from "@vercel/schedules";
import { revalidateTag } from "next/cache";
import { deleteStaleDrafts, HEXES_CACHE_TAG } from "@/lib/hex-repository";

export const POST = handleSchedule(async (metadata) => {
  const startedAt = performance.now();

  try {
    const deletedCount = await deleteStaleDrafts(24);
    if (deletedCount > 0) {
      revalidateTag(HEXES_CACHE_TAG, { expire: 0 });
    }

    metric("hexy.drafts.cleaned", deletedCount, { source: "schedule" });
    console.log(
      `[schedule:${metadata.name}] execution=${metadata.executionId} deleted=${deletedCount}`,
    );
  } catch (error) {
    metric("hexy.drafts.cleaned", 0, { source: "schedule", outcome: "error" });
    throw error;
  } finally {
    metric("hexy.drafts.cleanup_duration_ms", performance.now() - startedAt);
  }
});
