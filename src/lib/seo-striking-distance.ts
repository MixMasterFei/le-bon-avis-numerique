// "Striking distance" SEO agent: pulls the last 28 days of Search Console
// query data, finds the queries already ranking on the cusp of page 1
// (positions ~8–20 with real impressions), maps each to the page that ranks,
// and proposes the concrete on-page nudge to push it up. These are the
// cheapest wins — you're already shown, you're just not clicked yet.

import { querySearchAnalytics, gscDateRange, isGscConfigured, type GscRow } from "./gsc"
import { summarizeCountries, type CountrySummary } from "./gsc-countries"
import { withVerdict } from "./agent-verdict"
import { isJunkQuery, isOffTopicQuery, splitOffTopicQueries, type OffTopicExclusion } from "./seo-autofix"

export interface StrikingQuery {
  query: string
  page: string
  position: number
  impressions: number
  clicks: number
  ctr: number
  opportunity: number
}

export interface SeoStrikingResult {
  configured: boolean
  range: { startDate: string; endDate: string }
  /** Top opportunities, for the human-readable email. Capped at MAX_REPORTED. */
  strikingQueries: StrikingQuery[]
  /**
   * The deeper pool the write-side agent works from. Same filter, same order,
   * just a much longer tail — see MAX_ACTIONABLE.
   */
  actionableQueries: StrikingQuery[]
  /** Number of queries matching the striking-distance filter, before any cap. */
  totalStriking: number
  /** Impressions of the reported top queries — off-topic queries excluded. */
  totalImpressionsAtStake: number
  /**
   * Non-family queries (OFF_TOPIC_QUERIES in seo-autofix.ts) removed from
   * every pool above and from the headline figure, with their impressions —
   * reported « hors sujet (exclues) », never targeted.
   */
  offTopicExcluded: OffTopicExclusion[]
  /**
   * Second pool (6 Dec 2026): pages ALREADY ranked in the top 8 that Google
   * shows a lot and nobody clicks — see selectTopPositionPages. Title lever
   * only (seo-autofix.ts, runTopPositionTitles).
   */
  topPositionPages: TopPositionPage[]
  /**
   * Impressions and clicks per country over the same window (17 Dec 2026,
   * francophone plan). null when the country query failed: informational,
   * it never fails the run.
   */
  countries: CountrySummary | null
  report: string
}

/**
 * A page already well placed (average position < TOP_POSITION_MAX) that gets
 * few clicks. Aggregated per page over every non-off-topic query of the
 * window: the <title> is one per page, so the page — not one query — is what
 * the lever acts on.
 */
export interface TopPositionPage {
  page: string
  /** The page's most-shown query (a non-navigational one when it has any). */
  query: string
  /** Impression-weighted average position over the page's queries. */
  position: number
  impressions: number
  clicks: number
  /** clicks / impressions. */
  ctr: number
  /** How many queries were aggregated. */
  queries: number
}

// « Déjà bien placées, peu cliquées » (approved by Xavier, 6 Dec 2026). Search
// Console over six months: the biggest miss is not pos. 8–20 but pages already
// on page 1 — Spider-Man: Brand New Day 202,396 impressions at 0.89 % CTR,
// position 7.1, still on the old default <title>; L'Odyssée, with the
// canonical seoTitle, gets 3.1 % at 5.7. The striking pool never reaches them.
// Average position strictly below 8 — the striking pool starts at 8.
export const TOP_POSITION_MAX = 8
// Impressions over the run's window (28 days): enough for a CTR to mean something.
export const TOP_POSITION_MIN_IMPRESSIONS = 1000
// CTR strictly below 2 %: under what a page-1 result should earn.
export const TOP_POSITION_MAX_CTR = 0.02
// Pages examined per run, most impressions first. Each costs two DB reads and
// no model call; the titles written stay inside the shared 12-titles cap.
export const MAX_TOP_POSITION_PAGES = 30

/**
 * The « top positions, low CTR » pool, from the same query × page rows as the
 * striking pool (no second Search Console call). Off-topic queries are dropped
 * BEFORE aggregation, so a page carried by « xxx » doesn't qualify on those
 * impressions. Rows past the GSC rowLimit (lowest clicks first) are missing;
 * that only lowers a page's impressions and raises its CTR, i.e. errs on the
 * side of leaving it out. Most impressions first, capped at maxPages.
 */
export function selectTopPositionPages(rows: GscRow[], maxPages = MAX_TOP_POSITION_PAGES): TopPositionPage[] {
  const byPage = new Map<
    string,
    { impressions: number; clicks: number; weightedPos: number; queries: { query: string; impressions: number }[] }
  >()
  for (const r of rows) {
    if (r.keys.length < 2) continue
    const [query, page] = r.keys
    if (isOffTopicQuery(query)) continue
    const agg = byPage.get(page) ?? { impressions: 0, clicks: 0, weightedPos: 0, queries: [] }
    agg.impressions += r.impressions
    agg.clicks += r.clicks
    agg.weightedPos += r.position * r.impressions
    agg.queries.push({ query, impressions: r.impressions })
    byPage.set(page, agg)
  }
  const pages: TopPositionPage[] = []
  for (const [page, agg] of byPage) {
    if (agg.impressions <= 0) continue
    const position = agg.weightedPos / agg.impressions
    const ctr = agg.clicks / agg.impressions
    if (position >= TOP_POSITION_MAX) continue
    if (agg.impressions < TOP_POSITION_MIN_IMPRESSIONS) continue
    if (ctr >= TOP_POSITION_MAX_CTR) continue
    const byShown = [...agg.queries].sort((a, b) => b.impressions - a.impressions)
    const lead = byShown.find((q) => !isJunkQuery(q.query)) ?? byShown[0]
    pages.push({
      page,
      query: lead.query,
      position,
      impressions: agg.impressions,
      clicks: agg.clicks,
      ctr,
      queries: agg.queries.length,
    })
  }
  return pages.sort((a, b) => b.impressions - a.impressions).slice(0, maxPages)
}

const POSITION_MIN = 8
const POSITION_MAX = 20.5
const MIN_IMPRESSIONS = 5
const MAX_REPORTED = 25
// The write-side agent used to be handed the SAME 25 rows the email displays.
// Those map to ~20 distinct fiches, and once the agent had saturated them
// (4 maillage edges + a seoTitle + a keyword-bearing synopsis each) every
// later run could only report "0 lien · 0 synopsis · 0 titre" — not because
// anything was broken, but because it had run out of reachable work while
// hundreds of further pos. 8-20 queries sat just past the cut. The agent now
// works from a much deeper pool; the email still shows the top 25.
//
// The pool must be capped in DISTINCT FICHES, not queries: hot fiches emit
// dozens of query variants each ("wicked âge", "wicked à partir de quel âge",
// "avis wicked parents"…) and, opportunity being impressions-weighted, those
// variants monopolise the head of the ranking. A 150-query window had shrunk
// to 7 distinct fiches by Aug 2026 (all already saturated) — the exact
// starvation this pool was meant to fix, reproduced one level up. The
// per-fiche cap lives downstream (MAX_TARGETS in seo-autofix.ts, applied
// AFTER dedup); this bound only mirrors the GSC rowLimit so the query-level
// slice can never bind first.
const MAX_ACTIONABLE = 5000

function pageLabel(rawUrl: string): string {
  try {
    const path = new URL(rawUrl).pathname
    return path === "" ? "/" : path
  } catch {
    return rawUrl
  }
}

function recommendation(q: StrikingQuery): string {
  // The maillage interne + chapô/synopsis nudges are handled automatically by the
  // write-side agent (seo-autofix.ts) — see the "Actions de l'agent" section below.
  // What stays manual is the title/H1, which is never auto-edited (global rename risk).
  const proximity = q.position <= 10 ? "Bas de page 1 — tout près du clic." : "Page 2 — à faire remonter."
  return `${proximity} L'agent renforce le maillage interne et le chapô (synopsis) de ${pageLabel(q.page)} si nécessaire. Reste manuel : vérifie que le titre/H1 reflète bien « ${q.query} » (ajustement à la main si pertinent).`
}

function buildReport(
  striking: StrikingQuery[],
  range: { startDate: string; endDate: string },
  totalImpressionsAtStake: number,
  offTopic: OffTopicExclusion[] = [],
): string {
  const lines: string[] = [
    "# SEO — Requêtes à portée de page 1 (striking distance)",
    "",
    `Fenêtre : ${range.startDate} → ${range.endDate} (28 j, données GSC).`,
    "",
  ]

  const offTopicLines =
    offTopic.length > 0
      ? [
          "## Hors sujet (exclues)",
          "",
          "Requêtes sans intention famille, jamais ciblées et hors du total d'impressions en jeu :",
          ...offTopic.map((q) => `- « ${q.query} » — ${q.impressions} impressions`),
          "",
        ]
      : []

  if (striking.length === 0) {
    lines.push(...offTopicLines)
    lines.push(
      "Aucune requête en position 8–20 avec assez d'impressions sur la période.",
      "C'est normal sur un site jeune : le volume d'impressions est encore faible.",
      "Le rapport deviendra utile à mesure que le trafic monte.",
    )
    return withVerdict(lines.join("\n"), { count: 0 })
  }

  lines.push(
    "## Lecture rapide",
    "",
    `- ${striking.length} requête(s) déjà bien classées (pos. 8–20) — un petit effort on-page peut les faire passer en page 1.`,
    `- ~${totalImpressionsAtStake} impressions/mois en jeu sur ces requêtes.`,
    "- Priorise les premières du tableau : meilleur ratio impressions × proximité du top 10.",
    "",
    ...offTopicLines,
    "## Opportunités priorisées",
    "",
  )

  striking.forEach((q, i) => {
    lines.push(
      `### ${i + 1}. « ${q.query} »`,
      `- Page : ${pageLabel(q.page)}`,
      `- Position moyenne : ${q.position.toFixed(1)} · Impressions : ${q.impressions} · Clics : ${q.clicks} · CTR : ${(q.ctr * 100).toFixed(1)}%`,
      `- Action : ${recommendation(q)}`,
      "",
    )
  })

  lines.push(
    "## Rappel méthode",
    "- « Striking distance » = déjà visible (pos. 8–20) mais rarement cliqué car en bas de page 1 / page 2.",
    "- Le levier n'est pas de nouveaux mots-clés, mais de pousser ceux-ci de quelques positions.",
  )

  const lead = striking[0]
  return withVerdict(lines.join("\n"), {
    count: striking.length,
    kind: "opportunity",
    top: lead ? `top : « ${lead.query} » (pos. ${lead.position.toFixed(0)})` : undefined,
  })
}

export async function runSeoStrikingDistance(opts: { minImpressions?: number } = {}): Promise<SeoStrikingResult> {
  const emptyRange = { startDate: "", endDate: "" }
  if (!isGscConfigured()) {
    return {
      configured: false,
      range: emptyRange,
      strikingQueries: [],
      actionableQueries: [],
      totalStriking: 0,
      totalImpressionsAtStake: 0,
      offTopicExcluded: [],
      topPositionPages: [],
      countries: null,
      report: "GSC non configuré (variables d'environnement OAuth manquantes).",
    }
  }

  const range = gscDateRange(28, 3)
  const rows = await querySearchAnalytics({
    startDate: range.startDate,
    endDate: range.endDate,
    dimensions: ["query", "page"],
    rowLimit: 5000,
  })

  const floor = opts.minImpressions ?? MIN_IMPRESSIONS
  const allRanked: StrikingQuery[] = rows
    .filter((r) => r.position >= POSITION_MIN && r.position <= POSITION_MAX && r.impressions >= floor && r.keys.length >= 2)
    .map((r) => ({
      query: r.keys[0],
      page: r.keys[1],
      position: r.position,
      impressions: r.impressions,
      clicks: r.clicks,
      ctr: r.ctr,
      // Opportunity = impressions weighted by how close to the top 10 it is.
      opportunity: r.impressions * ((21 - r.position) / 21),
    }))
    .sort((a, b) => b.opportunity - a.opportunity)
  // Non-family queries out BEFORE the caps, so the top 25 and the agent's
  // pool refill with real ones, and the headline figure only counts these.
  const { kept: ranked, excluded: offTopicExcluded } = splitOffTopicQueries(allRanked)

  const striking = ranked.slice(0, MAX_REPORTED)
  const actionable = ranked.slice(0, MAX_ACTIONABLE)

  const totalImpressionsAtStake = striking.reduce((sum, q) => sum + q.impressions, 0)

  // Same window, country dimension only: complete totals (no anonymised-query
  // loss), so the francophone markets can be followed week over week.
  let countries: CountrySummary | null = null
  try {
    const countryRows = await querySearchAnalytics({
      startDate: range.startDate,
      endDate: range.endDate,
      dimensions: ["country"],
      rowLimit: 300,
    })
    countries = summarizeCountries(countryRows)
  } catch (error) {
    console.warn("[seo-striking-distance] country breakdown failed:", error)
  }

  return {
    configured: true,
    range,
    strikingQueries: striking,
    actionableQueries: actionable,
    totalStriking: ranked.length,
    totalImpressionsAtStake,
    offTopicExcluded,
    topPositionPages: selectTopPositionPages(rows),
    countries,
    report: buildReport(striking, range, totalImpressionsAtStake, offTopicExcluded),
  }
}

/** How many queries a run keeps in cron_logs for the weekly review. */
export const LOGGED_QUERIES = 50

export interface LoggedQuery {
  query: string
  /** Path only (« /media/movie:… »): the host is always ours. */
  page: string
  position: number
  impressions: number
  clicks: number
}

/**
 * The run's best opportunities in a compact, storable form (cron_logs
 * `details.topQueries`). The email only reached a human inbox, so the weekly
 * review had totals but no query, position or click to reason from, and could
 * not tell next week whether a change moved anything. Search Console already
 * aggregates and anonymises these queries; nothing here is per-visitor.
 */
export function toLoggedQueries(queries: StrikingQuery[], limit = LOGGED_QUERIES): LoggedQuery[] {
  return queries.slice(0, limit).map((q) => {
    let page = q.page
    try {
      page = new URL(q.page).pathname
    } catch {
      /* already a path */
    }
    return {
      query: q.query,
      page,
      position: Math.round(q.position * 10) / 10,
      impressions: q.impressions,
      clicks: q.clicks,
    }
  })
}
