import { describe, expect, it } from "vitest"
import { disambiguateHomonymCards, workNameKey } from "@/lib/work-name"
import { workNameKey as reExported } from "@/lib/media-versions"

const card = (id: string, title: string, type: string, releaseDate: string | Date | null) => ({
  id,
  title,
  type,
  releaseDate,
})

describe("disambiguateHomonymCards", () => {
  it("appends the year to both Grinch films (search « Le Grinch »)", () => {
    const out = disambiguateHomonymCards([
      card("a", "Le Grinch", "MOVIE", "2018-11-28"),
      card("b", "Le Grinch", "MOVIE", "2000-12-06"),
      card("c", "Le Grinch : Noël avant l'heure", "MOVIE", "2025-01-01"),
    ])
    expect(out.map((c) => c.title)).toEqual([
      "Le Grinch (2018)",
      "Le Grinch (2000)",
      "Le Grinch : Noël avant l'heure",
    ])
    expect(out.map((c) => c.id)).toEqual(["a", "b", "c"])
  })

  it("leaves a lone title unchanged (same object)", () => {
    const lone = card("a", "Vaiana", "MOVIE", "2016-11-30")
    const out = disambiguateHomonymCards([lone, card("b", "Encanto", "MOVIE", "2021-11-24")])
    expect(out[0]).toBe(lone)
    expect(out.map((c) => c.title)).toEqual(["Vaiana", "Encanto"])
  })

  it("ignores case, accents and a trailing parenthetical", () => {
    const out = disambiguateHomonymCards([
      card("a", "L'Odyssée", "MOVIE", "2016-10-12"),
      card("b", "L'ODYSSEE", "MOVIE", "2026-07-17"),
      card("c", "Scrooge (Un conte de Noël)", "MOVIE", new Date("2022-11-18T00:00:00Z")),
      card("d", "Scrooge", "MOVIE", "1970-11-05"),
    ])
    expect(out.map((c) => c.title)).toEqual([
      "L'Odyssée (2016)",
      "L'ODYSSEE (2026)",
      "Scrooge (Un conte de Noël) (2022)",
      "Scrooge (1970)",
    ])
  })

  it("does not merge different types (a film and its game)", () => {
    const out = disambiguateHomonymCards([
      card("a", "Le Grinch", "MOVIE", "2018-11-28"),
      card("b", "Le Grinch", "GAME", "2007-10-30"),
    ])
    expect(out.map((c) => c.title)).toEqual(["Le Grinch", "Le Grinch"])
  })

  it("leaves an undated homonym as it is and never doubles a year", () => {
    const out = disambiguateHomonymCards([
      card("a", "Kraken", "MOVIE", null),
      card("b", "Kraken", "MOVIE", "2010-05-01"),
      card("c", "Kraken (2010)", "MOVIE", "2010-05-01"),
    ])
    expect(out.map((c) => c.title)).toEqual(["Kraken", "Kraken (2010)", "Kraken (2010)"])
  })

  it("keeps workNameKey re-exported from media-versions", () => {
    expect(reExported).toBe(workNameKey)
  })
})
