import { normalizeSearchText } from "@/lib/search-aliases"

/**
 * Typo tolerance for the title search, run ONLY when the exact search found
 * nothing (« pat patrouile » → « La Pat' Patrouille »).
 *
 * The catalogue has `unaccent` but no `pg_trgm` (no `similarity()` anywhere),
 * so the fuzzy part runs here, in TS, on a small candidate set the database
 * hands over cheaply: titles with a word starting with the first three letters
 * of one of the query's words (`fuzzyAnchorPattern`). Each candidate is then
 * scored word by word with an edit distance (`fuzzyTitleScore`). The known
 * blind spot — a typo inside the first three letters of EVERY word — is the
 * price of not scanning the whole catalogue in Node.
 */

/** Words a parent may add or drop without it being a typo. */
const OPTIONAL_WORDS = new Set([
  "l", "le", "la", "les", "de", "des", "du", "d", "un", "une", "et", "the", "a", "an", "of",
])

/** Minimum length for a word to anchor the candidate query. */
export const FUZZY_ANCHOR_LENGTH = 3

/** Typos allowed in a query word of this length. */
export function allowedEdits(wordLength: number): number {
  if (wordLength >= 8) return 2
  if (wordLength >= 4) return 1
  return 0
}

/**
 * Optimal-string-alignment distance (Levenshtein + adjacent swap), so
 * « patrouile », « patroulile » and « ptarouille » each cost one edit.
 */
export function editDistance(a: string, b: string): number {
  if (a === b) return 0
  if (!a.length) return b.length
  if (!b.length) return a.length
  const rows: number[][] = []
  for (let i = 0; i <= a.length; i++) {
    rows.push(new Array<number>(b.length + 1).fill(0))
    rows[i][0] = i
  }
  for (let j = 0; j <= b.length; j++) rows[0][j] = j
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      let d = Math.min(rows[i - 1][j] + 1, rows[i][j - 1] + 1, rows[i - 1][j - 1] + cost)
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        d = Math.min(d, rows[i - 2][j - 2] + 1)
      }
      rows[i][j] = d
    }
  }
  return rows[a.length][b.length]
}

/** A query word against a title word: whole word, or the title word's start (« patrouil »). */
function wordDistance(queryWord: string, titleWord: string): number {
  const whole = editDistance(queryWord, titleWord)
  if (titleWord.length <= queryWord.length) return whole
  return Math.min(whole, editDistance(queryWord, titleWord.slice(0, queryWord.length)))
}

/** The query's words that must be found (optional words dropped). */
export function significantWords(query: string): string[] {
  return normalizeSearchText(query).split(" ").filter((w) => w && !OPTIONAL_WORDS.has(w))
}

/**
 * Regex (Postgres ARE and JS alike) selecting the candidates: a word of the
 * title starts with the first three letters of a query word. `null` when no
 * word is long enough to anchor on — the fallback is skipped then.
 */
export function fuzzyAnchorPattern(query: string): string | null {
  const stems = [...new Set(
    significantWords(query)
      .filter((w) => w.length >= FUZZY_ANCHOR_LENGTH)
      .map((w) => w.slice(0, FUZZY_ANCHOR_LENGTH)),
  )]
  if (!stems.length) return null
  // Stems are [a-z0-9] only (normalizeSearchText), so they need no escaping.
  return `(^|[^a-z0-9])(${stems.join("|")})`
}

/**
 * Edit cost of reading `title` as `query`, or null when it is not a near
 * match. Every significant query word must find a title word within its typo
 * budget (`allowedEdits`); reusing a title word already taken by another query
 * word costs one more, so « pat patrouile » prefers « La Pat' Patrouille »
 * (two words) to « Patrouille blanche » (one word read twice).
 */
export function fuzzyTitleScore(query: string, title: string): number | null {
  const queryWords = significantWords(query)
  if (!queryWords.length) return null
  const titleWords = normalizeSearchText(title).split(" ").filter(Boolean)
  if (!titleWords.length) return null
  const used = new Set<number>()
  let total = 0
  for (const qw of queryWords) {
    const budget = allowedEdits(qw.length)
    let best = Infinity
    let bestIndex = -1
    titleWords.forEach((tw, i) => {
      const d = wordDistance(qw, tw) + (used.has(i) ? 1 : 0)
      if (d < best) {
        best = d
        bestIndex = i
      }
    })
    const raw = best - (used.has(bestIndex) ? 1 : 0)
    if (raw > budget) return null
    used.add(bestIndex)
    total += best
  }
  return total
}

export interface FuzzyCandidate {
  id: string
  title: string
  originalTitle: string | null
}

/**
 * Near matches, best first. `candidates` arrive in popularity order, which
 * the stable sort keeps as the tie-break.
 */
export function rankFuzzyCandidates(query: string, candidates: FuzzyCandidate[], limit: number): string[] {
  const scored: Array<{ id: string; score: number }> = []
  for (const c of candidates) {
    const scores = [fuzzyTitleScore(query, c.title), c.originalTitle ? fuzzyTitleScore(query, c.originalTitle) : null]
      .filter((s): s is number => s !== null)
    if (scores.length) scored.push({ id: c.id, score: Math.min(...scores) })
  }
  scored.sort((a, b) => a.score - b.score)
  return scored.slice(0, limit).map((s) => s.id)
}
