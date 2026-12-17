import { prisma } from "@/lib/prisma"
import { withPrismaRetry } from "@/lib/prisma-retry"
import { publicMediaWhere, toMediaRouteId } from "@/lib/media-route"
import { SITEMAP_MEDIA_TYPE } from "@/lib/sitemap"
import { sanityClient } from "@/sanity/client"
import {
  INDEXNOW_ENDPOINT,
  INDEXNOW_MAX_URLS,
  buildIndexNowPayload,
  chunk,
  classifyIndexNowStatus,
  indexNowRunStatus,
  indexNowSummary,
  sameHostUrls,
  takeWindow,
  windowStart,
  type ChangedRow,
  type IndexNowBatchResult,
} from "@/lib/indexnow"

/**
 * The daily IndexNow send (rules in src/lib/indexnow.ts): public fiches whose
 * age, synopsis or analysis changed (`contentUpdatedAt`, the same rows and
 * URLs as the sitemap) plus blog articles that went live or were republished,
 * since the end of the last window actually sent.
 *
 * Sends only in production, unless `INDEXNOW=off` (kill switch). Elsewhere, or
 * with `dryRun`, it reports what it would send.
 */

export const INDEXNOW_TASK = "indexnow"

const baseUrl = process.env.NEXT_PUBLIC_APP_URL || "https://totemavise.com"

/** End of the last window actually sent, read from the last successful runs. */
export async function lastSentWindowEnd(): Promise<Date | null> {
  const rows = await withPrismaRetry(() =>
    prisma.cronLog.findMany({
      where: { task: INDEXNOW_TASK, status: "success" },
      orderBy: { createdAt: "desc" },
      take: 10,
      select: { details: true },
    })
  )
  for (const row of rows) {
    const end = (row.details as { windowEnd?: unknown } | null)?.windowEnd
    if (typeof end !== "string") continue
    const date = new Date(end)
    if (!Number.isNaN(date.getTime())) return date
  }
  return null
}

async function changedFiches(since: Date, until: Date): Promise<ChangedRow[]> {
  const rows = await withPrismaRetry(() =>
    prisma.mediaItem.findMany({
      where: {
        ...publicMediaWhere,
        type: { in: Object.values(SITEMAP_MEDIA_TYPE) },
        contentUpdatedAt: { gt: since, lte: until },
      },
      select: { id: true, type: true, contentUpdatedAt: true },
      orderBy: [{ contentUpdatedAt: "asc" }, { id: "asc" }],
      take: INDEXNOW_MAX_URLS + 1,
    })
  )
  return rows.map((row) => ({
    url: `${baseUrl}/media/${toMediaRouteId(row.type, row.id)}`,
    changedAt: row.contentUpdatedAt,
  }))
}

/** Live articles published or republished in the window, plus /blog when there is one. */
async function changedArticles(since: Date, until: Date): Promise<{ posts: number; urls: string[] }> {
  const posts = await sanityClient.fetch<{ slug: string }[]>(
    `*[_type == "post" && defined(slug.current) && defined(publishedAt) && publishedAt <= now()
      && ((publishedAt > $since && publishedAt <= $until) || (_updatedAt > $since && _updatedAt <= $until))
    ]{ "slug": slug.current }`,
    { since: since.toISOString(), until: until.toISOString() }
  )
  if (posts.length === 0) return { posts: 0, urls: [] }
  return {
    posts: posts.length,
    urls: [...posts.map((post) => `${baseUrl}/blog/${post.slug}`), `${baseUrl}/blog`],
  }
}

async function postBatch(urls: string[], fetchImpl: typeof fetch): Promise<IndexNowBatchResult> {
  try {
    const response = await fetchImpl(INDEXNOW_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json; charset=utf-8" },
      body: JSON.stringify(buildIndexNowPayload(baseUrl, urls)),
      signal: AbortSignal.timeout(20_000),
    })
    return { urls: urls.length, status: response.status, outcome: classifyIndexNowStatus(response.status) }
  } catch {
    return { urls: urls.length, status: null, outcome: "failed" }
  }
}

export interface IndexNowRunResult {
  status: "success" | "partial" | "error"
  summary: string
  sent: boolean
  windowStart: string
  /** Set only when the window was sent and accepted: it is the next run's start. */
  windowEnd: string | null
  fiches: number
  articles: number
  urls: string[]
  batches: IndexNowBatchResult[]
  capped: boolean
  skippedTies: boolean
  articlesFailed: boolean
}

export async function runIndexNow(options: {
  dryRun?: boolean
  sinceHours?: number | null
  now?: Date
  fetchImpl?: typeof fetch
} = {}): Promise<IndexNowRunResult> {
  const now = options.now ?? new Date()
  const killSwitch = process.env.INDEXNOW === "off"
  const send = !options.dryRun && !killSwitch && process.env.VERCEL_ENV === "production"
  const disabledReason = options.dryRun ? "essai à blanc" : killSwitch ? "INDEXNOW=off" : "hors production"

  const lastEnd = options.sinceHours ? null : await lastSentWindowEnd()
  const start = windowStart({ now, lastWindowEnd: lastEnd, sinceHours: options.sinceHours })
  const window = takeWindow(await changedFiches(start, now), INDEXNOW_MAX_URLS, now)

  let articles = { posts: 0, urls: [] as string[] }
  let articlesFailed = false
  try {
    articles = await changedArticles(start, window.windowEnd)
  } catch (error) {
    articlesFailed = true
    console.error("[indexnow] blog query failed:", error instanceof Error ? error.name : "unknown")
  }

  const urls = sameHostUrls(baseUrl, [...window.urls, ...articles.urls])
  const batches: IndexNowBatchResult[] = []
  if (send) {
    for (const batch of chunk(urls, INDEXNOW_MAX_URLS)) {
      batches.push(await postBatch(batch, options.fetchImpl ?? fetch))
    }
  }

  let status = indexNowRunStatus(batches)
  // A blog outage must not move the cursor past articles nobody sent.
  if (articlesFailed && status === "success") status = "partial"

  let summary = indexNowSummary({
    fiches: window.urls.length,
    articles: articles.posts,
    batches,
    capped: window.capped,
    sent: send,
    disabledReason,
  })
  if (articlesFailed) summary += " Articles du blog non lus (service du blog indisponible)."

  return {
    status,
    summary,
    sent: send,
    windowStart: start.toISOString(),
    windowEnd: send && status === "success" ? window.windowEnd.toISOString() : null,
    fiches: window.urls.length,
    articles: articles.posts,
    urls,
    batches,
    capped: window.capped,
    skippedTies: window.skippedTies,
    articlesFailed,
  }
}
