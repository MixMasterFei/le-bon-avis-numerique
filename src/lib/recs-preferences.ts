import { genresWithHorrorTheme } from "@/lib/disliked-genres"
import { computeGenreScore } from "@/lib/family-fit-score"
import { avoidTopicScore } from "@/lib/avoid-topics"

/**
 * What a member's dislikes do to one recommendation, with the same rules as the
 * family-fit score: 0 = never recommend it (hard dislike such as Horreur or
 * Thriller, or a topic to avoid), 0.5–0.75 = softer dislike (Romance, Drame…),
 * ranked lower, 1 = nothing against it.
 */
export function dislikeMultiplier(
  media: { type: string; genres: string[]; topics: string[]; expertAgeRec: number | null; sensitiveWarnings: string[] | undefined },
  prefs: { dislikedGenres: string[]; avoidTopics: string[] },
): number {
  if (avoidTopicScore(media, prefs.avoidTopics) === 0) return 0
  // Without favourites the neutral genre score is 0.5, so ×2 brings it back to 1.
  return computeGenreScore(genresWithHorrorTheme(media), [], prefs.dislikedGenres) * 2
}
