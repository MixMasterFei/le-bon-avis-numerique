import { prisma } from "@/lib/prisma"
import { withPrismaRetry } from "@/lib/prisma-retry"
import { CHRISTMAS_GUARD_SELECT, isChristmasFamilySafe } from "./family-safe"

/**
 * The Christmas guard's verdict for one catalogue title, read from the
 * database (not from the page's props: a fiche may hide its analysis, the
 * guard must still see it). Asked only by a Christmas-themed film or series
 * fiche in season. Never throws: an unreadable row is NOT family-safe.
 */
export async function isMediaChristmasFamilySafe(mediaId: string): Promise<boolean> {
  try {
    const row = await withPrismaRetry(() =>
      prisma.mediaItem.findUnique({ where: { id: mediaId }, select: CHRISTMAS_GUARD_SELECT }),
    )
    return row ? isChristmasFamilySafe(row) : false
  } catch (error) {
    console.error("[noel] family-safe lookup failed:", error instanceof Error ? error.message : error)
    return false
  }
}
