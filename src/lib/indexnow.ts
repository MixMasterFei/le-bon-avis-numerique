/**
 * IndexNow — tells Bing (and the other engines sharing the protocol: Yandex,
 * Seznam, Naver, Yep) which public pages changed, so they recrawl them within
 * hours instead of waiting for the sitemap. Bing's index also feeds DuckDuckGo
 * and Copilot; DuckDuckGo's assistant is the only AI assistant that sent us
 * measurable visitors in Dec 2026 (Growth Scout). Google does not use IndexNow:
 * the sitemap stays its source.
 *
 * Protocol (https://www.indexnow.org/documentation): POST JSON
 * { host, key, keyLocation, urlList } to https://api.indexnow.org/indexnow,
 * at most 10 000 URLs per request. 200 = accepted; 202 = accepted, key not yet
 * validated. Only pages that were added or changed should be sent — never the
 * whole catalogue on a schedule.
 *
 * The key is public by design: the engines read it from public/<key>.txt to
 * prove we own the host. Rotating it = new constant + new file (a test pins
 * that they match).
 *
 * This module is pure (no DB, no network); the daily job lives in
 * src/lib/indexnow-run.ts and /api/cron/indexnow.
 */

export const INDEXNOW_KEY = "764fdeaea3ad5824928f9d162c0b67ca"
export const INDEXNOW_ENDPOINT = "https://api.indexnow.org/indexnow"
/** Protocol limit per request; also the most one run sends (the rest waits). */
export const INDEXNOW_MAX_URLS = 10_000
/** A first run (no previous send) looks back one day. */
export const INDEXNOW_DEFAULT_LOOKBACK_HOURS = 24
/** The automatic cursor never reaches further back than a week. */
export const INDEXNOW_MAX_LOOKBACK_HOURS = 7 * 24
/** A manual catch-up (`?sinceHours=`) is capped at 30 days. */
export const INDEXNOW_MAX_MANUAL_HOURS = 30 * 24

export interface IndexNowPayload {
  host: string
  key: string
  keyLocation: string
  urlList: string[]
}

/** Request body for one batch. URLs must all be on `baseUrl`'s host. */
export function buildIndexNowPayload(baseUrl: string, urls: string[], key: string = INDEXNOW_KEY): IndexNowPayload {
  const origin = new URL(baseUrl)
  return {
    host: origin.host,
    key,
    keyLocation: `${origin.origin}/${key}.txt`,
    urlList: urls,
  }
}

/** Drops duplicates and URLs on another host (the engines reject a whole batch with 422 for one). */
export function sameHostUrls(baseUrl: string, urls: string[]): string[] {
  const host = new URL(baseUrl).host
  const seen = new Set<string>()
  const kept: string[] = []
  for (const url of urls) {
    let parsed: URL
    try {
      parsed = new URL(url)
    } catch {
      continue
    }
    if (parsed.host !== host || seen.has(parsed.href)) continue
    seen.add(parsed.href)
    kept.push(parsed.href)
  }
  return kept
}

export function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = []
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size))
  return out
}

const HOUR_MS = 3_600_000

/**
 * Start of the window: everything changed strictly after it is sent.
 * - `sinceHours` (manual catch-up) wins, capped at 30 days;
 * - otherwise the end of the last window actually sent, never more than a
 *   week back (a long outage does not turn into a catalogue-wide send);
 * - otherwise (first run) the last 24 hours.
 */
export function windowStart(params: { now: Date; lastWindowEnd: Date | null; sinceHours?: number | null }): Date {
  const { now, lastWindowEnd, sinceHours } = params
  if (sinceHours != null && Number.isFinite(sinceHours) && sinceHours > 0) {
    return new Date(now.getTime() - Math.min(sinceHours, INDEXNOW_MAX_MANUAL_HOURS) * HOUR_MS)
  }
  const floor = new Date(now.getTime() - INDEXNOW_MAX_LOOKBACK_HOURS * HOUR_MS)
  if (lastWindowEnd && lastWindowEnd.getTime() <= now.getTime()) {
    return lastWindowEnd.getTime() < floor.getTime() ? floor : lastWindowEnd
  }
  return new Date(now.getTime() - INDEXNOW_DEFAULT_LOOKBACK_HOURS * HOUR_MS)
}

export interface ChangedRow {
  url: string
  changedAt: Date
}

/**
 * Picks the rows of one run from rows sorted by `changedAt` ascending (the
 * caller fetches at most `max + 1`). Under the cap: everything, and the window
 * ends at `now`. Over it: the run stops just before the first row left out, so
 * the next run starts there — rows written in the same bulk update share one
 * timestamp and must not be split. If more than `max` rows share that one
 * timestamp, the first `max` go and the rest are skipped (`skippedTies`).
 */
export function takeWindow(rows: ChangedRow[], max: number, now: Date): {
  urls: string[]
  windowEnd: Date
  capped: boolean
  skippedTies: boolean
} {
  if (rows.length <= max) {
    return { urls: rows.map((r) => r.url), windowEnd: now, capped: false, skippedTies: false }
  }
  const cutoff = rows[max].changedAt.getTime()
  const before = rows.slice(0, max).filter((r) => r.changedAt.getTime() < cutoff)
  if (before.length > 0) {
    return { urls: before.map((r) => r.url), windowEnd: new Date(cutoff - 1), capped: true, skippedTies: false }
  }
  return { urls: rows.slice(0, max).map((r) => r.url), windowEnd: new Date(cutoff), capped: true, skippedTies: true }
}

export type IndexNowOutcome = "accepted" | "rejected-key" | "rejected-urls" | "rate-limited" | "failed"

/** What an HTTP status from the IndexNow endpoint means. */
export function classifyIndexNowStatus(status: number): IndexNowOutcome {
  if (status === 200 || status === 202) return "accepted"
  if (status === 403) return "rejected-key"
  if (status === 400 || status === 422) return "rejected-urls"
  if (status === 429) return "rate-limited"
  return "failed"
}

export interface IndexNowBatchResult {
  urls: number
  status: number | null
  outcome: IndexNowOutcome
}

/**
 * Run status: nothing to send or every batch accepted → success; some batches
 * refused → partial; all refused → error (failure email). Only a success moves
 * the cursor, so refused pages are sent again on the next run.
 */
export function indexNowRunStatus(batches: IndexNowBatchResult[]): "success" | "partial" | "error" {
  if (batches.length === 0) return "success"
  const accepted = batches.filter((b) => b.outcome === "accepted").length
  if (accepted === batches.length) return "success"
  return accepted === 0 ? "error" : "partial"
}

const OUTCOME_LABEL: Record<Exclude<IndexNowOutcome, "accepted">, string> = {
  "rejected-key": "clé refusée (vérifier le fichier de clé à la racine du site)",
  "rejected-urls": "adresses refusées",
  "rate-limited": "trop de demandes, nouvel essai au prochain passage",
  failed: "service injoignable",
}

export function indexNowSummary(params: {
  fiches: number
  articles: number
  batches: IndexNowBatchResult[]
  capped: boolean
  sent: boolean
  disabledReason?: string
}): string {
  const { fiches, articles, batches, capped, sent, disabledReason } = params
  const total = fiches + articles
  const what = `${fiches} fiche${fiches > 1 ? "s" : ""} et ${articles} article${articles > 1 ? "s" : ""}`
  if (total === 0) return "Aucune page modifiée depuis le dernier envoi."
  if (!sent) return `Envoi désactivé (${disabledReason ?? "hors production"}) : ${what} auraient été signalés.`
  const refused = batches.filter((b) => b.outcome !== "accepted")
  const tail = capped ? " Plafond atteint : la suite part au prochain passage." : ""
  if (refused.length === 0) return `${what} signalés aux moteurs IndexNow.${tail}`
  const reasons = [...new Set(refused.map((b) => OUTCOME_LABEL[b.outcome as Exclude<IndexNowOutcome, "accepted">]))]
  return `Envoi refusé pour ${refused.length}/${batches.length} lot(s) : ${reasons.join(", ")}. ${what} en attente.${tail}`
}
