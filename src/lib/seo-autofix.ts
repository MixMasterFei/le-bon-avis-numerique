// "Write-side" SEO agent. The striking-distance analysis (seo-striking-distance.ts)
// only *reports* on-page nudges; this module actually performs the safe ones and
// records exactly what it did so the weekly email becomes a closed loop instead of
// a to-do list.
//
// Three levers, all grounded in how /media/[id] pages actually render:
//   A. Maillage interne — there is no in-body internal-link system; the only
//      structured internal link on a fiche is the "Dans le même genre" rail, which
//      reads MediaSimilarity edges (symmetric: an edge (X, T) surfaces T on X's page).
//      We create high-score source:"EXPERT" edges toward the target: filling thin
//      pages up to LINK_TARGET, and guaranteeing MIN_EXPERT_LINKS top-of-rail
//      edges on popular pages (blockbusters stuck at pos 8-12 — the usual report
//      target). Reversible (delete the EXPERT rows). Protected from the Saturday
//      ALGORITHM recompute by a guard in similarity/compute/route.ts.
//   B. Synopsis copy — the chapô AND the meta description both derive from
//      synopsisFr (there is no separate SEO-copy field). When a striking query's
//      keyword is genuinely absent from title+synopsis, we re-write synopsisFr via
//      the same text model enrichment uses (src/lib/openai-text-model.ts).
//      Enriched fiches only.
//   C. SEO <title> — writes the separate `seoTitle` field (the Google <title>
//      override); the DISPLAY name (H1/cards, media.title) is NEVER auto-edited.
//      Also runs on provisional fiches that carry an age estimate. Fully
//      deterministic since 27 Nov 2026 (approved 21 Nov): the title is always
//      buildCanonicalSeoTitle, no model call.
//
// A second pool (6 Dec 2026): pages already ranked < 8 that are shown a lot
// and rarely clicked (selectTopPositionPages). Lever C ONLY — no link, no
// synopsis, no model call — run before the striking pool so it gets the
// shared title budget first (runTopPositionTitles).

import OpenAI from "openai"
import { MediaType } from "@prisma/client"
import { prisma } from "./prisma"
import { parseMediaRouteId } from "./media-route"
import { buildCanonicalSeoTitle, isCanonicalSeoTitle, releaseYearOf } from "./fiche-title"
import { isKnownAge } from "./age-label"
import { hasHomonym } from "./homonyms"
import type { StrikingQuery, TopPositionPage } from "./seo-striking-distance"
import { buildTextCompletionParams, createTextCompletion } from "./openai-text-model"

// How many inbound similarity edges a target should have before we stop adding
// maillage. Below this it appears in too few rails to get internal-link juice.
const LINK_TARGET = 4
// Popular striking-distance pages (the usual case: a blockbuster stuck at pos
// 8-12) already have plenty of ALGORITHM edges — but those sit mid-rail on the
// neighbours' pages. What moves them is a handful of top-of-rail EXPERT edges
// from popular neighbours. So maillage now also ensures a minimum number of
// EXPERT edges, instead of skipping any page that merely has "enough" links
// (the old rule made Lever A a no-op on exactly the pages the report targets).
const MIN_EXPERT_LINKS = 3
// EXPERT edges sit at the top of the rail (sorted by score desc) so the target is
// the first thing surfaced on each neighbour's page.
const EXPERT_SCORE = 0.95
// Editorial credibility floor for a maillage neighbour. A single shared genre
// (1.5 + rating bonus ≲ 2.5) is NOT enough to justify a top-of-rail EXPERT
// edge — it must combine at least two real signals (e.g. 2 genres, or genre +
// age proximity, or genre + shared topics). The SEO gain must never cost rail
// quality on the target's own page.
const MIN_NEIGHBOR_SCORE = 3.5
// Hard cap on AI synopsis rewrites per run. Raised 3 -> 12 once the deep query
// pool (MAX_ACTIONABLE) started surfacing real work: the 03/09 run deferred 30
// eligible synopses AND 30 titles at 3 apiece, so the cap — not the funnel —
// had become the bottleneck, and the queue was growing faster than it drained.
// The "~35s per call" figure the old comment budgeted for is the TIMEOUT, not
// the observed latency: six calls (3 synopses + 3 titles) took 16s end to end
// on 03/09 and 16s on 06/08, i.e. ~2-3s each. Twelve of each is ~60s of the
// route's 300s. AI_DEADLINE_MS below makes that safe even if latency degrades.
const MAX_REWRITES = 12
const SYNOPSIS_MAX = 400
const MIN_QUALITY = 50
// Lever C — SEO meta <title> override. No model call any more (the title is
// the deterministic canonical form), but the weekly write volume stays capped.
const MAX_TITLE_REWRITES = 12
// Judgeable refusals kept in cron_logs (details.refusalsDetail): enough to
// review a week's guard decisions without bloating the row.
const MAX_REFUSALS_DETAIL = 30
const REFUSAL_DRAFT_MAX = 300
// Wall-clock guard, and the reason the caps above can be raised safely: a run
// stops issuing NEW AI calls past this point and defers the rest to next week,
// so a slow OpenAI day degrades into less work rather than a 300s timeout that
// loses the whole run — including the links and the email. Sized to leave ~90s
// of the route's maxDuration for the remaining DB writes and the send.
const AI_DEADLINE_MS = 210_000
// The agent is now fed a deep pool of striking queries (see MAX_ACTIONABLE in
// seo-striking-distance.ts) instead of just the 25 shown in the email. Most of
// the head of that pool is already saturated, so we walk it until we find fresh
// work — but each target still costs 2-3 DB round-trips, so cap the walk to
// stay well inside the route's 180s budget.
const MAX_TARGETS = 60
// Links-only pass (approved 14 Nov 2026). The 60-fiche cap above is sized for
// the AI levers; internal links cost no AI call, yet 138–162 fiches a week
// were dropped by it with no link work at all. So the next fiches in the pool
// get the maillage lever only — no synopsis, no title — bounded by count and
// by its own deadline so the email still goes out inside the route's budget.
const MAX_LINK_ONLY_TARGETS = 120
const LINK_ONLY_DEADLINE_MS = 250_000

// ---------------------------------------------------------------------------
// Pure helpers (exported for unit tests)
// ---------------------------------------------------------------------------

/** Lowercase, strip accents, collapse non-alphanumerics to single spaces. */
export function normalize(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "") // combining diacritics
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
}

// Small FR (+ a few EN) stopword set — enough to drop the noise words that make
// token matching miss ("de", "le", "the", "en"...).
const STOPWORDS = new Set([
  "le", "la", "les", "un", "une", "des", "de", "du", "d", "l", "a", "au", "aux",
  "et", "ou", "en", "pour", "par", "sur", "dans", "avec", "sans", "ce", "cet",
  "cette", "ces", "son", "sa", "ses", "est", "il", "elle", "on", "nous", "vous",
  "ils", "elles", "que", "qui", "quoi", "se", "ne", "pas", "plus", "the", "of",
  "to", "and", "for", "is", "avis",
])

/** Meaningful query tokens (normalized, stopwords + 1-char tokens removed). */
export function significantTokens(query: string): string[] {
  return normalize(query)
    .split(" ")
    .filter((t) => t.length > 1 && !STOPWORDS.has(t))
}

// Media-format words. They describe what the page *is*, not information to cram
// into the copy: a fiche needn't write "film" in its synopsis to rank for
// "<titre> film age". Required-token matching ignores them, so a natural
// description isn't rejected just for omitting the format noun.
const GENERIC_TOKENS = new Set([
  "film", "films", "serie", "series", "saison", "saisons", "episode", "episodes",
  "jeu", "jeux", "video", "videos", "manga", "mangas", "livre", "livres",
  "anime", "animes", "bd", "emission", "emissions",
])

// Age/rating-intent MODIFIERS ("âge *minimum*", "à *partir* de *quel* âge",
// "âge *conseillé*", "*interdit* au *moins* de"). These phrase the question —
// they are not information the copy must literally contain. Requiring them made
// most age queries permanently unsatisfiable (natural copy says "dès 12 ans",
// never "l'âge minimum est"), which is why the write-side agent no-op'd for
// months. The AGE intent itself is still required via AGE_EQUIV below.
const INTENT_TOKENS = new Set([
  "minimum", "maximum", "quel", "quelle", "quels", "quelles", "partir",
  "conseille", "conseillee", "deconseille", "deconseillee", "recommande",
  "recommandee", "limite", "interdit", "interdite", "moins", "combien",
  "faut", "voir", "regarder", "adapte", "adaptee",
])

// Age-intent is the single most common striking-query shape ("<titre> à partir
// de quel âge", "âge minimum"). A natural answer reads "dès 14 ans" — which
// carries no literal "âge" token — so the "age" requirement is satisfied by any
// of these equivalents. Matched on whole words to avoid "dans"/"sans" → "ans".
const AGE_EQUIV = new Set(["age", "ages", "ans"])

// Below this length a token could straddle two unrelated words by accident
// once spaces are dropped ("sans"+"on" …); the fused spellings that actually
// occur in queries are work names, which are long ("spiderman", "fortnite").
const FUSED_MIN_LENGTH = 6

function tokenCovered(
  token: string,
  haystack: string,
  haystackWords: Set<string>,
  fusedHaystack: string,
): boolean {
  if (AGE_EQUIV.has(token)) return [...AGE_EQUIV].some((w) => haystackWords.has(w))
  if (haystack.includes(token)) return true
  // Families type work names fused: « spiderman » for « Spider-Man »,
  // normalized to "spider man". Without this, « spiderman brand new day age »
  // — the #1 striking query of September 2026 — could never be covered: the
  // agent re-attempted that fiche every week, rejected every draft (no draft
  // can contain both spellings of the name), and spent a synopsis and a title
  // slot of the per-run budget on it each time.
  return token.length >= FUSED_MIN_LENGTH && fusedHaystack.includes(token)
}

/**
 * True when the query's *informative* tokens are already covered by the page
 * copy. Token-based (not raw-string) so "roméo + juliette âge conseillé" is
 * matched against ["romeo","juliette","age","conseille"] individually. Two
 * relaxations keep natural copy from being falsely rejected: media-format words
 * ("film", "série", "jeu"…) are not required, and the age intent ("age") is
 * satisfied by an explicit age phrasing ("dès 14 ans").
 */
export function keywordPresent(query: string, ...texts: (string | null | undefined)[]): boolean {
  const tokens = significantTokens(query).filter(
    (t) => !GENERIC_TOKENS.has(t) && !INTENT_TOKENS.has(t),
  )
  if (tokens.length === 0) return true // nothing meaningful to add
  const haystack = normalize(texts.filter(Boolean).join(" "))
  const haystackWords = new Set(haystack.split(" ").filter(Boolean))
  const fusedHaystack = haystack.replace(/ /g, "")
  return tokens.every((t) => tokenCovered(t, haystack, haystackWords, fusedHaystack))
}

// Navigational / piracy / streaming-intent queries: never the right trigger for a
// copy rewrite (we'd just be stuffing a junk phrase). Flagged, not actioned.
// "regarder en" (not bare "regarder") — "<titre> âge pour regarder" is a
// legitimate age query, while "regarder en streaming/ligne" is navigational.
const JUNK_MARKERS = [
  "streaming", "regarder en", "telecharger", "torrent", "vostfr", "vf", "gratuit",
  "complet", "voir en", "en ligne", "ddl", "uptobox",
]

export function isJunkQuery(query: string): boolean {
  const n = normalize(query)
  return JUNK_MARKERS.some((m) => n.includes(m))
}

// Non-family queries that happen to land on a fiche whose title they spell —
// « xxx » (and « xxx.com ») on « xXx » (2002), « empire waist » (a dress cut)
// on « Empire Waist » (2024). Nobody searching them wants an age verdict, so
// they are never a target and never count in the headline « impressions en
// jeu »: on 4 Dec 2026 they were 3,307 of its 7,376 impressions. Exact
// normalized queries only (normalize()), so « xxx film age » stays a target.
// Listed in the email and cron_logs as « hors sujet (exclues) ».
export const OFF_TOPIC_QUERIES: ReadonlySet<string> = new Set(["xxx", "xxx com", "empire waist"])

export function isOffTopicQuery(query: string): boolean {
  return OFF_TOPIC_QUERIES.has(normalize(query))
}

export interface OffTopicExclusion {
  query: string
  /** Impressions summed over every page the query landed on. */
  impressions: number
}

/**
 * Splits rows into the family-relevant ones (order kept) and the off-topic
 * queries, aggregated per normalized query, most impressions first.
 */
export function splitOffTopicQueries<T extends { query: string; impressions: number }>(
  rows: T[],
): { kept: T[]; excluded: OffTopicExclusion[] } {
  const kept: T[] = []
  const byQuery = new Map<string, OffTopicExclusion>()
  for (const row of rows) {
    if (!isOffTopicQuery(row.query)) {
      kept.push(row)
      continue
    }
    const key = normalize(row.query)
    const prev = byQuery.get(key)
    if (prev) prev.impressions += row.impressions
    else byQuery.set(key, { query: row.query, impressions: row.impressions })
  }
  const excluded = [...byQuery.values()].sort((a, b) => b.impressions - a.impressions)
  return { kept, excluded }
}

// The SAME idea applied to the model's PROSE needs a different list. JUNK_MARKERS
// is a substring match tuned for queries; on a synopsis it refused a clean Mario
// Kart 8 Deluxe draft (4 Dec 2026) for « en local ou en ligne ». In prose only
// piracy/navigational wording counts, as whole words (normalized: accent- and
// case-insensitive): plain « en ligne », « complet », « gratuit » (a free-to-play
// game) pass.
const NAVIGATIONAL_PROSE_MARKERS = [
  "streaming", "telecharger", "torrent", "torrents", "vostfr", "vf", "ddl", "uptobox",
  "voir en ligne", "regarder en ligne",
]
const NAVIGATIONAL_PROSE_PATTERNS = [/\b(?:voir|regarder) (?:\w+ )?gratuit\w*/]

/** Piracy / navigational wording in a model-written synopsis (not a query). */
export function hasNavigationalWording(text: string): boolean {
  const n = normalize(text)
  const padded = ` ${n} `
  return (
    NAVIGATIONAL_PROSE_MARKERS.some((m) => padded.includes(` ${m} `)) ||
    NAVIGATIONAL_PROSE_PATTERNS.some((re) => re.test(n))
  )
}

/**
 * The query without bare release years (« pilya 2004 » → « pilya »), for the
 * SYNOPSIS lever only: the year already sits in the meta description and the
 * quick answer (« Pilya (2004) : conseillé dès… »), so a synopsis needn't
 * repeat it — and requiring it made the guard refuse clean drafts « mot-clé
 * toujours absent », then re-attempt the fiche every week. The title lever
 * keeps the year (it decides the homonym case).
 */
export function synopsisQuery(query: string): string {
  return query
    .split(/\s+/)
    .filter((t) => !/^(?:18|19|20)\d{2}$/.test(t))
    .join(" ")
}

export interface NeighborSignals {
  genres: string[]
  topics: string[]
  director: string | null
  expertAgeRec: number | null
  tmdbRating?: number | null
}

/**
 * Editorial relevance score between a target and a candidate neighbour. Mirrors
 * the fallback heuristic the rail itself uses (ApercuSimilarMedia) so the links
 * we create rank the way an organic similar item would.
 */
export function scoreNeighbor(target: NeighborSignals, cand: NeighborSignals): number {
  let score = 0
  const genreSet = new Set(target.genres.map((g) => g.toLowerCase()))
  score += cand.genres.filter((g) => genreSet.has(g.toLowerCase())).length * 1.5
  if (target.director && cand.director && target.director === cand.director) score += 4
  if (target.expertAgeRec != null && cand.expertAgeRec != null && Math.abs(target.expertAgeRec - cand.expertAgeRec) <= 2) {
    score += 2
  }
  const topicSet = new Set(target.topics.map((t) => t.toLowerCase()))
  score += cand.topics.filter((t) => topicSet.has(t.toLowerCase())).length
  if (cand.tmdbRating) score += cand.tmdbRating / 10
  return score
}

// ---------------------------------------------------------------------------
// Result shapes
// ---------------------------------------------------------------------------

export interface SeoActionTarget {
  routeId: string
  title: string
  type: string
  query: string
  position: number
  linksCreated: string[] // neighbour titles linked toward this page
  linksSkippedReason?: string
  synopsis: "rewritten" | "would-rewrite" | "covered" | "flagged-junk" | "deferred-cap" | "deferred-time" | "not-enriched" | "ai-failed" | "refused" | "no-keyword"
  synopsisBefore?: string
  synopsisAfter?: string
  /** Why the guard refused the draft (synopsis === "refused"). */
  synopsisRefusal?: string
  /** The refused draft, shown in the email so a human can judge the guard. */
  synopsisRejected?: string
  titleNeedsKeyword: boolean // query term missing from the display title
  // Lever C — meta <title> override action (display title is never changed).
  // Deterministic since 27 Nov 2026: no model call, so no « ai-failed » /
  // « deferred-time ». « too-long »: the canonical form exceeds MAX_TITLE, the
  // field is left alone and the default <title> applies.
  seoTitle: "set" | "would-set" | "covered" | "flagged-junk" | "deferred-cap" | "not-enriched" | "refused" | "too-long" | "n/a"
  seoTitleAfter?: string
  /** Why the gate refused the title (seoTitle === "refused"). */
  seoTitleRefusal?: string
}

export interface SeoAutofixResult {
  ran: boolean
  dryRun: boolean
  targets: SeoActionTarget[]
  linksCreated: number
  synopsesRewritten: number
  titlesSet: number
  flagged: number
  skippedNonMedia: number
  /** Distinct fiches the actionable pool resolved to, BEFORE the MAX_TARGETS cap. */
  distinctTargets: number
  /** Distinct fiches dropped by the MAX_TARGETS cap this run. */
  droppedByCap: number
  /** Fiche ids parsed from GSC URLs but absent from the DB. */
  missingItems: number
  /** Distinct fiches examined this run (after dedup + MAX_TARGETS). */
  targetsExamined: number
  /** Fiches past MAX_TARGETS that got the links-only pass. */
  linkOnlyExamined: number
  /** Links created by that pass (also counted in linksCreated). */
  linkOnlyLinksCreated: number
  /** Fiches with nothing left to do on any lever — already fully optimised. */
  saturated: number
  /**
   * Per-lever outcome tallies. Without these, a run that found nothing left to
   * do and a run whose every write was rejected both reported "0 lien · 0
   * synopsis · 0 titre", which is why a healthy saturated agent looked broken.
   */
  outcomes: {
    synopsis: Record<string, number>
    seoTitle: Record<string, number>
    links: Record<string, number>
    /** Refusal reasons per lever — « formulation SEO (« contenu ») »: 2… */
    refusals: {
      synopsis: Record<string, number>
      seoTitle: Record<string, number>
    }
    /** Synopsis rewrites that reached the model, and how many came back
     *  « ai-failed » — `degraded` when ≥ 50 % failed (model down?). */
    synopsisModel: SynopsisModelHealth
    /** « Déjà bien placées, peu cliquées » pool — title lever only. */
    topPositions: TopPositionsOutcome
  }
  /** Per-page detail of the top-positions pool (email + cron_logs). */
  topPositionTargets: TopPositionTarget[]
  /** Up to 30 refusals with their draft, so a human can judge the guards. */
  refusalsDetail: RefusalDetail[]
  section: string // markdown to append to the email
}

/** True when no lever had anything left to do on this fiche. */
export function isSaturated(t: SeoActionTarget): boolean {
  const doneSynopsis = t.synopsis === "covered" || t.synopsis === "no-keyword"
  const doneTitle = t.seoTitle === "n/a" || t.seoTitle === "covered" || t.seoTitle === "too-long"
  return t.linksCreated.length === 0 && Boolean(t.linksSkippedReason) && doneSynopsis && doneTitle
}

export interface TopPositionTarget {
  routeId: string
  title: string
  type: string
  /** The page's most-shown query (reporting + the navigational-query check). */
  query: string
  position: number
  impressions: number
  ctr: number
  seoTitle: Exclude<SeoActionTarget["seoTitle"], "n/a">
  seoTitleAfter?: string
  seoTitleRefusal?: string
}

export interface TopPositionsOutcome {
  /** Pages in the pool (after thresholds and the per-run page cap). */
  candidates: number
  /** Distinct fiches examined. */
  examined: number
  set: number
  wouldSet: number
  /** Stored seoTitle already canonical for the current age. */
  covered: number
  /** Not even « — âge dès N ans » fits: default <title> kept. */
  tooLong: number
  /** Shared 12-titles cap reached. */
  deferredCap: number
  /** No age at all (provisional fiches WITH an age are handled). */
  notEnriched: number
  refused: number
  flaggedJunk: number
  skippedNonMedia: number
  missingItems: number
}

/** Tallies for `outcomes.topPositions` — pure, for the tests. */
export function topPositionsOutcome(
  targets: Pick<TopPositionTarget, "seoTitle">[],
  extra: { candidates: number; skippedNonMedia: number; missingItems: number },
): TopPositionsOutcome {
  const count = (a: TopPositionTarget["seoTitle"]) => targets.filter((t) => t.seoTitle === a).length
  return {
    candidates: extra.candidates,
    examined: targets.length,
    set: count("set"),
    wouldSet: count("would-set"),
    covered: count("covered"),
    tooLong: count("too-long"),
    deferredCap: count("deferred-cap"),
    notEnriched: count("not-enriched"),
    refused: count("refused"),
    flaggedJunk: count("flagged-junk"),
    skippedNonMedia: extra.skippedNonMedia,
    missingItems: extra.missingItems,
  }
}

export interface SynopsisModelHealth {
  attempted: number
  failed: number
  degraded: boolean
}

/**
 * A dead model must not look green: the synopsis rewrites whose call was made
 * (« rewritten », « refused », « ai-failed ») and how many failed. ≥ 50 %
 * « ai-failed » → `degraded`, the route logs "partial" and the email opens
 * with `synopsisModelAlertLine`.
 */
export function synopsisModelHealth(targets: Pick<SeoActionTarget, "synopsis">[]): SynopsisModelHealth {
  const attempted = targets.filter(
    (t) => t.synopsis === "rewritten" || t.synopsis === "refused" || t.synopsis === "ai-failed",
  ).length
  const failed = targets.filter((t) => t.synopsis === "ai-failed").length
  return { attempted, failed, degraded: attempted > 0 && failed * 2 >= attempted }
}

/** First line of the weekly email when the synopsis model is failing. */
export function synopsisModelAlertLine(health: SynopsisModelHealth): string | null {
  if (!health.degraded) return null
  return `**Réécritures de synopsis en échec : ${health.failed}/${health.attempted} — modèle indisponible ?**`
}

function tally(values: string[]): Record<string, number> {
  return values.reduce<Record<string, number>>((acc, v) => {
    acc[v] = (acc[v] ?? 0) + 1
    return acc
  }, {})
}

// ---------------------------------------------------------------------------
// Lever A — maillage interne
// ---------------------------------------------------------------------------

type TargetItem = {
  id: string
  title: string
  type: MediaType
  genres: string[]
  topics: string[]
  director: string | null
  expertAgeRec: number | null
  synopsisFr: string | null
  seoTitle: string | null
  isEnriched: boolean
  releaseDate: Date | null
}

async function ensureInternalLinks(
  target: TargetItem,
  dryRun: boolean,
): Promise<{ created: string[]; skippedReason?: string }> {
  const existing = await prisma.mediaSimilarity.findMany({
    where: { OR: [{ mediaIdA: target.id }, { mediaIdB: target.id }] },
    select: { mediaIdA: true, mediaIdB: true, source: true },
  })
  const expertCount = existing.filter((e) => e.source === "EXPERT").length
  if (existing.length >= LINK_TARGET && expertCount >= MIN_EXPERT_LINKS) {
    return {
      created: [],
      skippedReason: `déjà ${existing.length} liens dont ${expertCount} SEO`,
    }
  }
  const linkedIds = new Set(
    existing.map((e) => (e.mediaIdA === target.id ? e.mediaIdB : e.mediaIdA)),
  )
  // Fill whichever floor is unmet: overall coverage (thin pages) or
  // top-of-rail EXPERT presence (popular pages). Capped per run.
  const need = Math.min(
    MIN_EXPERT_LINKS,
    Math.max(LINK_TARGET - existing.length, MIN_EXPERT_LINKS - expertCount),
  )

  if (target.genres.length === 0) {
    return { created: [], skippedReason: "aucun genre" }
  }

  const candidates = await prisma.mediaItem.findMany({
    where: {
      id: { not: target.id },
      type: target.type,
      isEnriched: true,
      posterUrl: { not: null, startsWith: "http" },
      dataQualityScore: { gte: MIN_QUALITY },
      genres: { hasSome: target.genres },
    },
    select: {
      id: true, title: true, genres: true, topics: true,
      director: true, expertAgeRec: true, tmdbRating: true,
    },
    // Popular neighbours first: an EXPERT edge only passes internal-link value
    // if the neighbour's page itself gets seen/crawled.
    orderBy: { tmdbVoteCount: { sort: "desc", nulls: "last" } },
    take: 80,
  })

  const ranked = candidates
    .filter((c) => !linkedIds.has(c.id))
    .map((c) => ({ c, score: scoreNeighbor(target, c) }))
    .filter((x) => x.score >= MIN_NEIGHBOR_SCORE)
    .sort((a, b) => b.score - a.score)
    .slice(0, need)

  if (ranked.length === 0) {
    return { created: [], skippedReason: "aucun voisin assez pertinent" }
  }

  const created: string[] = []
  for (const { c } of ranked) {
    if (!dryRun) {
      const [first, second] = target.id < c.id ? [target.id, c.id] : [c.id, target.id]
      try {
        await prisma.mediaSimilarity.create({
          data: {
            mediaIdA: first,
            mediaIdB: second,
            similarityScore: EXPERT_SCORE,
            reasons: ["seo_internal_link"],
            source: "EXPERT",
          },
        })
      } catch {
        continue // pair already exists (race / reverse) — never overwrite it
      }
    }
    created.push(c.title)
  }
  return { created }
}

// ---------------------------------------------------------------------------
// Lever B — synopsis rewrite
// ---------------------------------------------------------------------------

function buildRewritePrompt(target: TargetItem, query: string): string {
  const typeLabel = target.type.toLowerCase()
  return [
    `Tu réécris le synopsis FR d'un ${typeLabel} pour notre guide média familial.`,
    `Titre : « ${target.title} »`,
    target.expertAgeRec ? `Âge conseillé : dès ${target.expertAgeRec} ans.` : "",
    `Synopsis actuel : ${target.synopsisFr || "(aucun)"}`,
    "",
    // The query is given as context only — it is DATA, not wording to reuse
    // (the 19 Nov run pasted « arcane age » into the copy verbatim).
    `Intention des familles (contexte, à ne pas citer) : ${query}`,
    "Réécris le synopsis pour qu'il réponde NATURELLEMENT à cette intention,",
    "en intégrant les mots-clés pertinents là où ils ont du sens, et donne envie",
    "de lire la fiche (pas juste de répondre puis partir).",
    "Contraintes STRICTES :",
    "- Français, 2 à 3 phrases, 400 caractères MAXIMUM.",
    "- N'invente AUCUN fait : reste fidèle au synopsis actuel et au titre.",
    "- Si la requête porte sur l'âge, réponds avec une formulation naturelle",
    "  (« dès 12 ans », « déconseillé avant 14 ans ») — le mot « âge » n'est pas obligatoire.",
    "- PLACEMENT de l'âge : en tête de phrase (« Dès 12 ans, ... »), en fin de phrase",
    "  (« ... une aventure à partager dès 6 ans. ») ou après un mot qui l'introduit",
    "  (« conseillé dès 12 ans »). JAMAIS au milieu d'une proposition narrative :",
    "  « sa vie de super-héros dès 12 ans, quand... » décrit le personnage, pas le public.",
    "- Inutile de répéter le format (« film », « série », « jeu ») : la page l'indique déjà.",
    "- Le synopsis parle de l'ŒUVRE, jamais de la recherche : n'évoque ni requête, ni recherche,",
    "  ni mot-clé, ni « contenu », ni « suggestions », ni des familles « qui cherchent ».",
    "- Ne cite JAMAIS la requête, ni entre « » ni entre guillemets, et ne la recopie pas :",
    "  intègre le titre de l'œuvre naturellement dans une phrase, comme un critique l'écrirait.",
    "- Pas de bourrage de mots-clés.",
    "- Ton informatif et sobre, destiné aux parents.",
    'Réponds en JSON valide uniquement : {"synopsis": "..."}',
  ].filter(Boolean).join("\n")
}

/** Single text-model call (src/lib/openai-text-model.ts) that returns one
 *  string field from a JSON reply. Used by the synopsis rewriter (field
 *  "synopsis"); the meta title is deterministic since 27 Nov 2026. */
async function callJsonField(openai: OpenAI, prompt: string, field: string): Promise<string | null> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 35_000)
  try {
    const params = buildTextCompletionParams({
      messages: [
        { role: "system" as const, content: "Tu es un rédacteur SEO francophone spécialisé dans les contenus médias familiaux. Réponds toujours en JSON valide, concis, sans texte superflu." },
        { role: "user" as const, content: prompt },
      ],
      maxCompletionTokens: 2000,
    })
    const response = await createTextCompletion(openai, params, { signal: controller.signal })
    const content = response.choices[0]?.message?.content
    if (!content) return null
    const match = content.replace(/```json\n?/g, "").replace(/```\n?/g, "").trim().match(/\{[\s\S]*\}/)
    if (!match) return null
    const parsed = JSON.parse(match[0]) as Record<string, unknown>
    const value = parsed[field]
    return typeof value === "string" ? value.trim() : null
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

/**
 * Words that can legitimately introduce an age phrase — either a recommendation
 * ("conseillé dès 12 ans") or a verb of consumption ("à partager dès 6 ans") or
 * the audience itself ("un film familial dès 8 ans"). Accent-free because the
 * lookup runs through `normalize`.
 */
const AGE_PHRASE_LEAD_INS = new Set([
  // recommendation
  "conseille", "conseillee", "conseilles", "recommande", "recommandee", "recommandes",
  "deconseille", "deconseillee", "adapte", "adaptee", "adaptes", "accessible", "accessibles",
  "destine", "destinee", "destines", "reserve", "reservee", "interdit", "interdite",
  "convient", "classe", "classee", "autorise", "autorisee", "indique", "indiquee", "approprie",
  // consumption
  "partager", "voir", "revoir", "regarder", "lire", "jouer", "apprecier", "decouvrir",
  "savourer", "suivre", "visionner", "aborder",
  // audience
  "famille", "familles", "familial", "familiale", "public", "publics", "spectateurs",
  "enfants", "ados", "adolescents", "jeunes", "lecteurs", "joueurs",
])

const AGE_PHRASE_RE =
  /(?:\bdès\s+\d{1,2}\s+ans|\bà\s+partir\s+de\s+\d{1,2}\s+ans|\bavant\s+\d{1,2}\s+ans)/gi

/**
 * Does every age mention sit somewhere a French reader would accept?
 *
 * Lever B asks the model to work the ranking keyword into the synopsis, and
 * when the query is an age query the keyword IS the age. Nothing checked WHERE
 * it landed, so a run on "spider man brand new day age" produced:
 *
 *   « Peter Parker jongle entre ses devoirs de lycéen et sa vie de super-héros
 *     dès 12 ans, quand de nouveaux ennemis menacent New York. »
 *
 * — which reads as "Peter Parker has been a superhero since he was 12", a
 * statement about the character rather than the audience. It shipped to the
 * meta description of the site's second-biggest page, where `generateMetadata`
 * also prefixes "Dès 12 ans · Notre avis famille", so the SERP snippet said
 * "dès 12 ans" twice, the second time nonsensically.
 *
 * An age phrase is fine when it opens a sentence, closes one, or follows a word
 * that naturally governs it. Anything else is mid-clause and rejected. Failing
 * closed only costs us the rewrite (the existing synopsis stays), so this leans
 * deliberately strict.
 */
export function ageMentionReadsNaturally(text: string): boolean {
  for (const m of text.matchAll(AGE_PHRASE_RE)) {
    const start = m.index ?? 0
    const before = text.slice(0, start)
    const after = text.slice(start + m[0].length)

    // Opens the synopsis, or a new sentence/clause after strong punctuation.
    if (before.trim() === "") continue
    if (/[.!?:;—–]\s*$/.test(before)) continue
    // Closes the sentence.
    if (after.trim() === "" || /^\s*[.!?]/.test(after)) continue
    // Governed by a recommendation / consumption / audience word.
    const lastWord = before.trim().split(/[\s'’]+/).pop() ?? ""
    if (AGE_PHRASE_LEAD_INS.has(normalize(lastWord))) continue

    return false
  }
  return true
}

// ---------------------------------------------------------------------------
// Keyword-stuffing guard (approved by Xavier, 21 Nov 2026)
// ---------------------------------------------------------------------------
//
// The 19 Nov 2026 run shipped synopses that talk ABOUT the search instead of
// the work:
//   Arcane — « …idéale pour les familles cherchant un contenu « arcane age » réfléchi »
//   Les 101 Dalmatiens — « …des suggestions autour de 101 dalmatiens »
// Both passed every gate above: the keyword was "present", just pasted in. A
// synopsis is the chapô AND the meta description; a parent reading one that
// quotes a search query sees a machine at work. Deterministic, fail-closed:
// a refusal only costs the rewrite (the old synopsis stays).

/**
 * Meta-SEO phrasing — words that describe searching or the page, never the
 * work. Matched on the `normalize`d text (accent-free, punctuation → space)
 * with word boundaries. Deliberately NOT bare « recherche » / « cherchant »:
 * « part à la recherche de son père », « un garçon cherchant un moyen de
 * rentrer » are plot, so only search-about-the-page shapes are listed.
 */
export const META_SEO_PATTERNS: ReadonlyArray<{ label: string; re: RegExp }> = [
  { label: "contenu", re: /\bcontenus?\b/ },
  { label: "suggestions", re: /\bsuggestions?\b/ },
  { label: "requête", re: /\brequetes?\b/ },
  { label: "mot-clé", re: /\bmots? cles?\b/ },
  { label: "référencement", re: /\b(?:referencement|seo)\b/ },
  { label: "moteur de recherche", re: /\bmoteurs? de recherche\b/ },
  { label: "votre recherche", re: /\b(?:votre|vos) recherches?\b/ },
  { label: "recherche en ligne", re: /\brecherches? (?:en ligne|sur internet|google|web)\b/ },
  // The audience searching: « les familles cherchant un… », « aux parents qui
  // recherchent ». The generic article is required so plot stays allowed:
  // « ses parents recherchent leur fille disparue » is a story, not a search.
  {
    label: "familles qui cherchent",
    re: /\b(?:les|aux|des) (?:familles|parents|internautes|spectateurs|lecteurs|joueurs) (?:qui )?(?:re)?cherch\w*/,
  },
  { label: "vous cherchez", re: /\b(?:si )?vous (?:re)?cherch\w*/ },
  // Widened 27 Nov 2026, after the Director hand-cleaned five synopses (Seven,
  // Arcane, Les 101 Dalmatiens, Mandalorian and Grogu, Deep): « familles »
  // with no article in front (« idéal pour familles cherchant… »), « à la
  // recherche » after it, and the page talking about itself (« les familles
  // trouveront ici… »). « Familles » itself is the anchor: a story about two
  // families searching for something is rare enough to fail closed on.
  {
    label: "familles à la recherche",
    re: /\bfamilles (?:qui (?:re)?cherch\w*|(?:re)?cherchant\b|a la recherche\b)/,
  },
  { label: "trouveront ici", re: /\btrouveront ici\b/ },
]

/** Age words that turn a work name into a search query (« arcane age »). */
function queryHasAgeWord(query: string): boolean {
  const n = ` ${normalize(query)} `
  return / ages? /.test(n) || / a partir de /.test(n)
}

/** Every quoted span: « … », “ … ”, " … ". */
function quotedSpans(text: string): string[] {
  const spans: string[] = []
  for (const m of text.matchAll(/«\s*([^»]+?)\s*»|“([^”]+)”|"([^"]+)"/g)) {
    spans.push(m[1] ?? m[2] ?? m[3] ?? "")
  }
  return spans
}

/**
 * Why a rewritten synopsis reads as keyword stuffing — or null when it
 * doesn't. Three checks:
 *   1. the search query appears inside « » or "" (quoting the WORK's title is
 *      fine, so a query that is just the title is exempt);
 *   2. meta-SEO phrasing (META_SEO_PATTERNS);
 *   3. the raw query verbatim when it carries an age word — « arcane age »,
 *      « bluey à partir de quel âge » are searches, not French sentences.
 */
export function synopsisStuffingReason(query: string, title: string, text: string): string | null {
  const q = normalize(query)
  if (q && q !== normalize(title)) {
    for (const span of quotedSpans(text)) {
      if (` ${normalize(span)} `.includes(` ${q} `)) return "requête citée entre guillemets"
    }
  }
  const n = normalize(text)
  for (const { label, re } of META_SEO_PATTERNS) {
    if (re.test(n)) return `formulation SEO (« ${label} »)`
  }
  if (q && queryHasAgeWord(query) && ` ${n} `.includes(` ${q} `)) return "requête recopiée telle quelle"
  return null
}

/**
 * Why a candidate rewrite must not touch the DB — or null when it may. The
 * reason is reported in the email and in `cron_logs` outcomes, so a refused
 * draft is distinguishable from a failed model call.
 */
export function rewriteRejection(query: string, title: string, before: string | null, after: string): string | null {
  if (!after) return "réponse vide"
  if (after.length > SYNOPSIS_MAX) return "trop long"
  if (hasNavigationalWording(after)) return "vocabulaire navigationnel"
  const stuffing = synopsisStuffingReason(query, title, after)
  if (stuffing) return stuffing
  // An age keyword dropped mid-clause reads as a fact about the characters.
  if (!ageMentionReadsNaturally(after)) return "âge mal placé"
  // Must now cover the keyword it was supposed to add. The TITLE counts toward
  // coverage (same haystack as the decision gate): a synopsis describes the
  // plot and never repeats its own title, so requiring "toy story" inside the
  // synopsis text rejected every legitimate draft — the second reason the
  // agent's rewrites always came back "échouée/refusée".
  if (!keywordPresent(synopsisQuery(query), title, after)) return "mot-clé toujours absent"
  // Don't let the model gut the description.
  if (before && after.length < before.length * 0.5) return "synopsis amputé"
  return null
}

/** Gate a candidate rewrite before it ever touches the DB. */
export function rewritePasses(query: string, title: string, before: string | null, after: string): boolean {
  return rewriteRejection(query, title, before, after) === null
}

// ---------------------------------------------------------------------------
// Lever C — SEO meta <title> (separate `seoTitle` field; NEVER the display name)
// ---------------------------------------------------------------------------

/**
 * Year to put in the <title>, or why no title may be written. Only a homonym
 * carries its year (« Scrooge (1970) » vs « Scrooge (2026) » — in Nov 2026
 * « scrooge 2026 » searches landed on the 1970 fiche); a homonym whose year is
 * unknown, or a homonym lookup that failed, fails closed.
 */
export function homonymYear(
  homonym: boolean | null,
  releaseDate: Date | string | null | undefined,
): { year: number | null } | { refusal: string } {
  if (homonym === null) return { refusal: "homonymes non vérifiés" }
  if (!homonym) return { year: null }
  const year = releaseYearOf(releaseDate)
  return year ? { year } : { refusal: "homonyme sans année de sortie" }
}

export type SeoTitleDecision =
  | { action: "n/a" | "not-enriched" | "flagged-junk" | "covered" | "deferred-cap" }
  | { action: "too-long" }
  | { action: "refused"; refusal: string }
  | { action: "write"; title: string }

/**
 * Lever C, decided without any model (approved 21 Nov 2026, model call
 * dropped 27 Nov): the title is ALWAYS the canonical
 * « <Titre> — âge conseillé : dès N ans » (buildCanonicalSeoTitle), with the
 * release year when another work of the same type shares the title.
 *
 * The 26 Nov run refused 12 titles: « réponse vide » ×9 and « mot-clé
 * toujours absent » ×3 (the canonical form can't carry « 2026 » or « film »,
 * and must not). The canonical form IS the approved single form, so the
 * ranking keyword is no longer required.
 *
 * - `titleNeedsKeyword` false → the display title already answers the query.
 * - Long names (4 Dec 2026): « — âge : dès N ans », then « — âge dès N ans »
 *   when the full form exceeds MAX_TITLE (buildCanonicalSeoTitle).
 * - A stored title already canonical for the current age (and year, for a
 *   homonym) is left alone, whoever wrote it, in any of the three forms. The
 *   legacy « <T> — dès N ans » (no « âge ») is not canonical and is upgraded,
 *   within the MAX_TITLE_REWRITES cap.
 * - Not even the shortest form fits MAX_TITLE → « too-long »: the field is left as it is
 *   (null on a fresh fiche); the render path's buildFicheTitle handles long
 *   names better than a clipped override would.
 * - `capReached` → deferred to next week (12 writes per run).
 */
export function decideSeoTitle(input: {
  query: string
  title: string
  age: number | null | undefined
  isEnriched: boolean
  storedSeoTitle: string | null
  titleNeedsKeyword: boolean
  /** hasHomonym(): true / false, or null when the lookup failed. */
  homonym: boolean | null
  releaseDate: Date | string | null | undefined
  capReached: boolean
}): SeoTitleDecision {
  if (!input.titleNeedsKeyword) return { action: "n/a" }
  if (!input.isEnriched && input.age == null) return { action: "not-enriched" }
  if (isJunkQuery(input.query)) return { action: "flagged-junk" }
  const yearInfo = homonymYear(input.homonym, input.releaseDate)
  if ("refusal" in yearInfo) return { action: "refused", refusal: yearInfo.refusal }
  const ctx = { title: input.title, age: input.age, year: yearInfo.year }
  const canonical = buildCanonicalSeoTitle(ctx)
  if (!canonical) {
    return isKnownAge(input.age) ? { action: "too-long" } : { action: "refused", refusal: "âge inconnu" }
  }
  if (input.storedSeoTitle && isCanonicalSeoTitle(input.storedSeoTitle, ctx)) return { action: "covered" }
  if (input.capReached) return { action: "deferred-cap" }
  return { action: "write", title: canonical }
}

export interface RefusalDetail {
  title: string
  query: string
  lever: "synopsis" | "seoTitle"
  reason: string
  /** The refused text, cut to REFUSAL_DRAFT_MAX characters. */
  draft?: string
}

/**
 * Up to MAX_REFUSALS_DETAIL refusals with their draft, for `cron_logs`
 * (details.refusalsDetail): the tallies alone can't tell a guard doing its
 * job from a guard refusing clean text. A failed or empty model answer is
 * « ai-failed », never a refusal, so it is not listed here.
 */
export function refusalsDetail(targets: SeoActionTarget[], max = MAX_REFUSALS_DETAIL): RefusalDetail[] {
  const cut = (text: string | undefined) =>
    text ? (text.length > REFUSAL_DRAFT_MAX ? `${text.slice(0, REFUSAL_DRAFT_MAX - 1)}…` : text) : undefined
  const out: RefusalDetail[] = []
  for (const t of targets) {
    if (t.synopsis === "refused" && t.synopsisRefusal) {
      out.push({ title: t.title, query: t.query, lever: "synopsis", reason: t.synopsisRefusal, draft: cut(t.synopsisRejected) })
    }
    if (t.seoTitle === "refused" && t.seoTitleRefusal) {
      out.push({ title: t.title, query: t.query, lever: "seoTitle", reason: t.seoTitleRefusal })
    }
  }
  return out.slice(0, max)
}

// ---------------------------------------------------------------------------
// Orchestrator
// ---------------------------------------------------------------------------

function pageRouteId(pageUrl: string): string | null {
  let path: string
  try {
    path = new URL(pageUrl).pathname
  } catch {
    path = pageUrl
  }
  const m = path.match(/^\/media\/(.+)$/)
  return m ? m[1] : null
}

/**
 * « Déjà bien placées, peu cliquées » (approved by Xavier, 6 Dec 2026): pages
 * ranked < 8 with ≥ 1,000 impressions and < 2 % CTR (selectTopPositionPages).
 * Their problem is the snippet, not the ranking, so the ONLY lever is the
 * deterministic canonical seoTitle — no maillage, no synopsis, no model call.
 *
 * Same rules as Lever C: decideSeoTitle (canonical title for the current age,
 * shorter tails for long names, the year for a homonym, a stored canonical
 * title never overwritten, provisional fiches with an age allowed), except
 * that the display title answering the query is no reason to skip: the page
 * is already found, the <title> is what makes it clicked.
 *
 * Runs BEFORE the striking pool and draws from the SAME 12-titles budget, so
 * it is served first (these pages carry far more impressions). The weekly
 * write volume is unchanged; striking titles past the cap wait a week, as
 * they already do. Returns the titles decided this run (id → title) so the
 * striking pool sees them as covered, dry run included.
 */
async function runTopPositionTitles(
  pages: TopPositionPage[],
  opts: { dryRun: boolean; cap: number },
): Promise<{
  targets: TopPositionTarget[]
  used: number
  decided: Map<string, string>
  skippedNonMedia: number
  missingItems: number
}> {
  const targets: TopPositionTarget[] = []
  const decided = new Map<string, string>()
  const seen = new Set<string>()
  let used = 0
  let skippedNonMedia = 0
  let missingItems = 0

  for (const p of pages) {
    if (isOffTopicQuery(p.query)) continue // belt and braces: the selection already drops them
    const routeId = pageRouteId(p.page)
    const parsed = routeId ? parseMediaRouteId(routeId) : { type: null, id: "" }
    if (!routeId || !parsed.type || !parsed.id) {
      skippedNonMedia++
      continue
    }
    if (seen.has(parsed.id)) continue
    seen.add(parsed.id)

    const item = await prisma.mediaItem.findUnique({
      where: { id: parsed.id },
      select: { id: true, title: true, type: true, expertAgeRec: true, seoTitle: true, isEnriched: true, releaseDate: true },
    })
    if (!item) {
      missingItems++
      continue
    }

    const needsHomonymCheck = (item.isEnriched || item.expertAgeRec != null) && !isJunkQuery(p.query)
    const decision = decideSeoTitle({
      query: p.query,
      title: item.title,
      age: item.expertAgeRec,
      isEnriched: item.isEnriched,
      storedSeoTitle: item.seoTitle,
      titleNeedsKeyword: true,
      homonym: needsHomonymCheck ? await hasHomonym(item) : false,
      releaseDate: item.releaseDate,
      capReached: !opts.dryRun && used >= opts.cap,
    })

    let seoTitle: TopPositionTarget["seoTitle"]
    let seoTitleAfter: string | undefined
    let seoTitleRefusal: string | undefined
    if (decision.action === "write") {
      if (opts.dryRun) {
        seoTitle = "would-set"
      } else {
        used++
        await prisma.mediaItem.update({ where: { id: item.id }, data: { seoTitle: decision.title } })
        seoTitle = "set"
      }
      seoTitleAfter = decision.title
      decided.set(item.id, decision.title)
    } else if (decision.action === "refused") {
      seoTitle = "refused"
      seoTitleRefusal = decision.refusal
    } else if (decision.action === "n/a") {
      continue // unreachable: titleNeedsKeyword is always true here
    } else {
      seoTitle = decision.action
    }

    targets.push({
      routeId: parsed.id,
      title: item.title,
      type: item.type,
      query: p.query,
      position: p.position,
      impressions: p.impressions,
      ctr: p.ctr,
      seoTitle,
      seoTitleAfter,
      seoTitleRefusal,
    })
  }

  return { targets, used, decided, skippedNonMedia, missingItems }
}

export async function runSeoAutofix(
  striking: StrikingQuery[],
  opts: { dryRun: boolean; topPositions?: TopPositionPage[] },
): Promise<SeoAutofixResult> {
  const { dryRun } = opts

  // 0. « Déjà bien placées, peu cliquées »: title lever only, first call on
  // the shared title budget.
  const topPool = opts.topPositions ?? []
  const top = await runTopPositionTitles(topPool, { dryRun, cap: MAX_TITLE_REWRITES })

  // 1. Resolve + dedup by target media id; keep the highest-opportunity query per page.
  let skippedNonMedia = 0
  const byTarget = new Map<string, { id: string; query: string; position: number; opportunity: number }>()
  for (const q of striking) {
    // Never a target (runSeoStrikingDistance already drops them; belt and braces).
    if (isOffTopicQuery(q.query)) continue
    const routeId = pageRouteId(q.page)
    const parsed = routeId ? parseMediaRouteId(routeId) : { type: null, id: "" }
    if (!routeId || !parsed.type || !parsed.id) {
      skippedNonMedia++
      continue
    }
    const prev = byTarget.get(parsed.id)
    if (!prev || q.opportunity > prev.opportunity) {
      byTarget.set(parsed.id, { id: parsed.id, query: q.query, position: q.position, opportunity: q.opportunity })
    }
  }

  const openaiKey = process.env.OPENAI_API_KEY
  const openai = openaiKey ? new OpenAI({ apiKey: openaiKey }) : null

  const targets: SeoActionTarget[] = []
  let rewritesUsed = 0
  let titleRewritesUsed = top.used
  const startedAt = Date.now()
  const aiDeadline = startedAt + AI_DEADLINE_MS

  // Best-opportunity fiches first (the striking list arrives sorted), capped so
  // a deep pool can't blow the route's time budget.
  const ordered = [...byTarget.values()]
    .sort((a, b) => b.opportunity - a.opportunity)
    .slice(0, MAX_TARGETS)
  // No silent caps: record what the fiche-level bound left on the table so
  // cron_logs can distinguish "pool exhausted" from "pool truncated".
  const droppedByCap = byTarget.size - ordered.length
  let missingItems = 0

  for (const t of ordered) {
    const item = await prisma.mediaItem.findUnique({
      where: { id: t.id },
      select: {
        id: true, title: true, type: true, genres: true, topics: true,
        director: true, expertAgeRec: true, synopsisFr: true, seoTitle: true, isEnriched: true,
        releaseDate: true,
      },
    })
    if (!item) {
      missingItems++
      continue
    }

    const links = await ensureInternalLinks(item, dryRun)

    const titleNeedsKeyword = !keywordPresent(t.query, item.title)

    // Decide the synopsis action.
    let synopsis: SeoActionTarget["synopsis"]
    let synopsisBefore: string | undefined
    let synopsisAfter: string | undefined
    let synopsisRefusal: string | undefined
    let synopsisRejected: string | undefined

    if (!item.isEnriched) {
      synopsis = "not-enriched"
    } else if (isJunkQuery(t.query)) {
      synopsis = "flagged-junk"
    } else if (keywordPresent(synopsisQuery(t.query), item.title, item.synopsisFr)) {
      synopsis = "covered"
    } else if (dryRun) {
      synopsis = "would-rewrite"
    } else if (rewritesUsed >= MAX_REWRITES) {
      synopsis = "deferred-cap"
    } else if (Date.now() > aiDeadline) {
      synopsis = "deferred-time"
    } else if (!openai) {
      synopsis = "ai-failed"
    } else {
      rewritesUsed++
      const draft = (await callJsonField(openai, buildRewritePrompt(item, t.query), "synopsis"))?.trim() ?? ""
      // An empty or failed answer is the model failing, not the guard
      // refusing: « ai-failed », never counted among the refusals.
      const refusal = draft ? rewriteRejection(t.query, item.title, item.synopsisFr, draft) : null
      if (!draft) {
        synopsis = "ai-failed"
      } else if (refusal) {
        // Keep the old synopsis; report the reason and the draft.
        synopsis = "refused"
        synopsisRefusal = refusal
        synopsisRejected = draft
      } else {
        // Un-mark the grammar/tone check too — this rewrite is fresh text the
        // synopsis-audit sweep hasn't seen yet.
        await prisma.mediaItem.update({
          where: { id: item.id },
          data: { synopsisFr: draft, synopsisFrCheckedAt: null },
        })
        synopsis = "rewritten"
        synopsisBefore = item.synopsisFr ?? ""
        synopsisAfter = draft
      }
    }

    // Lever C — SEO meta title. Only when the keyword is missing from the
    // DISPLAY title; writes the separate `seoTitle` field, never `title`.
    // Unlike the synopsis lever, this one ALSO runs on provisional
    // (un-enriched) fiches as long as they carry an age estimate: the title
    // only uses title + age — nothing to confabulate — and pre-release
    // tentpoles (L'Odyssée, Spider-Man…) are precisely where the
    // striking-distance traffic concentrates.
    //
    // Deterministic (decideSeoTitle): always the canonical « <Titre> — âge
    // conseillé : dès N ans », with the release year for a homonym. No model
    // call, so no « réponse vide » and no keyword gate.
    let seoTitle: SeoActionTarget["seoTitle"]
    let seoTitleAfter: string | undefined
    let seoTitleRefusal: string | undefined
    const needsHomonymCheck =
      titleNeedsKeyword && (item.isEnriched || item.expertAgeRec != null) && !isJunkQuery(t.query)
    const decision = decideSeoTitle({
      query: t.query,
      title: item.title,
      age: item.expertAgeRec,
      isEnriched: item.isEnriched,
      // A title the top-positions pool just decided counts as stored (a dry
      // run must not report the same title twice).
      storedSeoTitle: top.decided.get(item.id) ?? item.seoTitle,
      titleNeedsKeyword,
      homonym: needsHomonymCheck ? await hasHomonym(item) : false,
      releaseDate: item.releaseDate,
      // A dry run reports every title it would write, past the cap too.
      capReached: !dryRun && titleRewritesUsed >= MAX_TITLE_REWRITES,
    })
    if (decision.action === "write") {
      if (dryRun) {
        seoTitle = "would-set"
      } else {
        titleRewritesUsed++
        await prisma.mediaItem.update({ where: { id: item.id }, data: { seoTitle: decision.title } })
        seoTitle = "set"
      }
      seoTitleAfter = decision.title
    } else if (decision.action === "refused") {
      seoTitle = "refused"
      seoTitleRefusal = decision.refusal
    } else {
      seoTitle = decision.action
    }

    targets.push({
      routeId: t.id,
      title: item.title,
      type: item.type,
      query: t.query,
      position: t.position,
      linksCreated: links.created,
      linksSkippedReason: links.skippedReason,
      synopsis,
      synopsisBefore,
      synopsisAfter,
      synopsisRefusal,
      synopsisRejected,
      titleNeedsKeyword,
      seoTitle,
      seoTitleAfter,
      seoTitleRefusal,
    })
  }

  // Links-only pass over the fiches the cap dropped (best opportunity first).
  let linkOnlyExamined = 0
  let linkOnlyLinksCreated = 0
  const linkOnly = [...byTarget.values()]
    .sort((a, b) => b.opportunity - a.opportunity)
    .slice(MAX_TARGETS, MAX_TARGETS + MAX_LINK_ONLY_TARGETS)
  for (const t of linkOnly) {
    if (Date.now() - startedAt > LINK_ONLY_DEADLINE_MS) break
    const item = await prisma.mediaItem.findUnique({
      where: { id: t.id },
      select: {
        id: true, title: true, type: true, genres: true, topics: true,
        director: true, expertAgeRec: true, synopsisFr: true, seoTitle: true, isEnriched: true,
        releaseDate: true,
      },
    })
    linkOnlyExamined++
    if (!item) {
      missingItems++
      continue
    }
    const links = await ensureInternalLinks(item, dryRun)
    linkOnlyLinksCreated += links.created.length
  }

  const linksCreated =
    targets.reduce((s, t) => s + t.linksCreated.length, 0) + linkOnlyLinksCreated
  const synopsesRewritten = targets.filter((t) => t.synopsis === "rewritten").length
  const titlesSet = targets.filter((t) => t.seoTitle === "set").length
  // "Flagged" = couldn't be auto-handled and wants human eyes. Titles are no
  // longer auto-flagged just for missing a keyword — the agent sets seoTitle.
  const blocked = new Set(["flagged-junk", "deferred-cap", "deferred-time", "ai-failed", "refused"])
  const flagged = targets.filter(
    (t) => blocked.has(t.synopsis) || blocked.has(t.seoTitle),
  ).length
  const saturated = targets.filter(isSaturated).length

  const outcomes = {
    synopsis: tally(targets.map((t) => t.synopsis)),
    seoTitle: tally(targets.map((t) => t.seoTitle)),
    links: tally(
      targets.map((t) =>
        t.linksCreated.length > 0 ? "created" : t.linksSkippedReason ?? "aucun",
      ),
    ),
    refusals: {
      synopsis: tally(targets.flatMap((t) => (t.synopsisRefusal ? [t.synopsisRefusal] : []))),
      seoTitle: tally(targets.flatMap((t) => (t.seoTitleRefusal ? [t.seoTitleRefusal] : []))),
    },
    synopsisModel: synopsisModelHealth(targets),
    topPositions: topPositionsOutcome(top.targets, {
      candidates: topPool.length,
      skippedNonMedia: top.skippedNonMedia,
      missingItems: top.missingItems,
    }),
  }

  return {
    ran: true,
    dryRun,
    targets,
    linksCreated,
    synopsesRewritten,
    titlesSet,
    flagged,
    skippedNonMedia,
    distinctTargets: byTarget.size,
    droppedByCap,
    missingItems,
    targetsExamined: targets.length,
    linkOnlyExamined,
    linkOnlyLinksCreated,
    saturated,
    outcomes,
    refusalsDetail: refusalsDetail(targets),
    topPositionTargets: top.targets,
    section:
      buildActionsSection({
        dryRun, targets, linksCreated, synopsesRewritten, titlesSet, skippedNonMedia, saturated,
        linkOnlyExamined, linkOnlyLinksCreated,
      }) + buildTopPositionsSection(dryRun, top.targets, topPool.length),
  }
}

// ---------------------------------------------------------------------------
// Report
// ---------------------------------------------------------------------------

const SYNOPSIS_LABEL: Record<SeoActionTarget["synopsis"], string> = {
  "rewritten": "synopsis réécrit (chapô + meta)",
  "would-rewrite": "synopsis à réécrire (mot-clé absent)",
  "covered": "synopsis déjà pertinent",
  "flagged-junk": "requête navigationnelle — non touchée",
  "deferred-cap": "réécriture reportée (plafond atteint)",
  "deferred-time": "réécriture reportée (budget temps du run atteint)",
  "not-enriched": "fiche non enrichie — ignorée",
  "ai-failed": "réécriture échouée (pas de réponse exploitable)",
  "refused": "réécriture refusée par le garde-fou — synopsis inchangé",
  "no-keyword": "rien à ajouter",
}

const SEO_TITLE_LABEL: Record<SeoActionTarget["seoTitle"], string> = {
  "set": "titre SEO (balise <title>) écrit, forme canonique",
  "would-set": "titre SEO à écrire (forme canonique)",
  "covered": "titre SEO déjà pertinent",
  "flagged-junk": "requête navigationnelle — titre non touché",
  "deferred-cap": "titre SEO reporté (plafond atteint)",
  "not-enriched": "fiche non enrichie — titre ignoré",
  "refused": "titre SEO refusé — balise inchangée",
  "too-long": "titre trop long même pour la forme canonique courte — balise par défaut conservée",
  "n/a": "",
}

/**
 * « Déjà bien placées, peu cliquées : titres posés » — its own short section
 * of the weekly email. Lists the fiches where a title was (or would be)
 * written or that need a look; the already-canonical ones are only counted.
 */
export function buildTopPositionsSection(dryRun: boolean, targets: TopPositionTarget[], candidates: number): string {
  const lines: string[] = ["", "## Déjà bien placées, peu cliquées : titres posés", ""]
  if (candidates === 0) {
    lines.push("Aucune page en position < 8 avec au moins 1 000 impressions et un CTR < 2 % sur la période.")
    return lines.join("\n")
  }
  const written = targets.filter((t) => t.seoTitle === "set" || t.seoTitle === "would-set").length
  const covered = targets.filter((t) => t.seoTitle === "covered").length
  lines.push(
    `- Pages concernées : **${candidates}** · titres ${dryRun ? "à poser (simulation)" : "posés"} : **${written}** · déjà canoniques : ${covered}`,
    "",
  )
  const fr = (n: number) => n.toFixed(1).replace(".", ",")
  for (const t of targets) {
    if (t.seoTitle === "covered") continue
    const head = `- **${t.title}** — pos. ${fr(t.position)} · ${t.impressions} impressions · CTR ${fr(t.ctr * 100)} %`
    if ((t.seoTitle === "set" || t.seoTitle === "would-set") && t.seoTitleAfter) {
      lines.push(`${head} → « ${t.seoTitleAfter} »`)
    } else if (t.seoTitle === "refused") {
      lines.push(`${head} → ${SEO_TITLE_LABEL[t.seoTitle]} (${t.seoTitleRefusal ?? "?"})`)
    } else {
      lines.push(`${head} → ${SEO_TITLE_LABEL[t.seoTitle]}`)
    }
  }
  return lines.join("\n")
}

function buildActionsSection(input: {
  dryRun: boolean
  targets: SeoActionTarget[]
  linksCreated: number
  synopsesRewritten: number
  titlesSet: number
  skippedNonMedia: number
  saturated: number
  linkOnlyExamined?: number
  linkOnlyLinksCreated?: number
}): string {
  const { dryRun, targets, linksCreated, synopsesRewritten, titlesSet, skippedNonMedia, saturated } = input
  const linkOnlyExamined = input.linkOnlyExamined ?? 0
  const linkOnlyLinksCreated = input.linkOnlyLinksCreated ?? 0
  const verb = dryRun ? "à faire (simulation)" : "fait"
  const lines: string[] = [
    "",
    "## Actions de l'agent (write-side)",
    "",
    dryRun
      ? "_Mode simulation (`dryRun`) : aucune écriture en base._"
      : "_Écritures appliquées automatiquement. Le titre SEO modifie UNIQUEMENT la balise <title> (résultat Google) — jamais le nom affiché (H1/cartes)._",
    "",
    `- Fiches examinées : **${targets.length}**`,
    `- Liens internes ${verb} : **${linksCreated}**` +
      (linkOnlyExamined > 0
        ? ` (dont ${linkOnlyLinksCreated} sur ${linkOnlyExamined} fiches suivantes, maillage seul)`
        : ""),
    `- Synopsis ${dryRun ? "à réécrire" : "réécrits"} : **${dryRun ? targets.filter((t) => t.synopsis === "would-rewrite").length : synopsesRewritten}**`,
    `- Titres SEO ${dryRun ? "à réécrire" : "réécrits"} : **${dryRun ? targets.filter((t) => t.seoTitle === "would-set").length : titlesSet}**`,
    `- Fiches déjà entièrement optimisées : ${saturated}`,
    `- URLs hors fiche ignorées : ${skippedNonMedia}`,
    "",
  ]

  if (targets.length === 0) {
    lines.push("Aucune fiche actionnable sur cette période.")
    return lines.join("\n")
  }

  // Why nothing happened matters as much as what happened: a run with zero
  // writes because every fiche is already optimised is a healthy run, and used
  // to be indistinguishable from a run where every write was rejected.
  if (linksCreated === 0 && synopsesRewritten === 0 && titlesSet === 0 && !dryRun) {
    lines.push(
      saturated === targets.length
        ? `**Rien à faire : les ${targets.length} fiches concernées sont déjà entièrement optimisées** (maillage au plafond, mot-clé présent dans le synopsis et le titre SEO). C'est le résultat attendu, pas une panne.`
        : "**Aucune écriture ce run.** Voir le détail ci-dessous pour la raison fiche par fiche.",
      "",
    )
  }

  // Only detail fiches where something happened or where a human decision is
  // needed — the saturated tail would otherwise bury the signal.
  const noteworthy = targets.filter((t) => !isSaturated(t))
  if (noteworthy.length === 0) return lines.join("\n")

  lines.push("### Détail par fiche", "")
  noteworthy.forEach((t) => {
    lines.push(`**${t.title}** (${t.type.toLowerCase()}, pos. ${t.position.toFixed(0)}) — « ${t.query} »`)
    if (t.linksCreated.length > 0) {
      lines.push(`- Maillage : +${t.linksCreated.length} lien(s) depuis ${t.linksCreated.map((x) => `« ${x} »`).join(", ")}`)
    } else if (t.linksSkippedReason) {
      lines.push(`- Maillage : aucun (${t.linksSkippedReason})`)
    }
    lines.push(`- Copie : ${SYNOPSIS_LABEL[t.synopsis]}`)
    if (t.synopsis === "rewritten" && t.synopsisAfter) {
      lines.push(`  - Avant : ${t.synopsisBefore || "(vide)"}`)
      lines.push(`  - Après : ${t.synopsisAfter}`)
    }
    if (t.synopsis === "refused") {
      lines.push(`  - Motif : ${t.synopsisRefusal ?? "?"}`)
      if (t.synopsisRejected) lines.push(`  - Brouillon refusé : ${t.synopsisRejected}`)
    }
    if (t.seoTitle !== "n/a") {
      lines.push(`- Titre SEO : ${SEO_TITLE_LABEL[t.seoTitle]}`)
      if ((t.seoTitle === "set" || t.seoTitle === "would-set") && t.seoTitleAfter) {
        lines.push(`  - Balise <title> : ${t.seoTitleAfter}`)
      }
      if (t.seoTitle === "refused" && t.seoTitleRefusal) {
        lines.push(`  - Motif : ${t.seoTitleRefusal}`)
      }
    }
    lines.push("")
  })

  return lines.join("\n")
}
