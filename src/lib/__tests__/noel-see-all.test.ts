// @vitest-environment node
import { readdirSync, readFileSync, statSync } from "node:fs"
import path from "node:path"
import { describe, expect, it } from "vitest"
import {
  NOEL_CINEMA_PATH,
  NOEL_FILMS_ALL_PATH,
  NOEL_FILMS_MAX_AGE,
  NOEL_GUARD_LINE,
  noelAgeChoices,
  noelSeeAllHref,
  paginateNoel,
  parseNoelAge,
  selectChristmasFilms,
  type ChristmasFilmRow,
} from "../noel/see-all"

// The Noël « Voir tout » pages (6 Dec 2026, Xavier: no horror, frightening or
// violent title on anything linked to Christmas). The rows below are the
// catalogue's stored data on 6 Dec 2026 (title, age, votes, genres, topics,
// content metrics), read with read-only SQL — copied, never invented.

const row = (
  title: string,
  expertAgeRec: number,
  tmdbRating: number,
  tmdbVoteCount: number,
  genres: string[],
  topics: string[],
  violence: number,
  enrichmentConfidence: number,
  toneTags: string[],
  sensitiveWarnings: string[],
): ChristmasFilmRow & { id: string } => ({
  id: title,
  title,
  expertAgeRec,
  tmdbRating,
  tmdbVoteCount,
  genres,
  topics,
  isEnriched: true,
  contentMetrics: { violence, enrichmentConfidence, toneTags, sensitiveWarnings },
})

// aece2bef-141c-426c-9edc-fdd236e6981a
const SCROOGE_2026 = {
  ...row(
    "Scrooge",
    12,
    7.6,
    204,
    ["Fantastique", "Comédie"],
    ["Fantastique", "Comédie", "Noël", "Contes", "Histoire"],
    3,
    0.81,
    ["Effrayant et angoissant", "Mystérieux et intrigant"],
    ["Scènes effrayantes ou angoissantes", "Images dérangeantes", "Thèmes de mort ou de deuil", "Détresse émotionnelle"],
  ),
  id: "aece2bef-141c-426c-9edc-fdd236e6981a",
}
// c63c8ba1-fdb4-46be-8d07-73e36c2dddcf
const VIOLENT_NIGHT_2 = {
  ...row(
    "Violent Night 2",
    16,
    6.6,
    8,
    ["Action", "Comédie", "Fantastique"],
    ["Comédie", "Fantastique", "Mythologie", "Noël"],
    5,
    0.8,
    ["Sombre et intense", "Humour décalé"],
    ["Violence intense ou graphique", "Sang ou blessures", "Violence", "Langage grossier"],
  ),
  id: "c63c8ba1-fdb4-46be-8d07-73e36c2dddcf",
}
// b41c18ee-c9e7-43db-893e-b4e20542f97c
const SCROOGE_1970 = {
  ...row(
    "Scrooge",
    8,
    6.8,
    162,
    ["Fantastique", "Drame", "Familial"],
    ["Noël"],
    1,
    0.95,
    ["Nostalgique et poétique", "Mélancolique et touchant"],
    ["Scènes effrayantes ou angoissantes", "Thèmes de mort ou de deuil", "Détresse émotionnelle"],
  ),
  id: "b41c18ee-c9e7-43db-893e-b4e20542f97c",
}
// c97a2fff-9a1c-4f82-81b5-d9ed780a7303
const SCROOGE_1951 = {
  ...row(
    "Scrooge (Un Conte De Noël)",
    8,
    7.44,
    367,
    ["Fantastique", "Drame"],
    ["Noël"],
    2,
    0.86,
    ["Sombre et tendu", "Nostalgique et poétique"],
    ["Scènes effrayantes ou angoissantes", "Thèmes de mort ou de deuil", "Détresse émotionnelle"],
  ),
  id: "c97a2fff-9a1c-4f82-81b5-d9ed780a7303",
}
// 200a4e59-608f-47b1-ad8e-8cb149287c17
const GRINCH_2018 = {
  ...row(
    "Le Grinch",
    6,
    6.869,
    4401,
    ["Familial", "Comédie", "Animation"],
    ["Noël"],
    1,
    1,
    ["Drôle et léger", "Joyeux et coloré"],
    ["Scènes effrayantes ou angoissantes", "Détresse émotionnelle", "Comportements à risque imités"],
  ),
  id: "200a4e59-608f-47b1-ad8e-8cb149287c17",
}

const ALL = [SCROOGE_2026, VIOLENT_NIGHT_2, SCROOGE_1970, SCROOGE_1951, GRINCH_2018]

describe("selectChristmasFilms — the « Tous les films de Noël » list", () => {
  it("excludes Scrooge (2026) and Violent Night 2 by the guard, not by the age (asked up to 16)", () => {
    const ids = selectChristmasFilms(ALL, 16).map((r) => r.id)
    expect(ids).not.toContain(SCROOGE_2026.id)
    expect(ids).not.toContain(VIOLENT_NIGHT_2.id)
  })

  it("keeps the classic Scrooges and Le Grinch, best first (weighted rating)", () => {
    expect(selectChristmasFilms(ALL, 14).map((r) => r.id)).toEqual([
      SCROOGE_1951.id,
      GRINCH_2018.id,
      SCROOGE_1970.id,
    ])
  })

  it("applies the age: up to 6 ans leaves Le Grinch alone", () => {
    expect(selectChristmasFilms(ALL, 6).map((r) => r.id)).toEqual([GRINCH_2018.id])
  })

  it("drops a non-Christmas film and a title without analysis (fail-closed)", () => {
    const totoro = { ...GRINCH_2018, id: "totoro", title: "Mon voisin Totoro", topics: [] }
    const noAnalysis = { ...GRINCH_2018, id: "sans-analyse", contentMetrics: null }
    expect(selectChristmasFilms([totoro, noAnalysis, GRINCH_2018], 14).map((r) => r.id)).toEqual([GRINCH_2018.id])
  })
})

describe("the age param never goes past the origin's cap", () => {
  it("reads the cap when the param is missing, garbage or above it", () => {
    expect(parseNoelAge(undefined, 10)).toBe(10)
    expect(parseNoelAge("abc", 10)).toBe(10)
    expect(parseNoelAge("-3", 10)).toBe(10)
    expect(parseNoelAge("16", 10)).toBe(10)
    expect(parseNoelAge("18", NOEL_FILMS_MAX_AGE)).toBe(14)
  })

  it("keeps an age under the cap", () => {
    expect(parseNoelAge("8", 10)).toBe(8)
    expect(parseNoelAge("5", NOEL_FILMS_MAX_AGE)).toBe(5)
  })

  it("offers the band bounds under the cap, then the cap", () => {
    expect(noelAgeChoices(10)).toEqual([5, 8, 10])
    expect(noelAgeChoices(NOEL_FILMS_MAX_AGE)).toEqual([5, 8, 11, 14])
  })
})

describe("links built by the « Voir tout » pages stay on their route", () => {
  it("age chips and pagination keep the route, defaults left out", () => {
    expect(noelSeeAllHref(NOEL_CINEMA_PATH, 10)).toBe("/noel/au-cinema")
    expect(noelSeeAllHref(NOEL_CINEMA_PATH, 10, { age: 16 })).toBe("/noel/au-cinema")
    expect(noelSeeAllHref(NOEL_CINEMA_PATH, 10, { age: 5, page: 2 })).toBe("/noel/au-cinema?age=5&page=2")
    expect(noelSeeAllHref(NOEL_FILMS_ALL_PATH, 14, { age: 8 })).toBe("/noel/films-en-famille/tous?age=8")
    expect(noelSeeAllHref(NOEL_FILMS_ALL_PATH, 14, { age: 14, page: 1 })).toBe("/noel/films-en-famille/tous")
  })

  it("paginates the guarded list (the guard ran before, so slots refill)", () => {
    const items = Array.from({ length: 30 }, (_, i) => i)
    expect(paginateNoel(items, 2)).toEqual({ items: items.slice(24), page: 2, totalPages: 2, outOfRange: false })
    expect(paginateNoel(items, 3).outOfRange).toBe(true)
    expect(paginateNoel([], 1)).toEqual({ items: [], page: 1, totalPages: 1, outOfRange: false })
  })

  it("carries the guard line the parent reads", () => {
    expect(NOEL_GUARD_LINE).toBe("Sélection de Noël : sans film qui fait peur ni film violent")
  })
})

// The gap closed on 6 Dec 2026: no Christmas surface may link to a generic
// listing page, which never runs the guard. A new « Voir tout » must go to a
// guarded route (src/lib/noel/see-all.ts).
describe("Christmas surfaces never link to the generic catalogue", () => {
  const root = path.resolve(__dirname, "../..")
  const dirs = ["app/noel", "components/noel", "lib/noel"].map((d) => path.join(root, d))
  const files = (dir: string): string[] =>
    readdirSync(dir).flatMap((name) => {
      const full = path.join(dir, name)
      if (name === "__tests__") return []
      return statSync(full).isDirectory() ? files(full) : /\.tsx?$/.test(name) ? [full] : []
    })
  // A link literal to /films, /series, /jeux, /recherche (with a query or
  // their /recherche sub-page) — not /jeux/quel-age or /jeux/guide/….
  const GENERIC = /["'`](\/(?:films|series|jeux)(?:\/recherche)?|\/recherche)(?:\?|["'`]|\$\{)/

  it("finds no generic listing href in src/app/noel, src/components/noel, src/lib/noel", () => {
    const offenders = dirs
      .flatMap(files)
      .flatMap((f) =>
        readFileSync(f, "utf8")
          .split("\n")
          .filter((line) => !line.trim().startsWith("//") && !line.trim().startsWith("*") && GENERIC.test(line))
          .map((line) => `${path.relative(root, f)}: ${line.trim()}`),
      )
    expect(offenders).toEqual([])
  })

  it("the pattern does catch the old links", () => {
    expect(GENERIC.test('href={`/films?sort=cinema&maxAge=${NOEL_CINEMA_MAX_AGE}`}')).toBe(true)
    expect(GENERIC.test('<Link href="/films?sort=cinema" className="x">')).toBe(true)
    expect(GENERIC.test('href: `/films/recherche?topics=${encodeURIComponent("Noël")}`,')).toBe(true)
    expect(GENERIC.test('<Link href="/jeux/quel-age">')).toBe(false)
  })
})
