import { cache } from "react"
import { prisma } from "@/lib/prisma"
import { COLLECTIONS, getCollectionDef, type CollectionDef, type CollectionQuery } from "@/lib/collections-data"
import { NON_POSTER_URLS } from "@/lib/media-route"
import { isChristmasThemed } from "@/lib/seasonal"
import { NOEL_COLLECTION_ID } from "@/lib/noel/pages"
import {
  CHRISTMAS_GUARD_SELECT,
  christmasExclusionReasons,
  isChristmasFamilySafe,
  type ChristmasGuardItem,
} from "@/lib/noel/family-safe"

// Server-side collection fetchers — shared by the /collections pages (server
// components since July 2026: the lists must be in the crawled HTML) and the
// legacy /api/collections route. react cache() dedupes the page + metadata
// fetches within one request.

export interface CollectionItem {
  id: string
  title: string
  originalTitle: string | null
  type: string
  posterUrl: string | null
  releaseDate: string | undefined
  expertAgeRec: number | null
  genres: string[]
  synopsisFr: string | null
  contentMetrics: { violence: number; positiveMessages: number } | null
}

export interface CollectionSummary {
  id: string
  title: string
  description: string
  emoji: string
  limit: number
  category: "top" | "seasonal"
  lastUpdated: string
  count: number
  previewPosters: string[]
  /** Seasonal in-season months (0-indexed) — see CollectionDef.months. */
  months?: number[]
}

const ITEM_SELECT = {
  id: true,
  title: true,
  originalTitle: true,
  type: true,
  posterUrl: true,
  releaseDate: true,
  expertAgeRec: true,
  genres: true,
  synopsisFr: true,
  contentMetrics: { select: { violence: true, positiveMessages: true } },
} as const

type RawItem = {
  id: string
  title: string
  originalTitle: string | null
  type: string
  posterUrl: string | null
  releaseDate: Date | null
  expertAgeRec: number | null
  genres: string[]
  synopsisFr: string | null
  contentMetrics: { violence: number; positiveMessages: number } | null
}

function toItem(item: RawItem): CollectionItem {
  return {
    id: item.id,
    title: item.title,
    originalTitle: item.originalTitle,
    type: item.type,
    posterUrl: item.posterUrl,
    releaseDate: item.releaseDate?.toISOString().split("T")[0],
    expertAgeRec: item.expertAgeRec,
    genres: item.genres,
    synopsisFr: item.synopsisFr,
    // Picked, not passed through: the Christmas guard reads more metrics
    // than the page shows, and they must not leak into /api/collections.
    contentMetrics: item.contentMetrics
      ? { violence: item.contentMetrics.violence, positiveMessages: item.contentMetrics.positiveMessages }
      : null,
  }
}

// ── Christmas guard ─────────────────────────────────────────────────────
// A Christmas collection (« Films de Noël en famille ») is a Christmas
// surface: every title goes through isChristmasFamilySafe, hand-picked ones
// included — the rule wins over the pick. A dropped curated title is logged
// (Vercel logs) so the list can be edited rather than silently shrink.

export function isChristmasCollection(collection: Pick<CollectionDef, "id" | "title">): boolean {
  return collection.id === NOEL_COLLECTION_ID || isChristmasThemed({ title: collection.title })
}

const GUARDED_ITEM_SELECT = {
  ...ITEM_SELECT,
  topics: true,
  isEnriched: true,
  contentMetrics: {
    select: {
      violence: true,
      positiveMessages: true,
      toneTags: true,
      sensitiveWarnings: true,
      enrichmentConfidence: true,
    },
  },
} as const satisfies Record<keyof typeof CHRISTMAS_GUARD_SELECT, unknown>

/** Curated ids of a Christmas collection that the guard keeps, in order. */
export function christmasSafeCuratedIds(
  ids: readonly string[],
  rows: readonly ({ id: string; title: string } & ChristmasGuardItem)[],
  collectionId: string,
): string[] {
  const byId = new Map(rows.map((r) => [r.id, r]))
  return ids.filter((id) => {
    const row = byId.get(id)
    if (!row) return false
    const reasons = christmasExclusionReasons(row)
    if (reasons.length > 0) {
      console.warn(`[noel] « ${row.title} » retiré de la collection ${collectionId} : ${reasons.join(", ")}`)
      return false
    }
    return true
  })
}

function buildWhereClause(query: CollectionQuery) {
  const where: Record<string, unknown> = {}
  if (query.type) where.type = query.type
  if (query.maxAge != null) where.expertAgeRec = { lte: query.maxAge }
  if (query.year) {
    where.releaseDate = {
      gte: new Date(`${query.year}-01-01`),
      lt: new Date(`${query.year + 1}-01-01`),
    }
  }
  if (query.topics?.length) where.topics = { hasSome: query.topics }
  if (query.genres?.length) where.genres = { hasSome: query.genres }
  if (query.excludeGenres?.length) where.NOT = { genres: { hasSome: query.excludeGenres } }
  if (query.requireLanguage?.length) where.originalLanguage = { in: query.requireLanguage }
  // Vote floor: without it, a 1-vote perfect-10 obscurity tops every dynamic
  // year list (observed on "meilleurs films 2025" before July 2026).
  if (query.minVotes != null) where.tmdbVoteCount = { gte: query.minVotes }
  return where
}

/** Fetch specific items by ID, preserving the curated order. */
async function getCuratedItems(ids: string[], christmasGuardFor: string | null): Promise<CollectionItem[]> {
  const items = await prisma.mediaItem.findMany({
    where: { id: { in: ids } },
    select: GUARDED_ITEM_SELECT,
  })
  const itemMap = new Map(items.map((item) => [item.id, item]))
  return (christmasGuardFor ? christmasSafeCuratedIds(ids, items, christmasGuardFor) : ids)
    .map((id) => itemMap.get(id))
    .filter((i): i is NonNullable<typeof i> => Boolean(i))
    .map(toItem)
}

// Bayesian weighted rating (IMDb-style): pulls low-vote titles toward the
// prior so an 8.7-with-20-votes curiosity can't outrank a 7.9-with-2600-votes
// crowd-pleaser on the "meilleurs films de l'année" lists.
const WR_PRIOR_VOTES = 200
const WR_PRIOR_RATING = 6.5
function weightedRating(rating: number | null, votes: number | null): number {
  const r = rating ?? 0
  const v = votes ?? 0
  return (v / (v + WR_PRIOR_VOTES)) * r + (WR_PRIOR_VOTES / (v + WR_PRIOR_VOTES)) * WR_PRIOR_RATING
}

/** Fetch items dynamically via query filters. */
async function getDynamicItems(
  query: CollectionQuery,
  limit: number,
  christmasGuard = false,
): Promise<CollectionItem[]> {
  const where = buildWhereClause(query)
  // Quality gates. Expert-only, like every curated surface: a provisional
  // age is a genre guess and can't headline « Meilleurs films 2026 ».
  where.isEnriched = true
  where.posterUrl = { not: null, notIn: [...NON_POSTER_URLS] }
  if (!("expertAgeRec" in where)) where.expertAgeRec = { not: null }
  where.releaseDate = { ...((where.releaseDate as object) || {}), lte: new Date() }

  const raw = await prisma.mediaItem.findMany({
    where,
    select: { ...GUARDED_ITEM_SELECT, tmdbRating: true, tmdbVoteCount: true },
    orderBy: [
      { tmdbRating: { sort: "desc", nulls: "last" } },
      { releaseDate: "desc" },
    ],
    take: limit * 3,
  })
  return raw
    .filter((r) => !christmasGuard || isChristmasFamilySafe(r))
    .sort(
      (a, b) =>
        weightedRating(b.tmdbRating, b.tmdbVoteCount) - weightedRating(a.tmdbRating, a.tmdbVoteCount),
    )
    .slice(0, limit)
    .map(toItem)
}

export const getCollectionWithItems = cache(
  async (id: string): Promise<{ collection: CollectionDef; items: CollectionItem[] } | null> => {
    const collection = getCollectionDef(id)
    if (!collection) return null
    const christmas = isChristmasCollection(collection)
    const items = collection.curatedIds
      ? await getCuratedItems(collection.curatedIds, christmas ? collection.id : null)
      : await getDynamicItems(collection.query!, collection.limit, christmas)
    return { collection, items }
  },
)

/** Hub data: every collection with its live count + 4 preview posters. */
export const getCollectionSummaries = cache(async (): Promise<CollectionSummary[]> => {
  const summaries = await Promise.all(
    COLLECTIONS.map(async (collection): Promise<CollectionSummary> => {
      let count = 0
      let posters: string[] = []

      if (collection.curatedIds) {
        const christmas = isChristmasCollection(collection)
        const items = await prisma.mediaItem.findMany({
          where: { id: { in: collection.curatedIds }, posterUrl: { not: null } },
          select: { id: true, title: true, posterUrl: true, ...CHRISTMAS_GUARD_SELECT },
        })
        // Same guard as the collection page: the homepage strip's preview
        // posters and count never show a title the page itself drops.
        const ids = christmas
          ? christmasSafeCuratedIds(collection.curatedIds, items, collection.id)
          : collection.curatedIds
        count = ids.length
        const itemMap = new Map(items.map((i) => [i.id, i.posterUrl]))
        posters = ids
          .map((id) => itemMap.get(id))
          .filter((p): p is string => Boolean(p))
          .slice(0, 4)
      } else if (collection.query) {
        const items = await getDynamicItems(collection.query, collection.limit, isChristmasCollection(collection))
        count = items.length
        posters = items
          .map((i) => i.posterUrl)
          .filter((p): p is string => Boolean(p))
          .slice(0, 4)
      }

      return {
        id: collection.id,
        title: collection.title,
        description: collection.description,
        emoji: collection.emoji,
        limit: collection.limit,
        category: collection.category,
        lastUpdated: collection.lastUpdated,
        count,
        previewPosters: posters,
        months: collection.months,
      }
    }),
  )
  // A dynamic collection can legitimately be thin early in the year — hide it
  // until it has enough to look intentional.
  return summaries.filter((c) => c.count >= 3)
})
