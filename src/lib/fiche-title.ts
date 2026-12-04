/**
 * The default SERP <title> for a media fiche.
 *
 * Why this is not just `"{titre} — Dès 12 ans"`:
 *
 * Every query that actually earns clicks contains the word "âge" — "spider man
 * brand new day age", "l'odyssée film age minimum", "roblox quel âge". The old
 * default never used that token, so the title matched the query only through
 * the work's name. On the film side that still worked, because the striking-
 * distance agent writes a hand-tuned `seoTitle` for pages that already rank.
 * On games it did not: 0 of 1 860 game pages had a `seoTitle`, because the
 * agent only optimises what already ranks, and games rank nowhere — a
 * cold-start loop no amount of waiting escapes.
 *
 * So the default itself has to carry the keyword. `seoTitle`, when set, still
 * wins: this is the floor, not a ceiling.
 *
 * Length: the root layout appends " | Totem Avisé" (14 chars) and Google shows
 * roughly 60. We therefore pick the longest variant that keeps the
 * page-specific part within `MAX_TITLE`, and always degrade to something
 * sensible rather than truncating mid-phrase.
 */

import { ageInlineLabel, ageSentenceLabel, isKnownAge } from "@/lib/age-label"
import { capitalizeFr, UNNAMED_SIGNAL_SENTENCE, unnamedSignalSentence, type FicheReasons } from "@/lib/fiche-reasons"

/** Page-specific budget, leaving room for the " | Totem Avisé" suffix. */
export const MAX_TITLE = 52

export interface FicheTitleInput {
  /** The work's display name — never rewritten. */
  title: string
  /** Totem's recommended age, when there is one. */
  age?: number | null
  /** Pre-release / provisional: the age is an estimate, say so. */
  provisional?: boolean
}

export function buildFicheTitle({ title, age, provisional }: FicheTitleInput): string {
  const name = title.trim()
  // « Dès 12 ans », or « Tous publics » for 0 — a real verdict that belongs in
  // the SERP like any other age (a `> 0` test used to drop it, as if unknown).
  const ans = ageSentenceLabel(age)
  if (!ans) return name

  // Longest first. Each keeps the work's name intact and puts the query
  // wording as early as the name allows. Before the bare « — Dès N ans »,
  // the two short canonical « âge » tails (4 Dec 2026): « Twilight,
  // chapitre 1 : Fascination — âge dès 13 ans » keeps the token every
  // click-earning query carries, where « — Dès 13 ans » dropped it.
  const variants = provisional
    ? [` — À partir de quel âge ? ${ans} (à confirmer)`, ` — ${ans} (à confirmer)`]
    : [` — À partir de quel âge ? ${ans}`, ` — Quel âge ? ${ans}`, ...canonicalSeoTitleTails(age).slice(1), ` — ${ans}`]

  for (const suffix of variants) {
    if (name.length + suffix.length <= MAX_TITLE) return name + suffix
  }
  // Name alone already eats the budget: keep the age, drop the question.
  return name + (provisional ? ` — ${ans} (à confirmer)` : ` — ${ans}`)
}

/**
 * Does a stored `seoTitle` override still agree with the CURRENT recommended
 * age? Overrides embed the age as text ("… Dès 12 ans") and nothing
 * invalidates them when the age moves (age-floor sweep, re-enrichment, admin
 * edit) — production served "dès 6 ans" in the <title> of a fiche whose
 * verdict was 8. A SERP contradicting the page is worse than no override, so
 * the render path discards a stale one and falls back to buildFicheTitle,
 * which can never disagree.
 *
 * An override with NO age wording is always consistent (nothing to contradict).
 */
export function seoTitleMatchesAge(
  seoTitle: string,
  age: number | null | undefined,
): boolean {
  const m = seoTitle.match(/d[èe]s (\d{1,2}) ans/i)
  if (m) {
    // « dès N ans » can only match a positive age — never TP, never unknown.
    if (typeof age !== "number" || age <= 0) return false
    return Number(m[1]) === age
  }
  // « Tous publics » is an age claim too: only a TP fiche may carry it.
  if (/tous publics/i.test(seoTitle)) return age === 0
  return true
}

export interface CanonicalSeoTitleInput {
  /** The work's display name — never rewritten. */
  title: string
  /** Totem's recommended age (0 = « tous publics »). */
  age: number | null | undefined
  /**
   * Release year — pass it only when another work of the same type shares the
   * title (src/lib/homonyms.ts): « Scrooge (1970) » vs « Scrooge (2026) ».
   */
  year?: number | null
}

/**
 * The three canonical tails, longest first (the short two approved 4 Dec 2026):
 *   « — âge conseillé : dès 13 ans », « — âge : dès 13 ans », « — âge dès 13 ans »
 * (« tous publics » for 0). The age wording reuses `ageSentenceLabel`,
 * lower-cased mid-sentence, so TP reads « tous publics » as on every badge.
 * Empty when the age is unknown.
 */
export function canonicalSeoTitleTails(age: number | null | undefined): string[] {
  const label = ageSentenceLabel(age)
  if (!label) return []
  const words = `${label.charAt(0).toLowerCase()}${label.slice(1)}`
  return [` — âge conseillé : ${words}`, ` — âge : ${words}`, ` — âge ${words}`]
}

/**
 * The form the SEO agent writes into `seoTitle` (approved 21 Nov 2026; the
 * two shorter fallbacks for long names approved 4 Dec 2026):
 *
 *   « Arcane — âge conseillé : dès 14 ans »
 *   « Bluey — âge conseillé : tous publics »
 *   « Scrooge (1970) — âge conseillé : dès 8 ans »   (homonym → year)
 *   « Billie, à la croisée des mondes — âge : dès 8 ans »
 *   « Twilight, chapitre 1 : Fascination — âge dès 13 ans »
 *
 * The first tail of `canonicalSeoTitleTails` that keeps the whole within
 * MAX_TITLE wins. Before, every override had its own shape (« : âge minimum ?
 * Dès 12 ans », « — à partir de quel âge ? », « Dès 8 ans · … »), and until
 * 4 Dec a long name got no override at all, its <title> falling back to
 * « — Dès 13 ans » without the word « âge ». Null when the age is unknown or
 * not even « — âge dès N ans » fits — the render path's `buildFicheTitle`
 * then handles the name better than a clipped override would.
 */
export function buildCanonicalSeoTitle({ title, age, year }: CanonicalSeoTitleInput): string | null {
  const name = title.trim()
  if (!name) return null
  const head = year ? `${name} (${year})` : name
  for (const tail of canonicalSeoTitleTails(age)) {
    if (head.length + tail.length <= MAX_TITLE) return head + tail
  }
  return null
}

/**
 * Is a stored `seoTitle` already in a canonical form for THIS fiche — its
 * exact name, one of the three canonical tails for the current age, and, when
 * a year is required (homonym), that year? Lets the SEO agent leave a
 * canonical title alone, whoever wrote it and whichever of the three forms it
 * uses. A year is accepted when none is required (a human may have chosen to
 * name it); a stale age never is. The legacy « <T> — dès N ans » (no « âge »)
 * is not canonical: the agent upgrades it when it next meets the fiche.
 */
export function isCanonicalSeoTitle(stored: string, ctx: CanonicalSeoTitleInput): boolean {
  const name = ctx.title.trim()
  const value = stored.trim()
  if (!name || !value.startsWith(name)) return false
  const tail = canonicalSeoTitleTails(ctx.age).find((t) => value.endsWith(t))
  if (!tail || value.length < name.length + tail.length) return false
  const middle = value.slice(name.length, value.length - tail.length)
  if (middle === "") return !ctx.year
  const year = middle.match(/^ \((\d{4})\)$/)
  if (!year) return false
  return ctx.year ? Number(year[1]) === ctx.year : true
}

interface FicheAgeInput {
  age?: number | null
  /** Pre-release / provisional: the age is an estimate (shouldHideContentAnalysis). */
  provisional?: boolean
}

/**
 * Meta-description lead — the verdict first, so the SERP answers « [titre] à
 * partir de quel âge ». « Dès 12 ans · Notre avis famille » / « Tous publics ·
 * Notre avis famille »; an estimate says so; no age, no claim (null).
 */
export function ficheAgeLead({ age, provisional }: FicheAgeInput): string | null {
  if (!isKnownAge(age)) return null
  if (provisional) return age === 0 ? "Estimé tous publics (à confirmer)" : `Âge conseillé dès ${age} ans (à confirmer)`
  return `${ageSentenceLabel(age)} · Notre avis famille`
}

/**
 * The social card's verdict pill: « Dès 12 ans » / « Tous publics », marked
 * « (à confirmer) » while it is only an estimate, « Repères famille » without
 * an age.
 */
export function ficheOgVerdict({ age, provisional }: FicheAgeInput): string {
  const label = ageSentenceLabel(age)
  if (!label) return "Repères famille"
  return provisional ? `${label} (à confirmer)` : label
}

/**
 * schema.org `typicalAgeRange` ("12-" = 12 and up; "0-" = « Tous publics »).
 * Omitted for an unknown age and for an estimate — we don't assert unconfirmed
 * ages to machines any more than to humans.
 */
export function ficheTypicalAgeRange({ age, provisional }: FicheAgeInput): string | null {
  return !provisional && isKnownAge(age) ? `${age}-` : null
}

/** Google shows roughly this many characters of a meta description. */
export const MAX_DESCRIPTION = 160

/** A synopsis that already opens on the age (« Dès 8 ans, … », « Conseillé dès 14 ans : … »). */
const AGE_OPENING = /^(?:(?:âge )?conseillé\s+)?(?:dès|à partir de)\s+\d{1,2}\s+ans\b|^(?:conseillé\s+)?(?:pour\s+)?tous publics\b/i

export interface FicheDescriptionInput extends FicheAgeInput {
  synopsis?: string | null
  /** « Film », « Série »… for the fallback sentences. */
  typeLabel: string
  releaseDate?: string | Date | null
  /** The work's display name — required for the analysis-led description. */
  title?: string | null
  /**
   * The fiche's content reasons (`buildFicheReasons`, src/lib/fiche-reasons.ts).
   * Pass them only when the analysis exists and is shown; null/undefined =
   * no analysis (provisional, pre-release, never analysed) → the synopsis
   * description below.
   */
  analysis?: AnalysisReasons | null
}

/** What the analysis-led description reads from `buildFicheReasons`. */
type AnalysisReasons = Pick<FicheReasons, "reasons" | "hasSignal" | "onlyUnnamedSignal"> &
  Partial<Pick<FicheReasons, "positives">>

/** Closing words of the analysis-led description. */
const ANALYSIS_TAIL = "L'analyse pour les parents."

/**
 * « Beetlejuice (1988) : conseillé dès 10 ans. Fantômes et créatures qui
 * peuvent effrayer, violence 2/5, langage 2/5. L'analyse pour les parents. »
 *
 * What sets the fiche apart in a SERP is the analysis, not a plot summary
 * every other site already shows. Reasons are dropped from the end until the
 * sentence fits MAX_DESCRIPTION; null when even the bare verdict cannot fit.
 */
export function buildAnalysisDescription({
  title,
  age,
  releaseDate,
  analysis,
}: {
  title: string
  age: number
  releaseDate?: string | Date | null
  analysis: AnalysisReasons
}): string | null {
  const name = title.trim()
  const inline = ageInlineLabel(age)
  if (!name || !inline) return null
  const year = releaseYearOf(releaseDate)
  const head = `${year ? `${name} (${year})` : name} : conseillé ${inline}.`

  const candidates: string[] = []
  for (let n = analysis.reasons.length; n >= 1; n--) {
    candidates.push(`${head} ${capitalizeFr(analysis.reasons.slice(0, n).join(", "))}. ${ANALYSIS_TAIL}`)
  }
  if (analysis.reasons.length === 0) {
    if (analysis.hasSignal) {
      // Nothing nameable (spoiler flags only): the fiche's positives first when
      // its scores carry some, the plain sentence as the shorter fallback.
      if (analysis.positives) candidates.push(`${head} ${unnamedSignalSentence(analysis.positives)} ${ANALYSIS_TAIL}`)
      candidates.push(`${head} ${UNNAMED_SIGNAL_SENTENCE} ${ANALYSIS_TAIL}`)
    } else {
      candidates.push(`${head} Aucun signal sensible majeur relevé. ${ANALYSIS_TAIL}`)
    }
  }
  candidates.push(`${head} ${ANALYSIS_TAIL}`)
  return candidates.find((c) => c.length <= MAX_DESCRIPTION) ?? null
}

function truncate(text: string, max: number): string {
  return text.length > max ? text.slice(0, max - 1).trimEnd() + "…" : text
}

/** Release year of a stored date (UTC), null when absent or implausible. */
export function releaseYearOf(date: string | Date | null | undefined): number | null {
  if (!date) return null
  const year = typeof date === "string" ? Number(date.slice(0, 4)) : date.getUTCFullYear()
  return Number.isInteger(year) && year >= 1870 && year <= 2100 ? year : null
}

/**
 * The fiche's meta description: the verdict first, then as much of the
 * synopsis as fits.
 *
 * Synopses rewritten by the SEO agent open on the age themselves (« Dès 8 ans,
 * adaptation musicale… »), so the lead « Dès 8 ans · Notre avis famille — »
 * used to say the age twice and push the story past the cut. When the
 * synopsis already carries the age, the lead drops its own copy — unless the
 * fiche is provisional, whose « (à confirmer) » must stay.
 *
 * The release year rides in the lead (« Film de 2001 ») so a franchise title
 * — Le Seigneur des anneaux, Fast & Furious — says which work it is.
 */
export function buildFicheDescription({
  age,
  provisional,
  synopsis,
  typeLabel,
  releaseDate,
  title,
  analysis,
}: FicheDescriptionInput): string {
  // Analysis-led when the analysis exists and the verdict is not an estimate.
  if (analysis && !provisional && isKnownAge(age) && title) {
    const described = buildAnalysisDescription({ title, age, releaseDate, analysis })
    if (described) return described
  }

  const lead = ficheAgeLead({ age, provisional })
  const text = synopsis?.trim() || ""
  const year = releaseYearOf(releaseDate)
  const work = year ? `${typeLabel} de ${year}` : null

  if (lead && text) {
    const head =
      !provisional && AGE_OPENING.test(text)
        ? [work, "Notre avis famille"].filter(Boolean).join(" · ") + " · "
        : [lead, work].filter(Boolean).join(" · ") + " — "
    return head + truncate(text, MAX_DESCRIPTION - head.length)
  }
  if (text) return truncate(work ? `${work} — ${text}` : text, MAX_DESCRIPTION)
  if (lead) return `${lead}. ${typeLabel} analysé par Totem Avisé pour les familles.`
  return `${typeLabel} analysé par Totem Avisé. Découvrez notre avis détaillé et recommandation d'âge pour les familles.`
}
