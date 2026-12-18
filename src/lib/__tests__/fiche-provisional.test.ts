import { describe, expect, it } from "vitest"
import {
  buildFicheDescription,
  buildFicheTitle,
  buildProvisionalDescription,
  MAX_DESCRIPTION,
  MAX_TITLE,
  PRE_RELEASE_TAIL,
  PROVISIONAL_TAIL,
  storedSeoTitleUsable,
} from "../fiche-title"

// Growth Scout P1, approved by Xavier on 18 Dec 2026: a fiche whose age is
// only an estimate (provisional or pre-release) says so in the SERP — title
// and description — instead of a confirmed-sounding verdict and a synopsis
// cut mid-sentence (« … pour la combattre. Le fil… »).

const SYNOPSIS =
  "Une menace multiverselle met en péril la réalité; les Avengers doivent s'unir pour la combattre. Le film réunit de nombreux héros."

describe("estimate description (buildProvisionalDescription)", () => {
  it("writes the approved text for a released film", () => {
    expect(
      buildProvisionalDescription({ title: "Avengers: Doomsday", age: 12, releaseDate: "2026-12-16", question: true }),
    ).toBe(
      "Avengers: Doomsday (2026) : à partir de quel âge ? Âge estimé dès 12 ans, à confirmer. L'analyse détaillée pour les parents est en préparation.",
    )
  })

  it("says the analysis follows the release for a work not out yet", () => {
    const d = buildProvisionalDescription({ title: "Le Film", age: 10, releaseDate: "2099-05-01", question: true })
    expect(d).toBe(`Le Film (2099) : à partir de quel âge ? Âge estimé dès 10 ans, à confirmer. ${PRE_RELEASE_TAIL}`)
  })

  it("drops the question when the kill switch is off", () => {
    expect(
      buildProvisionalDescription({ title: "Avengers: Doomsday", age: 12, releaseDate: "2026-12-16", question: false }),
    ).toBe(`Avengers: Doomsday (2026) : âge estimé dès 12 ans, à confirmer. ${PROVISIONAL_TAIL}`)
  })

  it("words an estimated « Tous publics » as such", () => {
    expect(buildProvisionalDescription({ title: "Bluey", age: 0, releaseDate: "2025-01-01", question: true })).toBe(
      `Bluey (2025) : à partir de quel âge ? Estimé tous publics, à confirmer. ${PROVISIONAL_TAIL}`,
    )
    expect(buildProvisionalDescription({ title: "Bluey", age: 0, releaseDate: null, question: false })).toBe(
      `Bluey : estimé tous publics, à confirmer. ${PROVISIONAL_TAIL}`,
    )
  })

  it("leaves the year out when there is none", () => {
    expect(buildProvisionalDescription({ title: "Sans date", age: 8, releaseDate: null, question: true })).toBe(
      `Sans date : à partir de quel âge ? Âge estimé dès 8 ans, à confirmer. ${PROVISIONAL_TAIL}`,
    )
  })

  it("drops the closing sentence before going over the length Google shows", () => {
    const title = "Un titre de film particulièrement long pour tester la limite de longueur"
    const d = buildProvisionalDescription({ title, age: 12, releaseDate: "2020-01-01", question: true })
    expect(d).toBe(`${title} (2020) : à partir de quel âge ? Âge estimé dès 12 ans, à confirmer.`)
    expect(d!.length).toBeLessThanOrEqual(MAX_DESCRIPTION)
  })

  it("returns null without a title or a known age", () => {
    expect(buildProvisionalDescription({ title: "  ", age: 12 })).toBeNull()
    expect(buildProvisionalDescription({ title: "X".repeat(200), age: 12 })).toBeNull()
  })
})

describe("buildFicheDescription on an estimate", () => {
  it("uses the estimate description, never the synopsis cut mid-sentence", () => {
    const d = buildFicheDescription({
      typeLabel: "Film",
      age: 12,
      provisional: true,
      title: "Avengers: Doomsday",
      releaseDate: "2026-12-16",
      synopsis: SYNOPSIS,
      question: true,
    })
    expect(d).toBe(
      "Avengers: Doomsday (2026) : à partir de quel âge ? Âge estimé dès 12 ans, à confirmer. L'analyse détaillée pour les parents est en préparation.",
    )
    expect(d).not.toContain("…")
  })

  it("ignores an analysis passed by mistake: an estimate is never analysis-led", () => {
    const d = buildFicheDescription({
      typeLabel: "Film",
      age: 12,
      provisional: true,
      title: "Avengers: Doomsday",
      releaseDate: "2026-12-16",
      synopsis: SYNOPSIS,
      analysis: { reasons: ["violence 3/5"], hasSignal: true, onlyUnnamedSignal: false },
      question: true,
    })
    expect(d).toContain("à confirmer")
    expect(d).not.toContain("violence")
  })

  it("keeps the old lead + synopsis when no title is known", () => {
    const d = buildFicheDescription({ typeLabel: "Film", age: 12, provisional: true, synopsis: "Un conte.", releaseDate: "2026-12-16" })
    expect(d).toBe("Âge conseillé dès 12 ans (à confirmer) · Film de 2026 — Un conte.")
  })
})

describe("estimate title (buildFicheTitle, provisional)", () => {
  it("writes the approved title", () => {
    expect(buildFicheTitle({ title: "Avengers: Doomsday", age: 12, provisional: true })).toBe(
      "Avengers: Doomsday — âge : dès 12 ans (à confirmer)",
    )
  })

  it("never drops « (à confirmer) », whatever the name's length", () => {
    for (let n = 1; n <= 60; n++) {
      const t = buildFicheTitle({ title: "N".repeat(n), age: 12, provisional: true })
      expect(t.endsWith("(à confirmer)")).toBe(true)
      if (n <= MAX_TITLE - " — Dès 12 ans (à confirmer)".length) expect(t.length).toBeLessThanOrEqual(MAX_TITLE)
    }
  })

  it("keeps the « âge » token while the name leaves room for it", () => {
    expect(buildFicheTitle({ title: "Le Robot sauvage 2", age: 6, provisional: true })).toBe(
      "Le Robot sauvage 2 — âge : dès 6 ans (à confirmer)",
    )
    expect(buildFicheTitle({ title: "Un nom de film assez long", age: 6, provisional: true })).toBe(
      "Un nom de film assez long — Dès 6 ans (à confirmer)",
    )
  })
})

describe("stored seoTitle override on an estimate (storedSeoTitleUsable)", () => {
  it("holds an override that states the age without « à confirmer » while the age is an estimate", () => {
    expect(storedSeoTitleUsable("Avengers: Doomsday — âge conseillé : dès 12 ans", 12, true)).toBe(false)
    expect(storedSeoTitleUsable("Bluey — âge conseillé : tous publics", 0, true)).toBe(false)
  })

  it("lets the same override apply once the analysis keeps the age", () => {
    expect(storedSeoTitleUsable("Avengers: Doomsday — âge conseillé : dès 12 ans", 12, false)).toBe(true)
  })

  it("still drops an override whose age no longer matches", () => {
    expect(storedSeoTitleUsable("Avengers: Doomsday — âge conseillé : dès 12 ans", 13, false)).toBe(false)
  })

  it("keeps an override that says « à confirmer » or makes no age claim", () => {
    expect(storedSeoTitleUsable("Avengers: Doomsday — âge : dès 12 ans (à confirmer)", 12, true)).toBe(true)
    expect(storedSeoTitleUsable("Avengers: Doomsday, le guide des parents", 12, true)).toBe(true)
  })
})
