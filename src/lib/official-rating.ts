/**
 * Which stored `officialRating` values may be shown or published as an
 * OFFICIAL classification (« classif. officielle » chip, JSON-LD
 * `contentRating`, the « Classif. officielle » badge).
 *
 * `media_items.official_rating` mixes two kinds of value:
 *
 * - internal codes — `TOUS_PUBLICS`, `CSA_10/12/16/18` (films/séries) and
 *   `PEGI_3/7/12/16/18` (jeux). The CNC import
 *   (`src/app/api/admin/import-cnc-ratings/route.ts`, `mapCNCDecision`) only
 *   ever writes these film codes (never `CSA_10`: -10 is TV-only), and the
 *   game imports only PEGI codes (`pegi.internal`).
 * - raw certifications stored verbatim from the film database's French
 *   release entry: bare `U`, `TP`, `10`, `12`, `16`, `18`, `NR`…
 *   Volunteer-entered and often wrong (Deadpool & Wolverine stored « 16 »
 *   while the CNC says -12; Oppenheimer « 16 », CNC Tous publics). They stay
 *   in the row — the age estimation still reads them — but are never
 *   presented as an official rating.
 *
 * Known limit: today's imports (`mapCertificationToInternal` in
 * `src/lib/tmdb.ts`, used by `createMovieFromTmdb` / `createTvFromTmdb` and
 * the backfill routes) translate that same volunteer certification into the
 * internal `TOUS_PUBLICS` / `CSA_*` codes, and nothing records which source
 * wrote a row. The code alone cannot tell those apart from a CNC import, so
 * they pass; only the unmapped raw values are filtered here.
 *
 * Only internal codes of the family matching the media type pass: a book's
 * `TOUS_PUBLICS` (set by the Google Books import, books have no French
 * classification) is not one, nor a PEGI code on a film.
 *
 * The `CSA_*` names are legacy data codes (the CSA became the Arcom in 2022):
 * never render them, render `verifiedOfficialRatingLabel` instead.
 */

const FILM_TV_CODES: Record<string, string> = {
  TOUS_PUBLICS: "Tous publics",
  CSA_10: "-10",
  CSA_12: "-12",
  CSA_16: "-16",
  CSA_18: "-18",
}

const GAME_CODES: Record<string, string> = {
  PEGI_3: "PEGI 3",
  PEGI_7: "PEGI 7",
  PEGI_12: "PEGI 12",
  PEGI_16: "PEGI 16",
  PEGI_18: "PEGI 18",
}

function codesFor(type: string): Record<string, string> | null {
  if (type === "MOVIE" || type === "TV") return FILM_TV_CODES
  if (type === "GAME" || type === "APP") return GAME_CODES
  return null
}

/** True only for a code that comes from an official source (CNC / PEGI internal codes). */
export function isVerifiedOfficialRating(rating: string | null | undefined, type: string): boolean {
  if (!rating) return false
  const codes = codesFor(type)
  return codes != null && Object.prototype.hasOwnProperty.call(codes, rating)
}

/**
 * French label of a verified official rating (« Tous publics », « -12 »,
 * « PEGI 7 »), or null when the stored value is missing or unverified —
 * callers render nothing in that case.
 */
export function verifiedOfficialRatingLabel(rating: string | null | undefined, type: string): string | null {
  if (!rating || !isVerifiedOfficialRating(rating, type)) return null
  return codesFor(type)![rating]
}
