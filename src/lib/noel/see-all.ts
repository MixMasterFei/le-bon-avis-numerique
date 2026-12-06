import { isChristmasThemed } from "@/lib/seasonal"
import { isChristmasFamilySafe, type ChristmasGuardItem } from "./family-safe"
import { NOEL_AGE_BANDS, weightedRating } from "./selection"

// The « Voir tout » pages of the Noël set (6 Dec 2026, Xavier): the /noel hub's
// cinema block and the films page's « Tous les films de Noël de cet âge »
// used to land on the generic catalogue (/films?sort=cinema,
// /films/recherche?topics=Noël…), which never ran the Christmas guard — one
// click from « avec les enfants » and Violent Night 2 was back. Rule: no
// horror, frightening or violent title on anything linked to Christmas.
//
// Dedicated routes rather than a `noel=1` marker on the generic pages: those
// pages have four data paths each (cinema, DB browse, family re-rank, and a
// client-side fetch to /api/db/movies or /api/filter/smart for the public) and
// four URL builders that rebuild the query string from scratch, so a marker
// would have to be threaded through all of them — one forgotten path and the
// list is unguarded again. Here the route IS the marker: every link the page
// builds (age chips, pagination) stays on it, and the generic pages are
// untouched.
//
// Pure (no Prisma, no Next): pinned by src/lib/__tests__/noel-see-all.test.ts.

export const NOEL_CINEMA_PATH = "/noel/au-cinema"
export const NOEL_FILMS_ALL_PATH = "/noel/films-en-famille/tous"

/** Oldest age listed by the films page — its « Voir tout » never goes further. */
export const NOEL_FILMS_MAX_AGE = NOEL_AGE_BANDS[NOEL_AGE_BANDS.length - 1].max

export const NOEL_SEE_ALL_PAGE_SIZE = 24

/** Shown on every « Voir tout » page, so the parent sees why the list differs from the catalogue. */
export const NOEL_GUARD_LINE = "Sélection de Noël : sans film qui fait peur ni film violent"

/**
 * The `age` URL param, never above the origin's cap: `?age=16` on the cinema
 * page still reads 10. Missing, garbage or negative → the cap.
 */
export function parseNoelAge(raw: string | null | undefined, cap: number): number {
  if (raw == null || !/^\d{1,2}$/.test(raw.trim())) return cap
  return Math.min(Number(raw.trim()), cap)
}

/** Age chips under the cap: each band's upper bound below it, then the cap itself. */
export function noelAgeChoices(cap: number): number[] {
  const maxes = NOEL_AGE_BANDS.map((b) => b.max).filter((m) => m < cap)
  return [...new Set([...maxes, cap])]
}

/** Link that stays on the « Voir tout » route (age chips, pagination). Defaults are left out. */
export function noelSeeAllHref(path: string, cap: number, opts: { age?: number; page?: number } = {}): string {
  const sp = new URLSearchParams()
  const age = opts.age == null ? cap : Math.min(opts.age, cap)
  if (age !== cap) sp.set("age", String(age))
  if (opts.page && opts.page > 1) sp.set("page", String(opts.page))
  const qs = sp.toString()
  return qs ? `${path}?${qs}` : path
}

export interface ChristmasFilmRow extends ChristmasGuardItem {
  title: string
  expertAgeRec: number | null
  tmdbRating?: number | null
  tmdbVoteCount?: number | null
}

/**
 * The Christmas films a Noël page may list, best first: Christmas-themed,
 * through the Christmas guard, age ≤ `maxAge`. Guard BEFORE ranking and
 * pagination, so the next title takes a dropped one's slot. Shared by the
 * films page (per band) and its « Voir tout » page.
 */
export function selectChristmasFilms<T extends ChristmasFilmRow>(
  rows: readonly T[],
  maxAge: number,
): (T & { score: number })[] {
  return rows
    .filter(
      (r) =>
        typeof r.expertAgeRec === "number" &&
        r.expertAgeRec <= maxAge &&
        isChristmasThemed(r) &&
        isChristmasFamilySafe(r),
    )
    .map((r) => ({ ...r, score: weightedRating(r.tmdbRating, r.tmdbVoteCount, 200, 6.5) }))
    .sort((a, b) => b.score - a.score)
}

/** One page of an already guarded list; `outOfRange` when the page is past the last one. */
export function paginateNoel<T>(
  items: readonly T[],
  page: number,
  size: number = NOEL_SEE_ALL_PAGE_SIZE,
): { items: T[]; page: number; totalPages: number; outOfRange: boolean } {
  const totalPages = Math.max(1, Math.ceil(items.length / size))
  return {
    items: items.slice((page - 1) * size, page * size),
    page,
    totalPages,
    outOfRange: page > totalPages,
  }
}
