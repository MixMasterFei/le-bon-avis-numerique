import { describe, expect, it } from "vitest"
import {
  dislikedGenresForHardExclusion,
  genresWithHorrorTheme,
  horrorThemeExclusion,
  isHardBlockDislikedGenre,
  mergeDislikedGenres,
  partitionDislikedGenres,
} from "../disliked-genres"
import { computeGenreScore } from "../family-fit-score"
import { scoreUpcomingForMember } from "../upcoming-fit"
import { EMPTY_VECTOR } from "../preference-vector"
import { buildSmartFilterWhere } from "@/app/api/filter/smart/scoring"

// Real catalogue rows, 1 Jan 2027.
const PHASMOPHOBIA = {
  type: "GAME",
  genres: ["Puzzle", "Tactique", "Indé"],
  topics: ["Horreur", "Enquête/Mystère", "Fantastique"],
  expertAgeRec: 16,
}
const LUIGIS_MANSION_3 = { type: "GAME", genres: ["Aventure"], topics: ["Horreur", "Humour", "Famille"], expertAgeRec: 7 }

describe("horror as a game theme", () => {
  it("hard-rejects a horror-themed game for a member who dislikes horror", () => {
    expect(computeGenreScore(PHASMOPHOBIA.genres, ["Aventure"], ["Horreur"])).toBeGreaterThan(0) // the bug
    expect(computeGenreScore(genresWithHorrorTheme(PHASMOPHOBIA), ["Aventure"], ["Horreur"])).toBe(0)
  })

  it("changes nothing for a member who does not dislike horror", () => {
    expect(computeGenreScore(genresWithHorrorTheme(PHASMOPHOBIA), ["Puzzle"], ["Romance"])).toBe(
      computeGenreScore(PHASMOPHOBIA.genres, ["Puzzle"], ["Romance"]),
    )
  })

  it("leaves family games and other media types alone", () => {
    expect(genresWithHorrorTheme(LUIGIS_MANSION_3)).toEqual(["Aventure"])
    expect(genresWithHorrorTheme({ ...PHASMOPHOBIA, type: "MOVIE" })).toEqual(PHASMOPHOBIA.genres)
  })

  it("counts the theme when the age is unknown", () => {
    expect(genresWithHorrorTheme({ ...PHASMOPHOBIA, expertAgeRec: null })).toContain("Horreur")
  })

  it("applies before release too", () => {
    const member = { favoriteGenres: ["Puzzle"], dislikedGenres: ["Horreur"], interests: [], memberVector: EMPTY_VECTOR, age: 17 }
    expect(scoreUpcomingForMember(PHASMOPHOBIA, member).excluded).toBe(true)
  })

  it("adds the theme to the strict game query only", () => {
    const where = (mediaType: string, dislikedGenres: string[]) =>
      buildSmartFilterWhere({ mediaType, members: [{ dislikedGenres }], youngestAge: 17, strictMode: true }).NOT ?? []
    expect(where("GAME", ["Horreur"])).toContainEqual(horrorThemeExclusion("GAME", ["Horreur"]))
    expect(where("GAME", ["Horreur"])).toHaveLength(2)
    expect(where("MOVIE", ["Horreur"])).toHaveLength(1)
    expect(where("GAME", ["Thriller"])).toHaveLength(1)
  })
})

describe("disliked-genres helpers", () => {
  it("partitions mature vs soft dislikes", () => {
    const { hardAvoid, softDislike } = partitionDislikedGenres(["Drame", "Horreur", "Thriller"])
    expect(hardAvoid).toEqual(["Horreur", "Thriller"])
    expect(softDislike).toEqual(["Drame"])
  })

  it("hard exclusion keeps only mature genres", () => {
    expect(dislikedGenresForHardExclusion(["Drame", "Crime", "Comédie"])).toEqual(["Crime"])
  })

  it("merges quiz lists for storage", () => {
    expect(mergeDislikedGenres(["Horreur"], ["Drame"])).toEqual(["Horreur", "Drame"])
  })

  it("detects hard block genres case-insensitively", () => {
    expect(isHardBlockDislikedGenre("horreur")).toBe(true)
    expect(isHardBlockDislikedGenre("Drame")).toBe(false)
  })
})
