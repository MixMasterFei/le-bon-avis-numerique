import { prisma } from "@/lib/prisma"
import type { QuebecRatingRow } from "@/lib/regional-ratings"

/**
 * The Québec row of a title (`media_regional_ratings`, region "QC"), or null.
 *
 * Never throws: a failed read only hides the « Au Québec » line, it never
 * takes the fiche, its markdown or the connector answer down with it. Only
 * films have Québec rows today; callers skip the read for other types.
 */
export async function loadQuebecRating(mediaId: string): Promise<QuebecRatingRow | null> {
  try {
    const row = await prisma.mediaRegionalRating.findUnique({
      where: { mediaId_region: { mediaId, region: "QC" } },
      select: { rating: true, indications: true, localTitle: true, sourceUrl: true },
    })
    return row ?? null
  } catch (error) {
    console.error("[regional-ratings] Québec rating read failed:", error)
    return null
  }
}
