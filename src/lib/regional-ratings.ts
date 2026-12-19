/**
 * Official ratings from other francophone regions (table
 * `media_regional_ratings`, migration sql/017). Québec only today.
 *
 * Pure: labels, the fiche line, the title worth showing and the source-link
 * guard. The data loader is `regional-ratings-data.ts`.
 *
 * Québec: the government classifies every feature film shown there and
 * publishes the decisions in its « Répertoire des films classés »
 * (repertoire.cinema.mcc.gouv.qc.ca). Our rows come from its open dataset
 * (CC0), decisions up to 17 Feb 2025. The labels below are the registry's
 * own, read on its film pages on 19 Dec 2026 (« Général », « 13 ans et
 * plus », « Pour enfants », « Violence », « Langage vulgaire »…).
 *
 * These are OFFICIAL ratings of another region, shown as such and never
 * turned into an age: Totem's own age stays `expertAgeRec`. A Québec rating
 * is never presented as a French one (France = CNC at the cinema, Arcom on
 * television — `media_items.official_rating`).
 */

export const QUEBEC_REGISTRY_NAME = "Répertoire des films classés"

/** Rating codes of the Québec dataset → the registry's labels. */
export const QUEBEC_RATING_LABELS: Record<string, string> = {
  G: "Général",
  "13": "13 ans et plus",
  "16": "16 ans et plus",
  "18": "18 ans et plus",
}

/**
 * Indication codes → the registry's labels, lower-cased for running text
 * (the registry shows them as capitalised tags: « Violence »).
 */
export const QUEBEC_INDICATION_LABELS: Record<string, string> = {
  ENF: "pour enfants",
  DEC: "déconseillé aux jeunes enfants",
  VIO: "violence",
  HOR: "horreur",
  VUL: "langage vulgaire",
  ERO: "érotisme",
  SEX: "sexualité explicite",
}

/** A stored Québec row, as the loaders read it. */
export interface QuebecRatingRow {
  rating: string
  indications: string[]
  localTitle: string | null
  sourceUrl: string | null
}

/** What a fiche shows. `title` is null when the Québec title is ours. */
export interface QuebecRatingView {
  title: string | null
  /** « Général (déconseillé aux jeunes enfants) », « 13 ans et plus (violence, langage vulgaire) ». */
  summary: string
  /** The film's page in the registry, or null (never another host). */
  sourceUrl: string | null
}

/** « 13 ans et plus », or null for a code the registry does not use. */
export function quebecRatingLabel(rating: string | null | undefined): string | null {
  if (!rating) return null
  return Object.prototype.hasOwnProperty.call(QUEBEC_RATING_LABELS, rating) ? QUEBEC_RATING_LABELS[rating] : null
}

/**
 * « Général (déconseillé aux jeunes enfants) » / « 13 ans et plus (violence,
 * langage vulgaire) » / « Général ». Unknown indication codes are dropped;
 * an unknown rating gives null (the fiche then shows nothing).
 */
export function quebecRatingSummary(rating: string | null | undefined, indications: readonly string[] = []): string | null {
  const label = quebecRatingLabel(rating)
  if (!label) return null
  const notes: string[] = []
  for (const code of indications) {
    const note = Object.prototype.hasOwnProperty.call(QUEBEC_INDICATION_LABELS, code) ? QUEBEC_INDICATION_LABELS[code] : null
    if (note && !notes.includes(note)) notes.push(note)
  }
  return notes.length > 0 ? `${label} (${notes.join(", ")})` : label
}

const REGISTRY_HOST = "repertoire.cinema.mcc.gouv.qc.ca"

/** The stored link only if it is an https page of the registry itself. */
export function quebecSourceUrl(url: string | null | undefined): string | null {
  if (!url) return null
  try {
    const parsed = new URL(url)
    if (parsed.protocol !== "https:" || parsed.hostname !== REGISTRY_HOST || parsed.username || parsed.password) return null
    return parsed.toString()
  } catch {
    return null
  }
}

/** Letters and digits only, accents and case folded: « Spider-Man : Sans retour » → « spidermansansretour ». */
function foldTitle(input: string): string {
  return input
    .toLowerCase()
    .replace(/œ/g, "oe")
    .replace(/æ/g, "ae")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "")
}

/**
 * The Québec title worth showing: null when it is empty or spells the same
 * as our title or the original title (accents, case and punctuation aside).
 * The import already keeps only titles that differ; this guards later
 * renames on our side.
 */
export function quebecTitleToShow(
  localTitle: string | null | undefined,
  title: string,
  originalTitle?: string | null,
): string | null {
  const local = localTitle?.trim()
  if (!local) return null
  const folded = foldTitle(local)
  if (!folded) return null
  if (folded === foldTitle(title)) return null
  if (originalTitle && folded === foldTitle(originalTitle)) return null
  return local
}

/** The fiche's view of a Québec row, or null when there is nothing valid to show. */
export function buildQuebecRatingView(
  row: QuebecRatingRow | null | undefined,
  title: string,
  originalTitle?: string | null,
): QuebecRatingView | null {
  if (!row) return null
  const summary = quebecRatingSummary(row.rating, row.indications)
  if (!summary) return null
  return {
    title: quebecTitleToShow(row.localTitle, title, originalTitle),
    summary,
    sourceUrl: quebecSourceUrl(row.sourceUrl),
  }
}

/**
 * JSON-LD `alternateName`: the original title and the Québec title, each
 * once and never our display name. A single name stays a string (the shape
 * the fiches always emitted); two become an array.
 */
export function ficheAlternateNames(
  title: string,
  originalTitle: string | null | undefined,
  quebecTitle: string | null | undefined,
): string | string[] | undefined {
  const names: string[] = []
  for (const name of [originalTitle, quebecTitle]) {
    const value = name?.trim()
    if (!value || value === title || names.includes(value)) continue
    names.push(value)
  }
  if (names.length === 0) return undefined
  return names.length === 1 ? names[0] : names
}

/** The markdown layer's line (AI agents, connector): one sentence, the source named. */
export function quebecRatingMarkdownLine(view: QuebecRatingView): string {
  const title = view.title ? ` ; titre au Québec : ${view.title}` : ""
  return `Classement officiel au Québec (${QUEBEC_REGISTRY_NAME}, gouvernement du Québec): ${view.summary}${title}`
}
