import { prisma } from "@/lib/prisma"
import { withPrismaRetry } from "@/lib/prisma-retry"
import { NON_POSTER_URLS } from "@/lib/media-route"
import { guideKeyForTitle } from "@/lib/game-guides"
import { isGuideReleased } from "@/lib/game-guide-flag"
import { getCinemaMovies } from "@/lib/cinema"
import { avantPremiereLabel } from "@/lib/cinema-policy"
import { getMovieReleaseDates } from "@/lib/tmdb"
import { hasInGamePurchases } from "@/lib/game-practical-sheet"
import { CHRISTMAS_GUARD_SELECT, isChristmasFamilySafe } from "./family-safe"
import { selectChristmasFilms } from "./see-all"
import {
  NOEL_AGE_BANDS,
  dropAddOns,
  effectiveGameAge,
  familyCinemaPicks,
  giftOrder,
  giftPlatforms,
  groupByBand,
  homonymTitles,
  needsYear,
  onCurrentConsole,
  weightedRating,
  type BandGroup,
} from "./selection"

// Server fetchers for the /noel pages. Everything a parent reads (age, title,
// poster) comes from the catalogue at request time; the rules that decide
// what is listed live in ./selection.ts.
//
// Both lists are expert-only: `isEnriched: true`, like every curated surface
// (a provisional age is a genre guess and can't be a family recommendation).
//
// Every list here goes through the Christmas guard (./family-safe.ts: no
// horror, frightening, dark or violent title on a Noël surface) BEFORE
// ranking and banding, so the next title takes a dropped one's slot and the
// JSON-LD (built from the same groups) always matches what is rendered.

const OLDEST = NOEL_AGE_BANDS[NOEL_AGE_BANDS.length - 1].max

export interface NoelCard {
  id: string
  type: "MOVIE" | "GAME"
  title: string
  /** Release year, printed only when another card carries the same title. */
  disambiguationYear: number | null
  posterUrl: string | null
  expertAgeRec: number
  officialRating: string | null
  platforms: string[]
  /** Parents' guide key, only when the guides are public. */
  guideKey: string | null
  /** Games: in-game purchases are signalled (fact or PEGI descriptor). */
  inGamePurchases: boolean
  /** Cinema: « Avant-première · sortie le 9 décembre » for a film not yet released in France. */
  releaseNote?: string | null
}

// Accent variants: Postgres ILIKE does not fold « ë ». The prefilter only
// narrows the read — the exact rule is `isChristmasThemed` below.
const CHRISTMAS_TITLE_TOKENS = [
  "noël",
  "noel",
  "christmas",
  "xmas",
  "giftmas",
  "santa",
  "jingle",
  "nutcracker",
  "réveillon",
  "reveillon",
  "scrooge",
  "grinch",
]

export const NOEL_FILMS_PER_BAND = 12
export const NOEL_FILM_EXCLUDED_GENRES = ["Horreur", "Thriller", "Crime"] as const
export const NOEL_GAMES_PER_BAND = 10
/** Nintendo Switch launch: the oldest generation still sold in shops. */
export const GIFT_RELEASE_FLOOR = new Date("2017-01-01T00:00:00Z")

/** A guide link only for a released guide — never a link to a 404. */
function releasedGuideKey(title: string): string | null {
  const key = guideKeyForTitle(title)
  return key && isGuideReleased(key) ? key : null
}

function christmasFilmsQuery(maxAge: number, now: Date) {
  return {
    where: {
      type: "MOVIE" as const,
      isEnriched: true,
      posterUrl: { not: null, notIn: [...NON_POSTER_URLS] },
      expertAgeRec: { not: null, lte: maxAge },
      releaseDate: { lte: now },
      // « Piège de cristal » happens at Christmas; it is not a « film de
      // Noël en famille ».
      NOT: { genres: { hasSome: [...NOEL_FILM_EXCLUDED_GENRES] } },
      // Vote floor: keeps a 3-vote TV movie from outranking the classics.
      tmdbVoteCount: { gte: 50 },
      OR: [
        { topics: { hasSome: ["Noël", "noel"] } },
        ...CHRISTMAS_TITLE_TOKENS.map((t) => ({ title: { contains: t, mode: "insensitive" as const } })),
      ],
    },
    select: {
      id: true,
      title: true,
      posterUrl: true,
      releaseDate: true,
      expertAgeRec: true,
      officialRating: true,
      tmdbRating: true,
      tmdbVoteCount: true,
      ...CHRISTMAS_GUARD_SELECT,
    },
    take: 600,
  }
}

interface ChristmasFilmRecord {
  id: string
  title: string
  posterUrl: string | null
  releaseDate: Date | null
  expertAgeRec: number | null
  officialRating: string | null
}

function christmasFilmCard(r: ChristmasFilmRecord, homonyms: Set<string>): NoelCard {
  return {
    id: r.id,
    type: "MOVIE",
    title: r.title,
    disambiguationYear: needsYear(r.title, homonyms) ? (r.releaseDate?.getFullYear() ?? null) : null,
    posterUrl: r.posterUrl,
    expertAgeRec: r.expertAgeRec!,
    officialRating: r.officialRating,
    platforms: [],
    guideKey: null,
    inGamePurchases: false,
  }
}

/** Films de Noël, enrichis, passés au garde-fou, rangés par tranche d'âge. */
export async function fetchChristmasFilmsByBand(now: Date = new Date()): Promise<BandGroup<NoelCard>[]> {
  const rows = await withPrismaRetry(() => prisma.mediaItem.findMany(christmasFilmsQuery(OLDEST, now)))

  const ranked = selectChristmasFilms(rows, OLDEST)
  const groups = groupByBand(ranked, (r) => r.expertAgeRec, NOEL_FILMS_PER_BAND)
  const homonyms = homonymTitles(groups.flatMap((g) => g.items))

  return groups.map(({ band, items }) => ({
    band,
    items: items.map((r) => christmasFilmCard(r, homonyms)),
  }))
}

/**
 * A « Voir tout » list: `unavailable` when the catalogue or the guard's data
 * could not be read — the page then says so calmly and lists nothing, never
 * an unguarded list.
 */
export type NoelListResult = { status: "ok"; items: NoelCard[] } | { status: "unavailable" }

/**
 * Every Christmas film up to `maxAge` (never past the films page's oldest
 * band), guarded and ranked — the « Tous les films de Noël de cet âge » page.
 * Same query and the same rule as the films page, without the per-band cap.
 */
export async function fetchAllChristmasFilms(maxAge: number, now: Date = new Date()): Promise<NoelListResult> {
  const cap = Math.min(maxAge, OLDEST)
  try {
    const rows = await withPrismaRetry(() => prisma.mediaItem.findMany(christmasFilmsQuery(cap, now)))
    const ranked = selectChristmasFilms(rows, cap)
    const homonyms = homonymTitles(ranked)
    return { status: "ok", items: ranked.map((r) => christmasFilmCard(r, homonyms)) }
  } catch (err) {
    console.error("[noel] fetchAllChristmasFilms failed", err)
    return { status: "unavailable" }
  }
}

/** Jeux vidéo à offrir : jeux enrichis, classés PEGI, sur une console actuelle. */
export async function fetchGiftGamesByBand(now: Date = new Date()): Promise<BandGroup<NoelCard>[]> {
  const rows = await withPrismaRetry(() =>
    prisma.mediaItem.findMany({
      where: {
        type: "GAME",
        isEnriched: true,
        posterUrl: { not: null, notIn: [...NON_POSTER_URLS] },
        expertAgeRec: { not: null, lte: OLDEST },
        // A PEGI on the box: something a parent can check in the shop.
        officialRating: { startsWith: "PEGI_" },
        // Current-generation releases only. Older titles listed on Switch or
        // PS5 are often emulation catalogue entries (« Pokémon FireRed »)
        // that cannot be bought as a boxed present.
        releaseDate: { gte: GIFT_RELEASE_FLOOR, lte: now },
        platforms: { hasSome: ["Switch 2", "Switch", "PS5", "Xbox Series"] },
        dataQualityScore: { gte: 80 },
        tmdbVoteCount: { gte: 20 },
      },
      select: {
        id: true,
        title: true,
        posterUrl: true,
        releaseDate: true,
        expertAgeRec: true,
        officialRating: true,
        platforms: true,
        tmdbRating: true,
        tmdbVoteCount: true,
        gameInGamePurchases: true,
        pegiDescriptors: true,
        // Horror theme, fear tone, gore, violence ≥ 4: off the gift page (the
        // PEGI floor above stays as is). The fiches' gift-article link and
        // Noël card read this list (./gift-membership.ts), so they follow.
        ...CHRISTMAS_GUARD_SELECT,
      },
      take: 1500,
    }),
  )

  const pool = dropAddOns(
    rows
      .filter((r) => onCurrentConsole(r.platforms) && isChristmasFamilySafe(r))
      .map((r) => ({
        ...r,
        effectiveAge: effectiveGameAge(r.expertAgeRec, r.officialRating),
        score: weightedRating(r.tmdbRating, r.tmdbVoteCount, 50, 7),
      })),
  )

  const all = groupByBand(pool, (r) => r.effectiveAge, Number.POSITIVE_INFINITY)
  const groups = all.map(({ band, items }) => ({
    band,
    items: giftOrder(items, now, 18, 4).slice(0, NOEL_GAMES_PER_BAND),
  }))
  const homonyms = homonymTitles(groups.flatMap((g) => g.items))

  return groups.map(({ band, items }) => ({
    band,
    items: items.map(
      (r): NoelCard => ({
        id: r.id,
        type: "GAME",
        title: r.title,
        disambiguationYear: needsYear(r.title, homonyms) ? (r.releaseDate?.getFullYear() ?? null) : null,
        posterUrl: r.posterUrl,
        // The card prints our own age, as on the fiche; the band was chosen
        // from the stricter of that age and the PEGI (see effectiveGameAge).
        expertAgeRec: r.expertAgeRec!,
        officialRating: r.officialRating,
        platforms: giftPlatforms(r.platforms),
        guideKey: releasedGuideKey(r.title),
        // Not a reason to leave a game out: a parent buying it needs to know.
        inGamePurchases: hasInGamePurchases(r),
      }),
    ),
  }))
}

/** « Au cinéma en ce moment, avec les enfants » cap — 12 → 10 on 6 Dec 2026 (Xavier). */
export const NOEL_CINEMA_MAX_AGE = 10

/**
 * Films en salle pour les vacances : fiche vérifiée, âge ≤ `maxAge` (never
 * above NOEL_CINEMA_MAX_AGE), passés au garde-fou de Noël. The cinema rows
 * carry no warnings, so the guard's fields are read for the candidates.
 * Never throws; when they cannot be read the result is `unavailable` — never
 * an unguarded list. Guard before the limit, so the next film fills a slot.
 */
export async function fetchHolidayCinema(
  maxAge: number = NOEL_CINEMA_MAX_AGE,
  limit: number = Number.POSITIVE_INFINITY,
): Promise<NoelListResult> {
  const cap = Math.min(maxAge, NOEL_CINEMA_MAX_AGE)
  let movies: Awaited<ReturnType<typeof getCinemaMovies>> = []
  let safeIds: Set<string>
  try {
    movies = await getCinemaMovies({ maxAge: cap })
    const candidateIds = movies.filter((m) => m.inDatabase && !m.isProvisional).map((m) => m.id)
    if (candidateIds.length === 0) return { status: "ok", items: [] }
    const rows = await withPrismaRetry(() =>
      prisma.mediaItem.findMany({
        where: { id: { in: candidateIds } },
        select: { id: true, ...CHRISTMAS_GUARD_SELECT },
      }),
    )
    safeIds = new Set(rows.filter((r) => isChristmasFamilySafe(r)).map((r) => r.id))
  } catch (err) {
    console.error("[noel] fetchHolidayCinema failed", err)
    return { status: "unavailable" }
  }
  const guarded = movies.filter((m) => safeIds.has(m.id))
  const picks = familyCinemaPicks(guarded, cap, limit)
  // French theatrical date per film shown (cached 1 h). A failed lookup only
  // loses the date: the label then falls back to « En avant-première ».
  const releaseDates = await Promise.all(
    picks.map((m) => getMovieReleaseDates(m.tmdbId).catch(() => null)),
  )
  const now = new Date()
  return {
    status: "ok",
    items: picks.map((m, i) => ({
      id: m.id,
      type: "MOVIE" as const,
      title: m.title,
      disambiguationYear: null,
      posterUrl: m.posterUrl,
      expertAgeRec: m.expertAgeRec!,
      officialRating: null,
      platforms: [],
      guideKey: null,
      inGamePurchases: false,
      releaseNote: avantPremiereLabel({ nowPlayingReleaseDate: m.releaseDate, frReleaseDates: releaseDates[i] }, now),
    })),
  }
}

/** The /noel hub's picks. Never throws; empty when the list is unavailable. */
export async function fetchHolidayCinemaPicks(limit = 10): Promise<NoelCard[]> {
  const result = await fetchHolidayCinema(NOEL_CINEMA_MAX_AGE, limit)
  return result.status === "ok" ? result.items : []
}
