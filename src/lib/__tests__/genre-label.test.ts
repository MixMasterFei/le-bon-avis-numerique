import { describe, expect, it } from "vitest"
import { frenchGenreLabel, frenchGenres } from "../genre-label"

describe("frenchGenreLabel", () => {
  it("translates the English TV genres", () => {
    expect(frenchGenreLabel("Kids")).toBe("Enfants")
    expect(frenchGenreLabel("Action & Adventure")).toBe("Action & Aventure")
    expect(frenchGenreLabel("Soap")).toBe("Feuilleton")
  })
  it("leaves French and shared genres alone", () => {
    expect(frenchGenreLabel("Animation")).toBe("Animation")
    expect(frenchGenreLabel("Crime")).toBe("Crime")
    expect(frenchGenreLabel("Comédie")).toBe("Comédie")
  })
  it("de-duplicates after translation", () => {
    expect(frenchGenres(["Animation", "Kids", "Comedy", "Comédie"])).toEqual(["Animation", "Enfants", "Comédie"])
  })
})
