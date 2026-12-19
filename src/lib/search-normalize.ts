import { prisma } from "@/lib/prisma"
import { PUBLIC_MEDIA_QUALITY_FLOOR } from "@/lib/media-route"
import { resolveSearchAliases } from "@/lib/search-aliases"
import { fuzzyAnchorPattern, rankFuzzyCandidates, type FuzzyCandidate } from "@/lib/search-fuzzy"

/**
 * Escape Postgres LIKE wildcards (`%`, `_`) and the escape char itself so
 * raw user input can't act as a pattern. Pair with `ESCAPE '\'` in the query.
 */
export function escapeLike(input: string): string {
  return input.replace(/[\\%_]/g, (c) => "\\" + c)
}

/**
 * Leading articles stripped before comparing a title, so a user who types the
 * work's name without its article still gets an EXACT match. "odyssée" has to
 * find "L'Odyssée" — the article is not part of how anyone refers to a film.
 */
const LEADING_ARTICLES = "l|le|la|les|the|a|an|un|une"

/**
 * Compact form of a title/query: accent-free, article-free, and stripped of
 * EVERY non-alphanumeric character (not merely collapsed to spaces).
 *
 * Removing punctuation outright rather than replacing it with a space is what
 * makes "spiderman" match "Spider-Man", "sos fantomes" match "S.O.S. Fantômes"
 * and "wall e" match "WALL·E". A space-collapsing normaliser leaves
 * "spider man", which a "%spiderman%" pattern still misses — verified against
 * the live catalogue, where "spiderman" matched 0 rows and "spider-man" 18.
 *
 * Keep this in exact sync with `compactSql` below: the TS version is used for
 * ranking/tests, the SQL version runs inside the query.
 */
export function compactTitle(input: string): string {
  return input
    .toLowerCase()
    .replace(/œ/g, "oe")
    .replace(/æ/g, "ae")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(new RegExp(`^(?:${LEADING_ARTICLES})['’\\s]+`), "")
    .replace(/[^a-z0-9]+/g, "")
}

/**
 * SQL mirror of `compactTitle` for a given column/expression. Inlined into the
 * query because the catalogue has no functional index for it; at ~12k rows the
 * sequential scan is acceptable. If search latency ever matters, the fix is an
 * index on this exact expression (it must be marked IMMUTABLE first).
 */
export function compactSql(expr: string): string {
  return `regexp_replace(
            regexp_replace(unaccent(lower(${expr})),
              '^(?:${LEADING_ARTICLES})[''’[:space:]]+', ''),
            '[^a-z0-9]+', '', 'g')`
}

/** The names every title search compares: our title and the original title. */
const BASE_NAME_EXPRS: readonly string[] = ["title", "coalesce(original_title, '')"]

/**
 * The Québec title of a film (`media_regional_ratings`, region QC, migration
 * sql/017), joined as `qc` so a search on « Origine » finds Inception and
 * « Sens dessus dessous » finds Vice-versa. A film has one QC row at most
 * (unique media_id + region), so the join never repeats a title. Once it is
 * joined, `id` exists in both tables: select `media_items.id`.
 */
export const QUEBEC_TITLE_JOIN =
  "LEFT JOIN media_regional_ratings qc ON qc.media_id = media_items.id AND qc.region = 'QC'"

/** Name expressions of a search that joins `QUEBEC_TITLE_JOIN`. */
export const NAME_EXPRS_WITH_QUEBEC: readonly string[] = [...BASE_NAME_EXPRS, "coalesce(qc.local_title, '')"]

/**
 * Relevance ordering shared by every title search.
 *
 * Ranking used to be `tmdb_vote_count DESC` alone, which is not relevance at
 * all — it buries any title the crowd hasn't rated yet. Measured on the live
 * catalogue: "L'Odyssée" (2026) came 6th of 6 behind 2001, Narnia and a 2016
 * documentary of the same name, and "Spider-Man: Brand New Day" did not make
 * the top 12 at all, i.e. was unreachable under the autocomplete's LIMIT 8 —
 * both while in cinemas and driving the site's top two pages.
 *
 * Tiers: exact title, then prefix, then a whole word / word start of the
 * title, then (long queries only) anywhere inside a word. Inside a tier, a
 * title in cinemas now (or upcoming) outranks the back catalogue, and
 * popularity is only the final tie-break. `titleMatchTier` is the TS mirror.
 */
export function relevanceOrderSql(
  compactParam: string,
  patternParam: string,
  names: readonly string[] = BASE_NAME_EXPRS,
): string {
  const tier = (exprs: readonly string[]) => {
    const anyName = (test: (expr: string) => string) => exprs.map(test).join(" OR ")
    return `CASE WHEN ${anyName((n) => `${compactSql(n)} = ${compactParam}`)} THEN 0
               WHEN ${anyName((n) => `${compactSql(n)} LIKE ${compactParam} || '%'`)} THEN 1
               WHEN ${anyName((n) => `${foldSql(n)} ~ ${patternParam}`)} THEN 2
               ELSE 3 END`
  }
  // Extra names (the Québec title) count for the tier, but at an equal tier a
  // match on our own title or the original title comes first: « origine »
  // puts the film called « Origine » in France before Inception (« Origine »
  // in Québec), and French searches rank exactly as before.
  const extra = names.some((n) => !BASE_NAME_EXPRS.includes(n))
  return `${tier(names)},${extra ? `\n          ${tier(BASE_NAME_EXPRS)},` : ""}
          CASE WHEN release_date >= now() - interval '90 days' THEN 0 ELSE 1 END,
          tmdb_vote_count DESC NULLS LAST`
}

/**
 * The query's compact form as a word-start regex (Postgres ARE and JS alike):
 * its letters in order, any punctuation/spaces allowed between them, the first
 * one at the start of a word of the title.
 *
 * Why: a bare substring of the compact form crosses word boundaries. « gta »
 * is in no title, yet it IS in « LEGO Star Wars Terrifyin|g Ta|les »,
 * « L'Amour à vin|gt a|ns », « Conjurin|g Ta|pes », « Elden Rin|g: Ta|rnished
 * Edition » and « Game Lo|g: Ta|il of the Sun » once spaces are removed —
 * exactly the five results « gta » returned on 6 Dec 2026, with no GTA among
 * them. Anchoring on a word start keeps every case compacting was introduced
 * for (« spiderman » → « Spider-Man », « sos fantomes » → « S.O.S. Fantômes »,
 * « odyssee » → « L'Odyssée ») and drops the cross-word noise.
 *
 * `compact` comes from `compactTitle`: [a-z0-9] only, no escaping needed.
 */
export function wordStartPattern(compact: string): string {
  return "(^|[^a-z0-9])" + compact.split("").join("[^a-z0-9]*")
}

/**
 * A compact query this long may still match INSIDE a word (lowest tier).
 * Shorter ones must start a word: three letters hidden mid-word (« gta »,
 * « cod ») are almost always noise.
 */
export const MID_WORD_MIN_LENGTH = 5

/** Longest compact query searched (keeps the generated regex bounded). */
const MAX_COMPACT_LENGTH = 80

/** Accent- and case-folded text, punctuation kept (SQL side of the word-start test). */
function foldSql(expr: string): string {
  return `unaccent(lower(${expr}))`
}

/** TS mirror of `foldSql`, for `titleMatchTier`. */
function foldTs(input: string): string {
  return input
    .toLowerCase()
    .replace(/œ/g, "oe")
    .replace(/æ/g, "ae")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
}

/** WHERE clause of a title search (tiers in `relevanceOrderSql`). */
export function titleMatchSql(
  compactParam: string,
  patternParam: string,
  allowMidWord: boolean,
  names: readonly string[] = BASE_NAME_EXPRS,
): string {
  const wordStart = names.map((n) => `${foldSql(n)} ~ ${patternParam}`).join("\n          OR ")
  if (!allowMidWord) return `(${wordStart})`
  const inside = names.map((n) => `${compactSql(n)} LIKE '%' || ${compactParam} || '%'`).join("\n          OR ")
  return `(${wordStart}
          OR ${inside})`
}

/**
 * TS mirror of the SQL match + tiers, for tests and reasoning: 0 exact,
 * 1 prefix, 2 word start, 3 inside a word, null = not returned at all.
 */
export function titleMatchTier(
  title: string,
  originalTitle: string | null,
  query: string,
  quebecTitle: string | null = null,
): 0 | 1 | 2 | 3 | null {
  const q = compactTitle(query).slice(0, MAX_COMPACT_LENGTH)
  if (!q) return null
  const names = [title, originalTitle ?? "", quebecTitle ?? ""]
  const compacts = names.map(compactTitle)
  const pattern = new RegExp(wordStartPattern(q))
  const wordStart = names.some((n) => pattern.test(foldTs(n)))
  const inside = q.length >= MID_WORD_MIN_LENGTH && compacts.some((c) => c.includes(q))
  if (!wordStart && !inside) return null
  if (compacts.some((c) => c === q)) return 0
  if (compacts.some((c) => c.startsWith(q))) return 1
  return wordStart ? 2 : 3
}

/** Options of `searchMediaIdsByTitle`; the filters apply BEFORE the LIMIT. */
export interface TitleSearchOptions {
  limit?: number
  /** Restrict to one type (closed list). */
  type?: "MOVIE" | "TV" | "GAME" | "BOOK"
  /** Poster + quality floor, no manga unless `type` says otherwise — the bar of the public search surfaces. */
  publicOnly?: boolean
  /**
   * When nothing matches, retry once with typo tolerance (`search-fuzzy.ts`).
   * Only for surfaces a person reads (results flagged `approximate`); never
   * for the assistant's grounding, where « not found » must stay true.
   */
  fuzzy?: boolean
}

export interface TitleSearchResult {
  ids: string[]
  /** True when the ids come from the typo-tolerant retry. */
  approximate: boolean
}

const TITLE_TYPES = new Set(["MOVIE", "TV", "GAME", "BOOK"])

/** Fixed SQL built from the closed option set only — never from user input. */
function filterSql(opts: TitleSearchOptions): string {
  const parts: string[] = []
  if (opts.type && TITLE_TYPES.has(opts.type)) parts.push(`type = '${opts.type}'`)
  else if (opts.publicOnly) parts.push(`type <> 'MANGA'`)
  if (opts.publicOnly) parts.push(`poster_url IS NOT NULL AND data_quality_score >= ${PUBLIC_MEDIA_QUALITY_FLOOR}`)
  return parts.length ? parts.join(" AND ") : "TRUE"
}

/** One ranked title query (no alias, no typo tolerance). */
async function rankedTitleIds(query: string, limit: number, filter: string): Promise<string[]> {
  const q = query.trim()
  // Compacting already removed `%` and `_` (they are non-alphanumeric), so the
  // value cannot act as a LIKE pattern and needs no escaping.
  const compact = compactTitle(q).slice(0, MAX_COMPACT_LENGTH)
  if (!compact) return []

  try {
    const rows = await prisma.$queryRawUnsafe<Array<{ id: string }>>(
      `SELECT media_items.id
       FROM media_items
       ${QUEBEC_TITLE_JOIN}
       WHERE ${filter}
         AND ${titleMatchSql("$1", "$2", compact.length >= MID_WORD_MIN_LENGTH, NAME_EXPRS_WITH_QUEBEC)}
       ORDER BY ${relevanceOrderSql("$1", "$2", NAME_EXPRS_WITH_QUEBEC)}
       LIMIT ${Number(limit)}`,
      compact,
      wordStartPattern(compact),
    )
    return rows.map((r) => r.id)
  } catch (error) {
    // A thrown query used to return [], which the caller turns into
    // `id IN ()` — indistinguishable from "this title isn't in the catalogue".
    // A silent empty result set is the worst possible failure for a search box,
    // so fall back to a plain accent-insensitive LIKE before giving up.
    console.error("[matchMediaIdsByTitle] relevance query failed, falling back:", error)
    try {
      const rows = await prisma.$queryRawUnsafe<Array<{ id: string }>>(
        `SELECT id
         FROM media_items
         WHERE ${filter}
           AND (lower(title) LIKE lower($1) ESCAPE '\\'
             OR lower(coalesce(original_title, '')) LIKE lower($1) ESCAPE '\\')
         ORDER BY tmdb_vote_count DESC NULLS LAST
         LIMIT ${Number(limit)}`,
        "%" + escapeLike(q) + "%",
      )
      return rows.map((r) => r.id)
    } catch (fallbackError) {
      console.error("[matchMediaIdsByTitle] fallback failed:", fallbackError)
      return []
    }
  }
}

/** Candidates handed to the typo-tolerant pass, most popular first. */
const FUZZY_CANDIDATE_LIMIT = 400

async function fuzzyTitleIds(query: string, limit: number, filter: string): Promise<string[]> {
  const anchor = fuzzyAnchorPattern(query)
  if (!anchor) return []
  try {
    const candidates = await prisma.$queryRawUnsafe<FuzzyCandidate[]>(
      `SELECT id, title, original_title AS "originalTitle"
       FROM media_items
       WHERE ${filter}
         AND (${foldSql("title")} ~ $1 OR ${foldSql("coalesce(original_title, '')")} ~ $1)
       ORDER BY tmdb_vote_count DESC NULLS LAST
       LIMIT ${FUZZY_CANDIDATE_LIMIT}`,
      anchor,
    )
    return rankFuzzyCandidates(query, candidates, limit)
  } catch (error) {
    console.error("[searchMediaIdsByTitle] typo-tolerant retry failed:", error)
    return []
  }
}

/**
 * Title search with nicknames (`search-aliases.ts`), relevance tiers and, on
 * request, one typo-tolerant retry. Ids in relevance order, capped.
 */
export async function searchMediaIdsByTitle(
  query: string,
  opts: TitleSearchOptions = {},
): Promise<TitleSearchResult> {
  const q = query.trim()
  if (q.length < 1) return { ids: [], approximate: false }
  const limit = opts.limit ?? 200
  const filter = filterSql(opts)

  const queries = resolveSearchAliases(q)
  const ids: string[] = []
  const seen = new Set<string>()
  for (const sub of queries) {
    for (const id of await rankedTitleIds(sub, limit, filter)) {
      if (!seen.has(id)) {
        seen.add(id)
        ids.push(id)
      }
    }
  }
  if (ids.length > 0 || !opts.fuzzy) return { ids: ids.slice(0, limit), approximate: false }

  const approx = await fuzzyTitleIds(queries[0], limit, filter)
  return { ids: approx, approximate: approx.length > 0 }
}

/**
 * Diacritic- and case-insensitive title match against the media catalog.
 *
 * Returns the ids of MediaItems whose title / originalTitle match `query`,
 * ignoring accents (via the Postgres `unaccent` extension) so "amelie
 * poulain" finds "Le Fabuleux Destin d'Amélie Poulain", and expanding known
 * nicknames (« gta »). Ranked and capped, so the returned set is safe to feed
 * into an `id IN (...)` filter that then applies the caller's own gates /
 * sort / pagination. No typo tolerance: « not found » stays « not found »
 * for the assistant's grounding.
 *
 * Returns [] on any error — callers treat that as "no matches".
 */
export async function matchMediaIdsByTitle(
  query: string,
  opts: { limit?: number } = {},
): Promise<string[]> {
  return (await searchMediaIdsByTitle(query, { limit: opts.limit })).ids
}

/**
 * Thematic / subject match ("histoire", "amitié", "espace", "seconde guerre
 * mondiale") against genres, topic tags AND synopsis — accent-insensitive —
 * ranked by thematic relevance rather than raw popularity.
 *
 * This is the fix for subject queries like "un film sur l'histoire pour
 * enfants": ranking by tmdbVoteCount alone surfaced blockbusters (Avengers,
 * Iron Man) before the one genuinely on-topic title. A genre/topic hit is
 * worth more than a synopsis mention; popularity is only the tie-breaker.
 *
 * Returns ordered ids (most relevant first), capped. [] on error.
 */
export async function matchMediaIdsByTheme(
  theme: string,
  opts: { limit?: number } = {},
): Promise<string[]> {
  const t = theme.trim()
  if (t.length < 2) return []
  const limit = opts.limit ?? 40
  const pattern = "%" + escapeLike(t) + "%"
  try {
    const rows = await prisma.$queryRaw<Array<{ id: string }>>`
      SELECT id
      FROM media_items
      WHERE type <> 'MANGA'
        AND (
          EXISTS (SELECT 1 FROM unnest(genres) g WHERE unaccent(lower(g)) LIKE unaccent(lower(${pattern})) ESCAPE '\\')
          OR EXISTS (SELECT 1 FROM unnest(topics) tp WHERE unaccent(lower(tp)) LIKE unaccent(lower(${pattern})) ESCAPE '\\')
          OR unaccent(lower(coalesce(synopsis_fr, ''))) LIKE unaccent(lower(${pattern})) ESCAPE '\\'
          OR unaccent(lower(title)) LIKE unaccent(lower(${pattern})) ESCAPE '\\'
        )
      ORDER BY
        ( (EXISTS (SELECT 1 FROM unnest(genres) g WHERE unaccent(lower(g)) LIKE unaccent(lower(${pattern})) ESCAPE '\\'))::int * 3
        + (EXISTS (SELECT 1 FROM unnest(topics) tp WHERE unaccent(lower(tp)) LIKE unaccent(lower(${pattern})) ESCAPE '\\'))::int * 3
        + (unaccent(lower(coalesce(synopsis_fr, ''))) LIKE unaccent(lower(${pattern})) ESCAPE '\\')::int
        + (unaccent(lower(title)) LIKE unaccent(lower(${pattern})) ESCAPE '\\')::int
        ) DESC,
        tmdb_vote_count DESC NULLS LAST
      LIMIT ${limit}
    `
    return rows.map((r) => r.id)
  } catch (error) {
    console.error("[matchMediaIdsByTheme] failed:", error)
    return []
  }
}
