import { describe, expect, it } from "vitest"
import { buildAnalysisDescription, buildFicheDescription, MAX_DESCRIPTION, pickVersionContrast } from "../fiche-title"

// Growth test approved by Xavier on 11 Dec 2026 (Growth Scout proposals 1 + 2):
// the description echoes « à partir de quel âge ? » and names the age of
// another version of the same work when it differs.

const noSignal = { reasons: [], hasSignal: false, onlyUnnamedSignal: false }
const scroogeReasons = {
  reasons: ["fantômes qui peuvent effrayer", "violence 2/5", "consumérisme 2/5"],
  hasSignal: true,
  onlyUnnamedSignal: false,
}

describe("description with the searcher's question", () => {
  it("opens on « à partir de quel âge ? » and keeps the reasons", () => {
    expect(
      buildAnalysisDescription({
        title: "Astérix : Le Royaume de Nubie",
        age: 6,
        releaseDate: "2026-01-28",
        analysis: noSignal,
        question: true,
      }),
    ).toBe(
      "Astérix : Le Royaume de Nubie (2026) : à partir de quel âge ? Conseillé dès 6 ans. Aucun signal sensible majeur relevé. L'analyse pour les parents.",
    )
  })

  it("keeps the old wording when the flag is off", () => {
    expect(
      buildFicheDescription({
        age: 6,
        typeLabel: "Film",
        releaseDate: "2026-01-28",
        title: "Astérix : Le Royaume de Nubie",
        analysis: noSignal,
        question: false,
      }),
    ).toBe("Astérix : Le Royaume de Nubie (2026) : conseillé dès 6 ans. Aucun signal sensible majeur relevé. L'analyse pour les parents.")
  })

  it("says « pour tous publics » for age 0", () => {
    const d = buildAnalysisDescription({ title: "Bluey", age: 0, analysis: noSignal, question: true })
    expect(d).toBe("Bluey : à partir de quel âge ? Conseillé pour tous publics. Aucun signal sensible majeur relevé. L'analyse pour les parents.")
  })

  it("never exceeds the limit: reasons go first, then the question", () => {
    const long = "Un titre de film vraiment très très long pour tester la coupe de la description"
    const d = buildAnalysisDescription({ title: long, age: 12, releaseDate: "2020-01-01", analysis: scroogeReasons, question: true })
    expect(d).not.toBeNull()
    expect(d!.length).toBeLessThanOrEqual(MAX_DESCRIPTION)
  })
})

describe("another version with a different age (Scrooge)", () => {
  const siblings = [
    { title: "Scrooge", type: "MOVIE", releaseDate: "2026-11-25", expertAgeRec: 12, isEnriched: true },
    { title: "Scrooge", type: "MOVIE", releaseDate: "1970-11-05", expertAgeRec: 8, isEnriched: true },
    { title: "Scrooge : Un chant de Noël", type: "MOVIE", releaseDate: "2022-12-02", expertAgeRec: 7, isEnriched: true },
  ]
  const current = { title: "Scrooge (Un Conte De Noël)", type: "MOVIE", age: 8, releaseDate: "1951-11-28" }

  it("picks the most recent same-name version with another age", () => {
    expect(pickVersionContrast(current, siblings)).toEqual({ age: 12, year: 2026 })
  })

  it("ignores sequels with their own names, other types, unanalysed rows and equal ages", () => {
    expect(
      pickVersionContrast({ title: "Hunger Games : L'Embrasement", type: "MOVIE", age: 14, releaseDate: "2013-11-15" }, [
        { title: "Hunger Games : La Ballade du serpent et de l'oiseau chanteur", type: "MOVIE", releaseDate: "2023-11-15", expertAgeRec: 13 },
      ]),
    ).toBeNull()
    expect(
      pickVersionContrast(current, [
        { title: "Scrooge", type: "TV", releaseDate: "2026-01-01", expertAgeRec: 12 },
        { title: "Scrooge", type: "MOVIE", releaseDate: "2026-01-01", expertAgeRec: 12, isEnriched: false },
        { title: "Scrooge", type: "MOVIE", releaseDate: "1970-11-05", expertAgeRec: 8 },
      ]),
    ).toBeNull()
  })

  it("puts the contrast in the description and drops reasons before it", () => {
    const d = buildAnalysisDescription({
      title: "Scrooge (Un Conte De Noël)",
      age: 8,
      releaseDate: "1951-11-28",
      analysis: scroogeReasons,
      question: true,
      versionContrast: { age: 12, year: 2026 },
    })
    expect(d).toContain("Conseillé dès 8 ans, contre dès 12 ans pour la version de 2026.")
    expect(d!.length).toBeLessThanOrEqual(MAX_DESCRIPTION)
    expect(d!.endsWith("L'analyse pour les parents.")).toBe(true)
  })
})
