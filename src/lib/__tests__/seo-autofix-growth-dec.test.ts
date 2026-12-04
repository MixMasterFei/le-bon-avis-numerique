import { describe, expect, it } from "vitest"
import {
  decideSeoTitle,
  hasNavigationalWording,
  isJunkQuery,
  isOffTopicQuery,
  normalize,
  OFF_TOPIC_QUERIES,
  rewriteRejection,
  splitOffTopicQueries,
  synopsisQuery,
} from "../seo-autofix"

// The four changes proposed by the Growth Scout on 4 Dec 2026 and approved
// by Xavier the same day (items 1, 3 and 5 live here; item 4 is in
// fiche-reasons.test.ts).

describe("hasNavigationalWording — garde-fou sur le texte du modèle", () => {
  const MARIO_KART =
    "Dès 3 ans, Mario Kart 8 Deluxe invite petits et grands à des courses colorées avec les personnages emblématiques de Nintendo. Affrontez amis et adversaires en local ou en ligne, en utilisant objets et véhicules pour des parties rapides et conviviales."

  it("the Mario Kart 8 Deluxe draft refused on 4 Dec now passes", () => {
    expect(hasNavigationalWording(MARIO_KART)).toBe(false)
    expect(
      rewriteRejection(
        "mario kart 8 deluxe age",
        "Mario Kart 8 Deluxe",
        "Des courses de karts avec les personnages de Nintendo.",
        MARIO_KART,
      ),
    ).toBeNull()
  })

  it("plain « en ligne », « complet », « gratuit » in prose pass; markers are whole words", () => {
    expect(hasNavigationalWording("Un récit complet et un mode coopératif en ligne.")).toBe(false)
    expect(hasNavigationalWording("Un jeu gratuit, jouable gratuitement en ligne avec des amis.")).toBe(false)
    expect(hasNavigationalWording("Le VFX du film est soigné.")).toBe(false)
    expect(hasNavigationalWording("Le film existe en VF.")).toBe(true)
  })

  it("piracy / navigational wording is still refused", () => {
    for (const d of [
      "Dès 8 ans, une aventure à regarder en streaming avec toute la famille.",
      "Dès 8 ans, une aventure à voir en ligne gratuitement en famille.",
      "Dès 8 ans, une aventure à regarder en ligne.",
      "Dès 8 ans, un film à Télécharger en VOSTFR.",
      "Dès 8 ans, une aventure à voir gratuitement.",
      "Disponible sur Uptobox ou en torrent.",
    ]) {
      expect(hasNavigationalWording(d), d).toBe(true)
    }
    expect(
      rewriteRejection("titre age", "Titre", null, "Dès 8 ans, une aventure à regarder en streaming avec toute la famille."),
    ).toBe("vocabulaire navigationnel")
    expect(
      rewriteRejection("titre age", "Titre", null, "Dès 8 ans, une aventure à voir en ligne gratuitement en famille."),
    ).toBe("vocabulaire navigationnel")
  })

  it("queries keep the strict substring check", () => {
    expect(isJunkQuery("mario kart en ligne")).toBe(true)
    expect(isJunkQuery("film complet")).toBe(true)
  })
})

describe("synopsisQuery — une année seule n'est pas un mot-clé manquant", () => {
  it("drops bare release years only", () => {
    expect(synopsisQuery("pilya 2004")).toBe("pilya")
    expect(synopsisQuery("blade runner 2049 age")).toBe("blade runner age")
    expect(synopsisQuery("ocean 11 age")).toBe("ocean 11 age")
    expect(synopsisQuery("2001 l'odyssée de l'espace")).toBe("l'odyssée de l'espace")
  })

  it("a draft without the year is no longer refused « mot-clé toujours absent »", () => {
    const after = "Dès 10 ans, un jeune garçon traverse la steppe pour retrouver sa famille."
    expect(rewriteRejection("pilya 2004", "Pilya", null, after)).toBeNull()
    // The other tokens are still required.
    expect(rewriteRejection("pilya dragon 2004", "Pilya", null, after)).toBe("mot-clé toujours absent")
  })
})

describe("titre SEO : formes courtes pour les noms longs", () => {
  const base = {
    query: "twilight fascination age",
    title: "Twilight, chapitre 1 : Fascination",
    age: 13,
    isEnriched: true,
    storedSeoTitle: null as string | null,
    titleNeedsKeyword: true,
    homonym: false as boolean | null,
    releaseDate: "2008-11-21",
    capReached: false,
  }

  it("writes the first form that fits instead of giving up « too-long »", () => {
    expect(decideSeoTitle(base)).toEqual({ action: "write", title: "Twilight, chapitre 1 : Fascination — âge dès 13 ans" })
    expect(decideSeoTitle({ ...base, query: "billie age", title: "Billie, à la croisée des mondes", age: 8 })).toEqual({
      action: "write",
      title: "Billie, à la croisée des mondes — âge : dès 8 ans",
    })
    expect(
      decideSeoTitle({
        ...base,
        query: "charlie et la chocolaterie 1971 age",
        title: "Charlie et la Chocolaterie",
        age: 6,
        homonym: true,
        releaseDate: "1971-06-30",
      }),
    ).toEqual({ action: "write", title: "Charlie et la Chocolaterie (1971) — âge : dès 6 ans" })
  })

  it("never overwrites a stored title in any of the three forms for the current age", () => {
    for (const stored of [
      "Twilight, chapitre 1 : Fascination — âge : dès 13 ans",
      "Twilight, chapitre 1 : Fascination — âge dès 13 ans",
    ]) {
      expect(decideSeoTitle({ ...base, storedSeoTitle: stored }), stored).toEqual({ action: "covered" })
    }
    expect(decideSeoTitle({ ...base, title: "Arcane", age: 14, storedSeoTitle: "Arcane — âge : dès 14 ans" })).toEqual({
      action: "covered",
    })
  })

  it("replaces a stale age and upgrades the legacy « — dès N ans » (cap still applies)", () => {
    expect(decideSeoTitle({ ...base, storedSeoTitle: "Twilight, chapitre 1 : Fascination — âge dès 12 ans" })).toEqual({
      action: "write",
      title: "Twilight, chapitre 1 : Fascination — âge dès 13 ans",
    })
    const conjuring = {
      ...base,
      query: "conjuring l'heure du jugement age",
      title: "Conjuring : L'Heure du jugement",
      age: 12,
      storedSeoTitle: "Conjuring : L'Heure du jugement — dès 12 ans",
    }
    expect(decideSeoTitle(conjuring)).toEqual({
      action: "write",
      title: "Conjuring : L'Heure du jugement — âge : dès 12 ans",
    })
    expect(decideSeoTitle({ ...conjuring, capReached: true })).toEqual({ action: "deferred-cap" })
  })
})

describe("requêtes hors sujet (exclues)", () => {
  const row = (query: string, impressions: number) => ({ query, impressions, page: "/media/movie:x" })

  it("matches exact normalized queries only", () => {
    expect(isOffTopicQuery("xxx")).toBe(true)
    expect(isOffTopicQuery("XXX")).toBe(true)
    expect(isOffTopicQuery("xxx.com")).toBe(true)
    expect(isOffTopicQuery("Empire Waist")).toBe(true)
    expect(isOffTopicQuery("xxx film age")).toBe(false)
    expect(isOffTopicQuery("empire waist age")).toBe(false)
    expect(isOffTopicQuery("arcane age")).toBe(false)
    for (const q of OFF_TOPIC_QUERIES) expect(normalize(q)).toBe(q)
  })

  it("splits them out, keeps the order of the rest, sums impressions per query", () => {
    const { kept, excluded } = splitOffTopicQueries([
      row("xxx", 1817),
      row("arcane age", 300),
      row("empire waist", 1490),
      row("xxx.com", 111),
      row("XXX", 10),
      row("bluey age", 200),
    ])
    expect(kept.map((r) => r.query)).toEqual(["arcane age", "bluey age"])
    expect(excluded).toEqual([
      { query: "xxx", impressions: 1827 },
      { query: "empire waist", impressions: 1490 },
      { query: "xxx.com", impressions: 111 },
    ])
  })
})
