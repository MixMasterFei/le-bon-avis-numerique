import { describe, expect, it } from "vitest"
import { buildEnrichmentPrompt, isSelfReferentialNote, parseEnrichmentResponse } from "../enrichment-analysis"

// The 8 notes gpt-6.1-terra wrote on its first production run (5 Dec 2026),
// removed from the 6 fiches by hand the same day.
const PRODUCTION_NOTES = [
  "L'âge et les scores sont provisoires : le contenu détaillé du film n'est pas vérifié.",
  "Les niveaux de violence, de sexualité, de langage et de substances ne sont pas vérifiés.",
  "L’âge proposé est provisoire, faute d’informations détaillées sur le contenu.",
  "Le rythme, le style visuel et les thèmes émotionnels sont estimés.",
  "L'âge et les scores sont provisoires : le contenu détaillé du film n'est pas confirmé.",
  "L’âge et les niveaux de contenu sont estimés à partir du synopsis.",
  "L'âge et les scores sont provisoires, faute de détails vérifiés sur le film.",
  "L’âge et les scores sont provisoires : le contenu détaillé n’est pas vérifié.",
]

// Real notes about the work itself — they must survive.
const LEGIT_NOTES = [
  "La série mêle violence, blessures sanglantes et créatures inquiétantes.",
  "Le meurtre du père et le deuil familial peuvent bouleverser.",
  "Le film comporte des scènes de romance légère et quelques baisers.",
  "Il y a une consommation occasionnelle d'alcool lors des fêtes.",
  "Le voyage familial est plein de découvertes et de réflexions positives.",
  "Le jeu propose des achats intégrés et un chat en ligne avec des inconnus.",
  "Les thèmes de l'abandon et du vieillissement demandent une certaine maturité.",
]

describe("isSelfReferentialNote", () => {
  it.each(PRODUCTION_NOTES)("flags a note about the analysis: %s", (note) => {
    expect(isSelfReferentialNote(note)).toBe(true)
  })

  it.each(LEGIT_NOTES)("keeps a note about the work: %s", (note) => {
    expect(isSelfReferentialNote(note)).toBe(false)
  })
})

describe("parseEnrichmentResponse drops notes about the analysis", () => {
  it("keeps only the notes about the work", () => {
    const content = JSON.stringify({
      expertAgeRec: 12,
      contentMetrics: { violence: 0, sexNudity: 1, language: 0, consumerism: 0, substanceUse: 0, positiveMessages: 3, roleModels: 3 },
      whatParentsNeedToKnow: [
        "Le récit aborde la mort d’un père et une séparation amoureuse.",
        "L’âge et les scores sont provisoires : le contenu détaillé n’est pas vérifié.",
        "Les relations entre adultes et le deuil peuvent susciter des questions.",
      ],
      sensitiveWarnings: [],
      synopsis: "Un homme apprend la mort de son père biologique.",
      tags: [],
      confidence: 0.27,
      confidenceReasons: ["peu d'informations sur le contenu"],
    })
    const parsed = parseEnrichmentResponse(content, { title: "Un peu avant minuit" })
    expect(parsed.whatParentsNeedToKnow).toEqual([
      "Le récit aborde la mort d’un père et une séparation amoureuse.",
      "Les relations entre adultes et le deuil peuvent susciter des questions.",
    ])
    expect(parsed.confidence).toBe(0.27)
  })
})

describe("enrichment prompt", () => {
  it("tells the model to keep its uncertainty out of the parents' notes", () => {
    const prompt = buildEnrichmentPrompt(
      { title: "Test", type: "MOVIE", synopsis: "Un film.", genres: ["Drame"], releaseDate: null } as Parameters<typeof buildEnrichmentPrompt>[0],
    )
    expect(prompt).toContain("Ne parle JAMAIS de ton analyse elle-meme")
    expect(prompt).toContain("UNIQUEMENT dans confidence et confidenceReasons")
  })
})
