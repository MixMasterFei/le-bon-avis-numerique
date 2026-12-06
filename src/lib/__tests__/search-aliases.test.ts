import { describe, expect, it } from "vitest"
import { SEARCH_ALIASES, aliasKeyForm, normalizeSearchText, resolveSearchAliases } from "../search-aliases"

describe("normalizeSearchText", () => {
  it("folds case, accents, ligatures and every punctuation run to one space", () => {
    expect(normalizeSearchText("La Pat' Patrouille")).toBe("la pat patrouille")
    expect(normalizeSearchText("La Pat’ Patrouille")).toBe("la pat patrouille")
    expect(normalizeSearchText("  Pokémon : l'Œuf  ")).toBe("pokemon l oeuf")
    expect(normalizeSearchText("Spider-Man")).toBe("spider man")
    expect(normalizeSearchText("!!!")).toBe("")
  })

  it("splits letters from digits only in the alias key form", () => {
    expect(normalizeSearchText("GTA5")).toBe("gta5")
    expect(aliasKeyForm("GTA5")).toBe("gta 5")
    expect(aliasKeyForm("rdr2")).toBe("rdr 2")
  })
})

describe("resolveSearchAliases", () => {
  it("expands GTA, numbered or not, to the catalogue's title", () => {
    expect(resolveSearchAliases("gta")).toEqual(["grand theft auto"])
    expect(resolveSearchAliases("GTA")).toEqual(["grand theft auto"])
    expect(resolveSearchAliases("gta 6")).toEqual(["grand theft auto vi"])
    expect(resolveSearchAliases("GTA6")).toEqual(["grand theft auto vi"])
    expect(resolveSearchAliases("gta 5")).toEqual(["grand theft auto v"])
    expect(resolveSearchAliases("gta vi")).toEqual(["grand theft auto vi"])
    expect(resolveSearchAliases("gta san andreas")).toEqual(["grand theft auto san andreas"])
  })

  it("keeps the raw nickname after the expansion when it is a real title start", () => {
    expect(resolveSearchAliases("cod")).toEqual(["call of duty", "cod"])
    expect(resolveSearchAliases("cod black ops")).toEqual(["call of duty black ops", "cod black ops"])
  })

  it("sends FIFA to EA Sports FC first, the old FIFA fiches after", () => {
    expect(resolveSearchAliases("fifa")).toEqual(["ea sports fc", "fifa"])
    expect(resolveSearchAliases("FIFA 23")).toEqual(["ea sports fc 23", "fifa 23"])
    expect(resolveSearchAliases("ea fc 26")).toEqual(["ea sports fc 26"])
    expect(resolveSearchAliases("EAFC")).toEqual(["ea sports fc"])
  })

  it("repairs the usual Pat' Patrouille misspellings", () => {
    expect(resolveSearchAliases("pat patrouile")).toEqual(["pat patrouille"])
    expect(resolveSearchAliases("Pat' Patrouile")).toEqual(["pat patrouille"])
    expect(resolveSearchAliases("patpatrouille")).toEqual(["pat patrouille"])
    expect(resolveSearchAliases("pat patrouile le film")).toEqual(["pat patrouille le film"])
  })

  it("only matches whole words at the start of the query", () => {
    // « code lyoko » starts with « cod » but not with the word « cod ».
    expect(resolveSearchAliases("code lyoko")).toEqual(["code lyoko"])
    expect(resolveSearchAliases("les gta")).toEqual(["les gta"])
    expect(resolveSearchAliases("gtaxyz")).toEqual(["gtaxyz"])
  })

  it("leaves everything else untouched, LOL included (ambiguous)", () => {
    expect(resolveSearchAliases("lol")).toEqual(["lol"])
    expect(resolveSearchAliases("La Reine des neiges")).toEqual(["La Reine des neiges"])
    expect(resolveSearchAliases("pat patrouille")).toEqual(["pat patrouille"])
  })

  it("stays a short table of normalized, unique keys", () => {
    expect(SEARCH_ALIASES.length).toBeLessThanOrEqual(15)
    const keys = SEARCH_ALIASES.flatMap((a) => a.keys)
    expect(new Set(keys).size).toBe(keys.length)
    for (const key of keys) expect(aliasKeyForm(key)).toBe(key)
    expect(keys).not.toContain("lol")
  })
})
