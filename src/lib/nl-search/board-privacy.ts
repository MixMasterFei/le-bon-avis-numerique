import type { NlPlan } from "./blocks"

/**
 * What a shared board may say to someone other than the person who composed it.
 *
 * The parent's own words (« un film pour Lucas, 8 ans, qui fait des
 * cauchemars ») are the most personal thing a board holds: a child's name, an
 * age, the reason for the search. A shared link travels to class groups and
 * family chats, and its preview is fetched by messaging apps, so:
 *
 * - the question and the board's private title are shown to the OWNER only;
 * - the page title, the Open Graph title and the preview image are neutral for
 *   everyone (a preview is fetched signed out, and the owner forwards the same
 *   URL they see);
 * - the section headings the model wrote from the question are dropped, for a
 *   non-owner, when they repeat a name-like word of that question. The prompt
 *   already forbids it; this is the backstop. A dropped heading falls back to
 *   the section's built-in heading, so nothing breaks.
 *
 * Privacy policy § 3.8 promises this. Change both together.
 */

/** Heading shown to anyone but the owner, and in every link preview. */
export const NEUTRAL_BOARD_HEADING = "Une sélection en famille"

/**
 * Capitalised words that are not personal: brands, platforms, holidays. A
 * false positive only swaps a heading for the section's default, so the list
 * stays short and obvious.
 */
const NOT_PERSONAL = new Set(
  [
    "noël", "noel", "halloween", "pâques", "paques", "toussaint", "nouvel", "an",
    "netflix", "disney", "pixar", "marvel", "ghibli", "dreamworks", "illumination",
    "prime", "video", "canal", "apple", "arte", "france", "tf1", "m6", "youtube",
    "nintendo", "switch", "playstation", "ps4", "ps5", "xbox", "steam", "pc",
    "lego", "minecraft", "pokémon", "pokemon", "mario", "zelda", "star", "wars",
    "harry", "potter", "astérix", "asterix",
  ],
)

/** Common sentence openers: a capital letter here is grammar, not a name. */
const SENTENCE_STARTERS = new Set([
  "un", "une", "des", "le", "la", "les", "l", "du", "de", "d", "mon", "ma", "mes", "notre", "nos",
  "pour", "avec", "sans", "quel", "quelle", "quels", "quelles", "que", "quoi", "qu",
  "film", "films", "série", "séries", "serie", "series", "jeu", "jeux", "dessin", "dessins",
  "on", "je", "j", "nous", "il", "elle", "ils", "elles", "ce", "cet", "cette", "ces",
  "soirée", "soiree", "idée", "idées", "idee", "idees", "quelque", "cherche", "besoin",
  "enfant", "enfants", "fils", "fille", "ado", "ados", "bébé", "bebe", "petit", "petite",
  "j'ai", "c'est", "comment", "est-ce", "bonjour", "salut", "hello", "help", "aide",
])

function fold(word: string): string {
  return word.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
}

const WORD = /[\p{L}][\p{L}'’-]*/gu

/**
 * Name-like words of the parent's question: capitalised words that are not a
 * sentence opener, a brand or part of a work the parent named. Folded
 * (lowercase, no accents) so the comparison ignores both.
 */
export function personalTokens(query: string, namedWork: string | null = null): string[] {
  const named = new Set((namedWork?.match(WORD) ?? []).map(fold))
  const tokens = new Set<string>()
  const words = query.match(WORD) ?? []
  for (const word of words) {
    const first = word[0]
    if (first !== first.toUpperCase() || first === first.toLowerCase()) continue
    const folded = fold(word)
    if (folded.length < 2) continue
    // Openers are skipped anywhere, not only first: « …ce soir. Pour Lucas »
    // must not turn every « Pour ce soir » heading into a leak.
    if (SENTENCE_STARTERS.has(folded)) continue
    if (NOT_PERSONAL.has(folded) || named.has(folded)) continue
    tokens.add(folded)
  }
  return [...tokens]
}

function mentionsAny(text: string | null, tokens: string[]): boolean {
  if (!text || tokens.length === 0) return false
  const words = new Set((text.match(WORD) ?? []).map(fold))
  return tokens.some((token) => words.has(token))
}

/**
 * The plan as a non-owner may see it: every eyebrow, title or lead that repeats
 * a name-like word of the question is dropped (the section keeps its built-in
 * heading). Section choice, order and layout are untouched.
 */
export function redactPlanForRecipient(plan: NlPlan, query: string, namedWork: string | null = null): NlPlan {
  const tokens = personalTokens(query, namedWork)
  if (tokens.length === 0) return plan
  return plan.map((block) => {
    const titleLeaks = mentionsAny(block.title, tokens)
    return {
      ...block,
      eyebrow: mentionsAny(block.eyebrow, tokens) ? null : block.eyebrow,
      title: titleLeaks ? null : block.title,
      em: titleLeaks ? null : block.em,
      lead: mentionsAny(block.lead, tokens) ? null : block.lead,
    }
  })
}

/**
 * The heading and question a board page may render for this viewer. The owner
 * keeps their own words; everyone else gets the neutral heading and no
 * question — not hidden in the markup, absent from the props.
 */
export function boardHeaderFor(
  board: { title: string | null; query: string },
  isOwner: boolean,
): { title: string | null; query: string | null } {
  if (isOwner) return { title: board.title, query: board.query }
  return { title: NEUTRAL_BOARD_HEADING, query: null }
}
