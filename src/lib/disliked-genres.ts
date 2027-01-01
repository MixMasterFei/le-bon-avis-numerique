import { MATURE_GENRES } from "@/lib/family-fit-score"
import { normalizeTag } from "@/lib/preference-vector/vocabulary"
import {
  QUIZ_HARD_AVOID_GENRES,
  QUIZ_SOFT_DISLIKE_GENRES,
} from "@/lib/preference-quiz-config"

/** Genres that trigger hard exclusion in SQL filters and genreScore === 0. */
export function isHardBlockDislikedGenre(genre: string): boolean {
  return MATURE_GENRES.has(normalizeTag(genre))
}

/** Split stored dislikedGenres for quiz UI prefill. */
export function partitionDislikedGenres(dislikedGenres: string[]): {
  hardAvoid: string[]
  softDislike: string[]
} {
  const hardAvoid: string[] = []
  const softDislike: string[] = []
  for (const g of dislikedGenres) {
    if (isHardBlockDislikedGenre(g)) hardAvoid.push(g)
    else softDislike.push(g)
  }
  return { hardAvoid, softDislike }
}

export function mergeDislikedGenres(hardAvoid: string[], softDislike: string[]): string[] {
  return [...new Set([...hardAvoid, ...softDislike])]
}

/** Only mature / extreme genres are removed at the SQL layer. */
export function dislikedGenresForHardExclusion(dislikedGenres: string[]): string[] {
  return [...new Set(dislikedGenres.filter(isHardBlockDislikedGenre))]
}

/**
 * Games carry horror as a THEME (topic), never as a genre: Phasmophobia is
 * « Puzzle, Tactique, Indé » with the topic « Horreur ». Every check of a
 * disliked genre therefore reads the genres through this helper.
 *
 * Games recommended from 10 or younger are left alone: there the tag only
 * means a haunted-house look (Luigi's Mansion 3, 7+), the same reading as
 * age-floor.ts.
 */
export const HORROR_THEME_FAMILY_MAX_AGE = 10
const HORROR_THEMES = ["Horreur", "horreur", "Horror", "horror"]

export function genresWithHorrorTheme(media: {
  type: string
  genres: string[]
  topics?: string[] | null
  expertAgeRec?: number | null
}): string[] {
  if (media.type !== "GAME") return media.genres
  if (media.expertAgeRec != null && media.expertAgeRec <= HORROR_THEME_FAMILY_MAX_AGE) return media.genres
  if (!(media.topics ?? []).some((t) => HORROR_THEMES.includes(t))) return media.genres
  return media.genres.includes("Horreur") ? media.genres : [...media.genres, "Horreur"]
}

/** SQL twin of `genresWithHorrorTheme`: the NOT entry for a strict query, or null. */
export function horrorThemeExclusion(mediaType: string, blockedGenres: string[]) {
  if (mediaType !== "GAME" || !blockedGenres.some((g) => HORROR_THEMES.includes(g))) return null
  return {
    topics: { hasSome: HORROR_THEMES },
    OR: [{ expertAgeRec: null }, { expertAgeRec: { gt: HORROR_THEME_FAMILY_MAX_AGE } }],
  }
}

export function isQuizHardAvoidGenre(genre: string): boolean {
  const n = normalizeTag(genre)
  return QUIZ_HARD_AVOID_GENRES.some((g) => normalizeTag(g) === n)
}

export function isQuizSoftDislikeGenre(genre: string): boolean {
  const n = normalizeTag(genre)
  return QUIZ_SOFT_DISLIKE_GENRES.some((g) => normalizeTag(g) === n)
}
