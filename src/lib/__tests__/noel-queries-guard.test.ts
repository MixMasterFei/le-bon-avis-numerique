// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest"

// The /noel fetchers wire the Christmas guard in (src/lib/noel/family-safe.ts):
// the films page, the gift page (and with it isNoelGiftGame → the fiches'
// gift-article link and Noël card) and the hub's cinema picks never list a
// title the guard drops, and the cinema picks stop at 10 ans.

const db = vi.hoisted(() => ({ prisma: { mediaItem: { findMany: vi.fn() } } }))
vi.mock("@/lib/prisma", () => db)
vi.mock("@/lib/prisma-retry", () => ({ withPrismaRetry: <T,>(fn: () => Promise<T>) => fn() }))
const cinema = vi.hoisted(() => ({ getCinemaMovies: vi.fn() }))
vi.mock("@/lib/cinema", () => cinema)

import {
  fetchChristmasFilmsByBand,
  fetchGiftGamesByBand,
  fetchHolidayCinemaPicks,
  NOEL_CINEMA_MAX_AGE,
} from "../noel/queries"

const SAFE_METRICS = { violence: 1, enrichmentConfidence: 1, toneTags: ["Joyeux et coloré"], sensitiveWarnings: [] }
const VIOLENT_NIGHT_METRICS = {
  violence: 5,
  enrichmentConfidence: 0.8,
  toneTags: ["Sombre et intense", "Humour décalé"],
  sensitiveWarnings: ["Violence intense ou graphique", "Sang ou blessures", "Violence", "Langage grossier"],
}
const SCROOGE_2026_METRICS = {
  violence: 3,
  enrichmentConfidence: 0.81,
  toneTags: ["Effrayant et angoissant", "Mystérieux et intrigant"],
  sensitiveWarnings: ["Scènes effrayantes ou angoissantes", "Images dérangeantes"],
}

const ids = (groups: { items: { id: string }[] }[]) => groups.flatMap((g) => g.items.map((i) => i.id))

beforeEach(() => vi.clearAllMocks())

describe("fetchChristmasFilmsByBand", () => {
  const film = (id: string, title: string, contentMetrics: object, age = 8) => ({
    id,
    title,
    posterUrl: "/p.jpg",
    releaseDate: new Date("2020-12-01"),
    expertAgeRec: age,
    officialRating: null,
    genres: ["Comédie"],
    topics: ["Noël"],
    isEnriched: true,
    tmdbRating: 7,
    tmdbVoteCount: 500,
    contentMetrics,
  })

  it("reads the guard's fields and drops a title it excludes", async () => {
    db.prisma.mediaItem.findMany.mockResolvedValue([
      film("grinch", "Le Grinch", SAFE_METRICS, 6),
      film("violent-night", "Violent Night 2", VIOLENT_NIGHT_METRICS, 12),
      film("scrooge-2026", "Scrooge", SCROOGE_2026_METRICS, 12),
      film("sans-analyse", "Un Noël sans analyse", null as unknown as object, 6),
    ])
    const groups = await fetchChristmasFilmsByBand(new Date("2026-12-06"))
    expect(ids(groups)).toEqual(["grinch"])
    const select = db.prisma.mediaItem.findMany.mock.calls[0][0].select
    expect(select).toMatchObject({ isEnriched: true, topics: true, genres: true, contentMetrics: expect.any(Object) })
  })
})

describe("fetchGiftGamesByBand", () => {
  const game = (id: string, title: string, over: object) => ({
    id,
    title,
    posterUrl: "/p.jpg",
    releaseDate: new Date("2024-01-01"),
    expertAgeRec: 10,
    officialRating: "PEGI_7",
    platforms: ["Switch"],
    tmdbRating: 8,
    tmdbVoteCount: 100,
    gameInGamePurchases: false,
    pegiDescriptors: [],
    genres: ["Plateforme"],
    topics: [],
    isEnriched: true,
    contentMetrics: SAFE_METRICS,
    ...over,
  })

  it("drops a horror-themed game and a gory one, keeps the rest (PEGI floor unchanged)", async () => {
    db.prisma.mediaItem.findMany.mockResolvedValue([
      game("mario", "Super Mario Odyssey", {}),
      game("mina", "Mina the Hollower", { topics: ["Fantasy", "Horreur"] }),
      game("hades-ii", "Hades II", {
        expertAgeRec: 12,
        officialRating: "PEGI_12",
        contentMetrics: { ...SAFE_METRICS, violence: 4, sensitiveWarnings: ["Sang ou blessures"] },
      }),
    ])
    expect(ids(await fetchGiftGamesByBand(new Date("2026-12-06")))).toEqual(["mario"])
  })
})

describe("fetchHolidayCinemaPicks", () => {
  const movie = (id: string, age: number, over: object = {}) => ({
    id,
    title: id,
    posterUrl: "/p.jpg",
    expertAgeRec: age,
    inDatabase: true,
    isProvisional: false,
    ...over,
  })

  it("caps « avec les enfants » at 10 ans (Xavier, 6 Dec 2026)", () => {
    expect(NOEL_CINEMA_MAX_AGE).toBe(10)
  })

  it("asks the cinema for ≤ 10 ans and keeps only verified titles the guard lets through", async () => {
    cinema.getCinemaMovies.mockResolvedValue([
      movie("asterix", 6),
      movie("scrooge-2026", 8),
      movie("provisoire", 6, { isProvisional: true }),
      movie("douze-ans", 12),
    ])
    db.prisma.mediaItem.findMany.mockResolvedValue([
      { id: "asterix", genres: ["Animation"], topics: [], isEnriched: true, contentMetrics: SAFE_METRICS },
      { id: "scrooge-2026", genres: ["Fantastique"], topics: ["Noël"], isEnriched: true, contentMetrics: SCROOGE_2026_METRICS },
      { id: "douze-ans", genres: ["Drame"], topics: [], isEnriched: true, contentMetrics: SAFE_METRICS },
    ])
    const picks = await fetchHolidayCinemaPicks()
    expect(cinema.getCinemaMovies).toHaveBeenCalledWith({ maxAge: 10 })
    expect(picks.map((p) => p.id)).toEqual(["asterix"])
    // The provisional title is never even looked up.
    expect(db.prisma.mediaItem.findMany.mock.calls[0][0].where.id.in).toEqual(["asterix", "scrooge-2026", "douze-ans"])
  })

  it("is empty — never unguarded — when the guard data cannot be read", async () => {
    cinema.getCinemaMovies.mockResolvedValue([movie("asterix", 6)])
    db.prisma.mediaItem.findMany.mockRejectedValue(new Error("db down"))
    await expect(fetchHolidayCinemaPicks()).resolves.toEqual([])
  })
})
