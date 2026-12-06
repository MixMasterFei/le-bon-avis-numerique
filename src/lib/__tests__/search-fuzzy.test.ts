import { describe, expect, it } from "vitest"
import {
  allowedEdits,
  editDistance,
  fuzzyAnchorPattern,
  fuzzyTitleScore,
  rankFuzzyCandidates,
  significantWords,
} from "../search-fuzzy"

describe("editDistance", () => {
  it("counts insertions, deletions, substitutions and adjacent swaps as one edit", () => {
    expect(editDistance("patrouille", "patrouille")).toBe(0)
    expect(editDistance("patrouile", "patrouille")).toBe(1)
    expect(editDistance("patrouillle", "patrouille")).toBe(1)
    expect(editDistance("patrouilke", "patrouille")).toBe(1)
    expect(editDistance("ptarouille", "patrouille")).toBe(1)
    expect(editDistance("", "abc")).toBe(3)
  })
})

describe("allowedEdits", () => {
  it("gives short words no slack and long words two edits", () => {
    expect(allowedEdits(3)).toBe(0)
    expect(allowedEdits(4)).toBe(1)
    expect(allowedEdits(7)).toBe(1)
    expect(allowedEdits(9)).toBe(2)
  })
})

describe("significantWords / fuzzyAnchorPattern", () => {
  it("drops articles and keeps the rest normalized", () => {
    expect(significantWords("La Pat' Patrouile")).toEqual(["pat", "patrouile"])
  })

  it("anchors the candidate query on the first three letters of each word", () => {
    expect(fuzzyAnchorPattern("pat patrouile")).toBe("(^|[^a-z0-9])(pat)")
    expect(fuzzyAnchorPattern("Pokmon épée")).toBe("(^|[^a-z0-9])(pok|epe)")
    const re = new RegExp(fuzzyAnchorPattern("pat patrouile")!)
    expect(re.test("la pat' patrouille")).toBe(true)
    expect(re.test("compatible")).toBe(false)
  })

  it("skips the retry when no word is long enough to anchor on", () => {
    expect(fuzzyAnchorPattern("le")).toBeNull()
    expect(fuzzyAnchorPattern("ab")).toBeNull()
  })
})

describe("fuzzyTitleScore", () => {
  it("finds « La Pat' Patrouille » from « pat patrouile »", () => {
    expect(fuzzyTitleScore("pat patrouile", "La Pat' Patrouille")).toBe(1)
    expect(fuzzyTitleScore("pat patrouile", "La Pat’ Patrouille : Le film mission Dino")).toBe(1)
  })

  it("accepts a word cut short (typing in progress)", () => {
    expect(fuzzyTitleScore("pat patrouil", "La Pat' Patrouille")).toBe(0)
  })

  it("tolerates one typo in a 4–7 letter word, two from 8 letters", () => {
    expect(fuzzyTitleScore("pokmon", "Pokémon")).toBe(1)
    expect(fuzzyTitleScore("minecraf", "Minecraft")).toBe(0)
    expect(fuzzyTitleScore("minecrfat", "Minecraft")).toBe(1)
    expect(fuzzyTitleScore("mnecrfat", "Minecraft")).toBe(2)
  })

  it("rejects titles beyond the typo budget", () => {
    expect(fuzzyTitleScore("pat patrouile", "Patrick")).toBeNull()
    expect(fuzzyTitleScore("zelda", "Zorro")).toBeNull()
    expect(fuzzyTitleScore("pat", "Pot")).toBeNull()
  })

  it("prefers a title whose words each answer a query word", () => {
    const twoWords = fuzzyTitleScore("pat patrouile", "La Pat' Patrouille")!
    const oneWordTwice = fuzzyTitleScore("pat patrouile", "Patrouille blanche")!
    expect(twoWords).toBeLessThan(oneWordTwice)
  })
})

describe("rankFuzzyCandidates", () => {
  it("ranks by edit cost, popularity order as the tie-break, original titles included", () => {
    const ids = rankFuzzyCandidates("pat patrouile", [
      { id: "blanche", title: "Patrouille blanche", originalTitle: null },
      { id: "patrick", title: "Patrick", originalTitle: null },
      { id: "serie", title: "La Pat' Patrouille", originalTitle: "PAW Patrol" },
      { id: "film", title: "La Pat' Patrouille : Le Film", originalTitle: "PAW Patrol: The Movie" },
    ], 10)
    expect(ids).toEqual(["serie", "film", "blanche"])
    expect(rankFuzzyCandidates("paw patrl", [{ id: "serie", title: "La Pat' Patrouille", originalTitle: "PAW Patrol" }], 10)).toEqual(["serie"])
  })

  it("caps the list", () => {
    const many = Array.from({ length: 5 }, (_, i) => ({ id: `m${i}`, title: "Minecraft", originalTitle: null }))
    expect(rankFuzzyCandidates("minecraf", many, 2)).toEqual(["m0", "m1"])
  })
})
