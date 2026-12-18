import { describe, expect, it } from "vitest"
import {
  buildCanonicalSeoTitle,
  buildFicheDescription,
  buildFicheTitle,
  isCanonicalSeoTitle,
  MAX_DESCRIPTION,
  MAX_TITLE,
  seoTitleMatchesAge,
} from "../fiche-title"

describe("buildFicheTitle", () => {
  it("puts the query wording in the title for short names", () => {
    // "roblox quel âge" is the query; the old default was "Roblox — Dès 12 ans",
    // which contains no "âge" token at all.
    expect(buildFicheTitle({ title: "Roblox", age: 12 })).toBe(
      "Roblox — À partir de quel âge ? Dès 12 ans",
    )
    expect(buildFicheTitle({ title: "Fortnite", age: 12 })).toContain("quel âge")
    expect(buildFicheTitle({ title: "Minecraft", age: 7 })).toContain("quel âge")
  })

  it("degrades gracefully as the name gets longer, never truncating mid-phrase", () => {
    const long = buildFicheTitle({ title: "Call of Duty: Black Ops 6", age: 18 })
    expect(long.startsWith("Call of Duty: Black Ops 6")).toBe(true)
    expect(long).toContain("Dès 18 ans")

    const veryLong = buildFicheTitle({
      title: "Le Monde de Narnia : L'Odyssée du passeur d'aurore",
      age: 8,
    })
    expect(veryLong).toBe("Le Monde de Narnia : L'Odyssée du passeur d'aurore — Dès 8 ans")
  })

  it("keeps every variant within budget when the name allows it", () => {
    for (const name of ["Roblox", "Fortnite", "Minecraft", "Valorant", "Among Us"]) {
      expect(buildFicheTitle({ title: name, age: 12 }).length).toBeLessThanOrEqual(MAX_TITLE)
    }
  })

  it("never renames the work", () => {
    for (const name of ["Roblox", "Spider-Man: Brand New Day", "L'Odyssée"]) {
      expect(buildFicheTitle({ title: name, age: 12 }).startsWith(name)).toBe(true)
    }
  })

  it("marks a provisional age as unconfirmed", () => {
    const t = buildFicheTitle({ title: "Avatar 4", age: 12, provisional: true })
    expect(t).toContain("à confirmer")
  })

  it("falls back to the bare name with no age", () => {
    expect(buildFicheTitle({ title: "Roblox", age: null })).toBe("Roblox")
  })

  // 0 = « Tous publics », a real verdict — it used to be dropped as if unknown.
  it("puts « Tous publics » in the title for a TP fiche", () => {
    expect(buildFicheTitle({ title: "Roblox", age: 0 })).toBe("Roblox — À partir de quel âge ? Tous publics")
    expect(buildFicheTitle({ title: "Roblox", age: 0, provisional: true })).toBe("Roblox — âge : tous publics (à confirmer)")
  })
})

describe("buildFicheDescription", () => {
  const base = { typeLabel: "Film", age: 8 }

  it("never says the age twice when the synopsis opens on it", () => {
    const d = buildFicheDescription({
      ...base,
      releaseDate: "2022-11-18",
      synopsis: "Dès 8 ans, adaptation musicale du conte de Dickens où l'avare Ebenezer Scrooge est visité la veille de Noël.",
    })
    expect(d).toBe(
      "Film de 2022 · Notre avis famille · Dès 8 ans, adaptation musicale du conte de Dickens où l'avare Ebenezer Scrooge est visité la veille de Noël.",
    )
    expect(d.match(/8 ans/g)).toHaveLength(1)
  })

  it("recognises the agent's other openings", () => {
    for (const synopsis of ["Conseillé dès 14 ans : une comédie.", "À partir de 10 ans, une quête.", "Tous publics, un conte."]) {
      expect(buildFicheDescription({ ...base, synopsis }).startsWith("Notre avis famille · ")).toBe(true)
    }
  })

  it("keeps the verdict lead, with the year, when the synopsis does not carry the age", () => {
    expect(buildFicheDescription({ ...base, releaseDate: "2001-12-19", synopsis: "Frodon hérite d'un anneau." })).toBe(
      "Dès 8 ans · Notre avis famille · Film de 2001 — Frodon hérite d'un anneau.",
    )
  })

  it("a provisional fiche keeps its « à confirmer » lead even when the synopsis opens on an age", () => {
    const d = buildFicheDescription({ ...base, provisional: true, synopsis: "Dès 8 ans, un conte." })
    expect(d.startsWith("Âge conseillé dès 8 ans (à confirmer) — ")).toBe(true)
  })

  it("stays within the length Google shows", () => {
    const d = buildFicheDescription({ ...base, releaseDate: "2001-01-01", synopsis: "x".repeat(400) })
    expect(d.length).toBeLessThanOrEqual(MAX_DESCRIPTION)
    expect(d.endsWith("…")).toBe(true)
  })

  it("falls back without a synopsis or an age", () => {
    expect(buildFicheDescription({ ...base, synopsis: null })).toBe(
      "Dès 8 ans · Notre avis famille. Film analysé par Totem Avisé pour les familles.",
    )
    expect(buildFicheDescription({ typeLabel: "Série", age: null, synopsis: "Une saga." })).toBe("Une saga.")
  })
})

describe("buildCanonicalSeoTitle (forme unique du titre SEO, 21 Nov 2026)", () => {
  it("writes « <Titre> — âge conseillé : dès N ans »", () => {
    expect(buildCanonicalSeoTitle({ title: "Arcane", age: 14 })).toBe("Arcane — âge conseillé : dès 14 ans")
  })
  it("writes « tous publics » for 0, as the badges do", () => {
    expect(buildCanonicalSeoTitle({ title: "Bluey", age: 0 })).toBe("Bluey — âge conseillé : tous publics")
  })
  it("adds the release year for a homonym", () => {
    expect(buildCanonicalSeoTitle({ title: "Scrooge", age: 8, year: 1970 })).toBe(
      "Scrooge (1970) — âge conseillé : dès 8 ans",
    )
  })
  it("returns null for an unknown age or a form over MAX_TITLE", () => {
    expect(buildCanonicalSeoTitle({ title: "Arcane", age: null })).toBeNull()
    const long = "Les Animaux fantastiques : Les Crimes de Grindelwald"
    expect(buildCanonicalSeoTitle({ title: long, age: 10 })).toBeNull()
    const fits = buildCanonicalSeoTitle({ title: "Toy Story 5", age: 6 })
    expect(fits!.length).toBeLessThanOrEqual(MAX_TITLE)
  })
})

describe("seoTitleMatchesAge — old and canonical forms", () => {
  it("accepts the canonical form for the matching age only", () => {
    expect(seoTitleMatchesAge("Arcane — âge conseillé : dès 14 ans", 14)).toBe(true)
    expect(seoTitleMatchesAge("Arcane — âge conseillé : dès 14 ans", 12)).toBe(false)
    expect(seoTitleMatchesAge("Scrooge (1970) — âge conseillé : dès 8 ans", 8)).toBe(true)
    expect(seoTitleMatchesAge("Bluey — âge conseillé : tous publics", 0)).toBe(true)
    expect(seoTitleMatchesAge("Bluey — âge conseillé : tous publics", 6)).toBe(false)
  })
  it("keeps accepting the forms written before the canonical one", () => {
    expect(seoTitleMatchesAge("Tigre et Dragon : âge minimum ? Dès 12 ans", 12)).toBe(true)
    expect(seoTitleMatchesAge("Toy Story 5 — à partir de quel âge ? Dès 6 ans", 6)).toBe(true)
    expect(seoTitleMatchesAge("The Sheep Detectives — des 8 ans", 8)).toBe(true)
    expect(seoTitleMatchesAge("Bluey — Tous publics", 0)).toBe(true)
    expect(seoTitleMatchesAge("Arcane — quel âge ?", 14)).toBe(true)
  })
})

describe("isCanonicalSeoTitle", () => {
  it("recognises the canonical form for the current age", () => {
    expect(isCanonicalSeoTitle("Arcane — âge conseillé : dès 14 ans", { title: "Arcane", age: 14 })).toBe(true)
    expect(isCanonicalSeoTitle("Bluey — âge conseillé : tous publics", { title: "Bluey", age: 0 })).toBe(true)
  })
  it("rejects a stale age, another name or an old form", () => {
    expect(isCanonicalSeoTitle("Arcane — âge conseillé : dès 12 ans", { title: "Arcane", age: 14 })).toBe(false)
    expect(isCanonicalSeoTitle("Arcane 2 — âge conseillé : dès 14 ans", { title: "Arcane", age: 14 })).toBe(false)
    expect(isCanonicalSeoTitle("Arcane : à partir de quel âge ? Dès 14 ans", { title: "Arcane", age: 14 })).toBe(false)
    expect(isCanonicalSeoTitle("Arcane — âge conseillé : dès 14 ans", { title: "Arcane", age: null })).toBe(false)
  })
  it("requires the homonym's year, and accepts a year a human chose to add", () => {
    const scrooge = { title: "Scrooge", age: 8, year: 1970 }
    expect(isCanonicalSeoTitle("Scrooge (1970) — âge conseillé : dès 8 ans", scrooge)).toBe(true)
    expect(isCanonicalSeoTitle("Scrooge — âge conseillé : dès 8 ans", scrooge)).toBe(false)
    expect(isCanonicalSeoTitle("Scrooge (2026) — âge conseillé : dès 8 ans", scrooge)).toBe(false)
    expect(isCanonicalSeoTitle("Scrooge (1970) — âge conseillé : dès 8 ans", { title: "Scrooge", age: 8 })).toBe(true)
  })
})

describe("short canonical forms for long names (4 Dec 2026)", () => {
  it("falls back to « — âge : dès N ans », then « — âge dès N ans », within MAX_TITLE", () => {
    const billie = buildCanonicalSeoTitle({ title: "Billie, à la croisée des mondes", age: 8 })
    expect(billie).toBe("Billie, à la croisée des mondes — âge : dès 8 ans")
    const twilight = buildCanonicalSeoTitle({ title: "Twilight, chapitre 1 : Fascination", age: 13 })
    expect(twilight).toBe("Twilight, chapitre 1 : Fascination — âge dès 13 ans")
    expect(twilight!.length).toBe(51)
    // The homonym's year is kept; the tail shortens instead.
    expect(buildCanonicalSeoTitle({ title: "Charlie et la Chocolaterie", age: 6, year: 1971 })).toBe(
      "Charlie et la Chocolaterie (1971) — âge : dès 6 ans",
    )
    expect(buildCanonicalSeoTitle({ title: "Les Aventures de Tintin", age: 0 })).toBe(
      "Les Aventures de Tintin — âge : tous publics",
    )
    // Not even « — âge dès N ans » fits: null, today's « too-long ».
    expect(buildCanonicalSeoTitle({ title: "Les Animaux fantastiques : Les Crimes de Grindelwald", age: 0 })).toBeNull()
  })

  it("the default <title> keeps « âge » for long names", () => {
    expect(buildFicheTitle({ title: "Twilight, chapitre 1 : Fascination", age: 13 })).toBe(
      "Twilight, chapitre 1 : Fascination — âge dès 13 ans",
    )
    expect(buildFicheTitle({ title: "Billie, à la croisée des mondes", age: 8 })).toBe(
      "Billie, à la croisée des mondes — âge : dès 8 ans",
    )
    // Shorter names keep the question forms, longer ones the bare « — Dès N ans ».
    expect(buildFicheTitle({ title: "Charlie et la Chocolaterie", age: 6 })).toBe(
      "Charlie et la Chocolaterie — Quel âge ? Dès 6 ans",
    )
    expect(buildFicheTitle({ title: "Le Monde de Narnia : L'Odyssée du passeur d'aurore", age: 8 })).toBe(
      "Le Monde de Narnia : L'Odyssée du passeur d'aurore — Dès 8 ans",
    )
  })

  it("all three forms count as canonical for the current age, a stale age never", () => {
    const twilight = { title: "Twilight, chapitre 1 : Fascination", age: 13 }
    for (const stored of [
      "Twilight, chapitre 1 : Fascination — âge conseillé : dès 13 ans",
      "Twilight, chapitre 1 : Fascination — âge : dès 13 ans",
      "Twilight, chapitre 1 : Fascination — âge dès 13 ans",
    ]) {
      expect(isCanonicalSeoTitle(stored, twilight), stored).toBe(true)
      expect(isCanonicalSeoTitle(stored, { ...twilight, age: 12 }), stored).toBe(false)
      expect(seoTitleMatchesAge(stored, 13), stored).toBe(true)
      expect(seoTitleMatchesAge(stored, 12), stored).toBe(false)
    }
    expect(isCanonicalSeoTitle("Bluey — âge : tous publics", { title: "Bluey", age: 0 })).toBe(true)
    expect(isCanonicalSeoTitle("Bluey — âge tous publics", { title: "Bluey", age: 0 })).toBe(true)
    expect(isCanonicalSeoTitle("Bluey — âge : tous publics", { title: "Bluey", age: 6 })).toBe(false)
    expect(
      isCanonicalSeoTitle("Charlie et la Chocolaterie (1971) — âge : dès 6 ans", {
        title: "Charlie et la Chocolaterie",
        age: 6,
        year: 1971,
      }),
    ).toBe(true)
  })

  it("the legacy « <T> — dès N ans » (no « âge ») is no longer canonical", () => {
    expect(
      isCanonicalSeoTitle("Conjuring : L'Heure du jugement — dès 12 ans", {
        title: "Conjuring : L'Heure du jugement",
        age: 12,
      }),
    ).toBe(false)
    // Still age-consistent, so the page keeps serving it until the agent upgrades it.
    expect(seoTitleMatchesAge("Conjuring : L'Heure du jugement — dès 12 ans", 12)).toBe(true)
  })
})
