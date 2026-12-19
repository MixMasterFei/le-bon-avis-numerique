import { readFileSync } from "node:fs"
import path from "node:path"
import { describe, expect, it } from "vitest"
import {
  QUEBEC_INDICATION_LABELS,
  QUEBEC_RATING_LABELS,
  buildQuebecRatingView,
  ficheAlternateNames,
  quebecRatingLabel,
  quebecRatingMarkdownLine,
  quebecRatingSummary,
  quebecSourceUrl,
  quebecTitleToShow,
} from "../regional-ratings"

// The CHECK constraint of the migration is the list of codes the table may
// hold: every one needs a label, and no label may exist for a code the table
// refuses (a typo would silently hide a rating).
const migration = readFileSync(path.join(process.cwd(), "sql/017_media_regional_ratings.sql"), "utf8")

function quotedCodes(fragment: string): string[] {
  return [...fragment.matchAll(/'([A-Z0-9]+)'/g)].map((m) => m[1])
}

describe("labels match the codes the table accepts (sql/017)", () => {
  it("ratings", () => {
    const fragment = migration.match(/"rating" IN \(([^)]*)\)/)
    expect(fragment).not.toBeNull()
    expect(Object.keys(QUEBEC_RATING_LABELS).sort()).toEqual(quotedCodes(fragment![1]).sort())
  })

  it("indications", () => {
    const fragment = migration.match(/"indications" <@ ARRAY\[([^\]]*)\]/)
    expect(fragment).not.toBeNull()
    expect(Object.keys(QUEBEC_INDICATION_LABELS).sort()).toEqual(quotedCodes(fragment![1]).sort())
  })

  it("uses the registry's own wording, not the French scale", () => {
    expect(QUEBEC_RATING_LABELS.G).toBe("Général")
    expect(QUEBEC_RATING_LABELS["13"]).toBe("13 ans et plus")
    expect(QUEBEC_INDICATION_LABELS.ENF).toBe("pour enfants")
    expect(QUEBEC_INDICATION_LABELS.DEC).toBe("déconseillé aux jeunes enfants")
    for (const label of [...Object.values(QUEBEC_RATING_LABELS), ...Object.values(QUEBEC_INDICATION_LABELS)]) {
      expect(label).not.toMatch(/tous publics|CSA|Arcom|CNC|^-\d/i)
    }
  })
})

describe("quebecRatingSummary", () => {
  it("reads like the registry's film page", () => {
    // Real catalogue rows (19 Dec 2026): Inception, Pulp Fiction, Toy Story, Vice-versa.
    expect(quebecRatingSummary("G", ["DEC"])).toBe("Général (déconseillé aux jeunes enfants)")
    expect(quebecRatingSummary("13", ["VIO", "VUL"])).toBe("13 ans et plus (violence, langage vulgaire)")
    expect(quebecRatingSummary("G", ["ENF"])).toBe("Général (pour enfants)")
    expect(quebecRatingSummary("G", [])).toBe("Général")
    expect(quebecRatingSummary("18", ["ERO", "SEX"])).toBe("18 ans et plus (érotisme, sexualité explicite)")
  })

  it("drops unknown indications and repeats, refuses an unknown rating", () => {
    expect(quebecRatingSummary("16", ["VIO", "XYZ", "VIO"])).toBe("16 ans et plus (violence)")
    expect(quebecRatingSummary("PG", ["VIO"])).toBeNull()
    expect(quebecRatingSummary("", [])).toBeNull()
    expect(quebecRatingSummary(null)).toBeNull()
    expect(quebecRatingLabel("toString")).toBeNull()
  })
})

describe("quebecSourceUrl", () => {
  it("keeps the registry's https pages", () => {
    expect(quebecSourceUrl("https://repertoire.cinema.mcc.gouv.qc.ca/film/61915")).toBe(
      "https://repertoire.cinema.mcc.gouv.qc.ca/film/61915",
    )
  })

  it("never links anywhere else", () => {
    for (const url of [
      "http://repertoire.cinema.mcc.gouv.qc.ca/film/61915",
      "https://repertoire.cinema.mcc.gouv.qc.ca.example.com/film/61915",
      "https://evil.example/https://repertoire.cinema.mcc.gouv.qc.ca/film/1",
      "https://user:pass@repertoire.cinema.mcc.gouv.qc.ca/film/1",
      "javascript:alert(1)",
      "not a url",
      "",
      null,
      undefined,
    ]) {
      expect(quebecSourceUrl(url)).toBeNull()
    }
  })
})

describe("quebecTitleToShow", () => {
  it("shows a title that differs from ours and from the original", () => {
    expect(quebecTitleToShow("Origine", "Inception", "Inception")).toBe("Origine")
    expect(quebecTitleToShow("Sens dessus dessous", "Vice-versa", "Inside Out")).toBe("Sens dessus dessous")
  })

  it("hides a title that is ours or the original once accents, case and punctuation are set aside", () => {
    expect(quebecTitleToShow("Spider-Man : Sans retour", "Spider-Man: Sans retour", "Spider-Man: No Way Home")).toBeNull()
    expect(quebecTitleToShow("LE PARRAIN", "Le Parrain", "The Godfather")).toBeNull()
    expect(quebecTitleToShow("Interstellar", "Interstellar", "Interstellar")).toBeNull()
    expect(quebecTitleToShow("The Godfather", "Le Parrain", "The Godfather")).toBeNull()
    expect(quebecTitleToShow("  ", "Le Parrain", null)).toBeNull()
    expect(quebecTitleToShow(null, "Le Parrain", null)).toBeNull()
  })
})

describe("buildQuebecRatingView", () => {
  it("builds the fiche view of a stored row", () => {
    expect(
      buildQuebecRatingView(
        { rating: "13", indications: ["VIO", "VUL"], localTitle: "Fiction pulpeuse", sourceUrl: "https://repertoire.cinema.mcc.gouv.qc.ca/film/61915" },
        "Pulp Fiction",
        "Pulp Fiction",
      ),
    ).toEqual({
      title: "Fiction pulpeuse",
      summary: "13 ans et plus (violence, langage vulgaire)",
      sourceUrl: "https://repertoire.cinema.mcc.gouv.qc.ca/film/61915",
    })
  })

  it("shows nothing without a row or with a rating the registry does not use", () => {
    expect(buildQuebecRatingView(null, "Inception")).toBeNull()
    expect(buildQuebecRatingView({ rating: "R", indications: [], localTitle: "Origine", sourceUrl: null }, "Inception")).toBeNull()
  })
})

describe("ficheAlternateNames (JSON-LD)", () => {
  it("keeps the historical single string when there is one other name", () => {
    expect(ficheAlternateNames("Matrix", "The Matrix", null)).toBe("The Matrix")
    expect(ficheAlternateNames("Inception", null, "Origine")).toBe("Origine")
  })

  it("lists the original and the Québec title, never our own name, each once", () => {
    expect(ficheAlternateNames("Vice-versa", "Inside Out", "Sens dessus dessous")).toEqual(["Inside Out", "Sens dessus dessous"])
    expect(ficheAlternateNames("Inception", "Inception", "Origine")).toBe("Origine")
    expect(ficheAlternateNames("Le Parrain", "Le Parrain", null)).toBeUndefined()
    expect(ficheAlternateNames("A", "B", "B")).toBe("B")
    expect(ficheAlternateNames("A", null, null)).toBeUndefined()
  })
})

describe("quebecRatingMarkdownLine", () => {
  it("names the source and keeps the Québec title apart", () => {
    expect(quebecRatingMarkdownLine({ title: "Origine", summary: "Général (déconseillé aux jeunes enfants)", sourceUrl: null })).toBe(
      "Classement officiel au Québec (Répertoire des films classés, gouvernement du Québec): Général (déconseillé aux jeunes enfants) ; titre au Québec : Origine",
    )
    expect(quebecRatingMarkdownLine({ title: null, summary: "Général", sourceUrl: null })).toBe(
      "Classement officiel au Québec (Répertoire des films classés, gouvernement du Québec): Général",
    )
  })
})
