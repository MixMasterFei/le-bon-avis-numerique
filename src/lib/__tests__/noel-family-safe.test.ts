import { describe, expect, it } from "vitest"
import {
  christmasExclusionReasons,
  isChristmasFamilySafe,
  NOEL_FEAR_AXIS_MIN,
  NOEL_VIOLENCE_MAX,
  type ChristmasGuardItem,
} from "../noel/family-safe"
import { fearAxis } from "../blog-links"

// The Christmas guard (6 Dec 2026): no horror, frightening or violent title
// on anything linked to Christmas. The rows below are the catalogue's stored
// data on 6 Dec 2026 (genres, topics, isEnriched, content metrics), read with
// read-only SQL — copied, never invented, so a threshold change that would
// let Scrooge (2026) back in, or push Le Grinch out, fails here.

type Row = ChristmasGuardItem & { title: string }
const row = (
  title: string,
  genres: string[],
  topics: string[],
  violence: number,
  enrichmentConfidence: number,
  toneTags: string[],
  sensitiveWarnings: string[],
  isEnriched = true,
): Row => ({ title, genres, topics, isEnriched, contentMetrics: { violence, enrichmentConfidence, toneTags, sensitiveWarnings } })

// ── Excluded (6 Dec 2026) ──
// aece2bef-141c-426c-9edc-fdd236e6981a — Ti West's « Ebenezer », US PG-13.
const SCROOGE_2026 = row(
  "Scrooge",
  ["Fantastique", "Comédie"],
  ["Fantastique", "Comédie", "Noël", "Contes", "Histoire"],
  3,
  0.81,
  ["Effrayant et angoissant", "Mystérieux et intrigant"],
  ["Scènes effrayantes ou angoissantes", "Images dérangeantes", "Thèmes de mort ou de deuil", "Détresse émotionnelle"],
)
// c63c8ba1-fdb4-46be-8d07-73e36c2dddcf — US R.
const VIOLENT_NIGHT_2 = row(
  "Violent Night 2",
  ["Action", "Comédie", "Fantastique"],
  ["Comédie", "Fantastique", "Mythologie", "Noël"],
  5,
  0.8,
  ["Sombre et intense", "Humour décalé"],
  ["Violence intense ou graphique", "Sang ou blessures", "Violence", "Langage grossier"],
)
// 4e91710a-… — hand-picked in « Films de Noël en famille »: three fear flags.
const JACK = row(
  "L'Étrange Noël de monsieur Jack",
  ["Fantastique", "Animation", "Familial"],
  ["Noël", "Halloween", "Musique"],
  2,
  1,
  ["Mystérieux et intrigant", "Nostalgique et poétique"],
  ["Scènes effrayantes ou angoissantes", "Images dérangeantes", "Suspense ou tension intense", "Violence", "Thèmes de mort ou de deuil"],
)
// Games on the gift page on 6 Dec 2026.
const MINA = row(
  "Mina the Hollower",
  ["Plateforme", "RPG", "Aventure", "Indé"],
  ["Vue isométrique", "2D", "Solo", "Fantasy", "Horreur", "Rétro", "Vue du dessus"],
  3,
  0.9,
  ["Nostalgique et poétique", "Mystérieux et intrigant"],
  ["Violence", "Scènes effrayantes ou angoissantes", "Suspense ou tension intense"],
)
const HADES_II = row(
  "Hades II",
  ["RPG", "Action", "Aventure", "Indé"],
  ["Fantasy", "Hack'n'slash", "Roguelite", "Mythologie"],
  4,
  0.9,
  ["Sombre et tendu", "Action intense"],
  ["Violence", "Langage grossier", "Références ou contenu sexuel", "Scènes effrayantes ou angoissantes", "Sang ou blessures"],
)

// ── Kept ──
const GRINCH_2018 = row(
  "Le Grinch",
  ["Familial", "Comédie", "Animation"],
  ["Noël"],
  1,
  1,
  ["Drôle et léger", "Joyeux et coloré"],
  ["Scènes effrayantes ou angoissantes", "Détresse émotionnelle", "Comportements à risque imités"],
)
// b41c18ee-c9e7-43db-893e-b4e20542f97c
const SCROOGE_1970 = row(
  "Scrooge",
  ["Fantastique", "Drame", "Familial"],
  ["Noël"],
  1,
  0.95,
  ["Nostalgique et poétique", "Mélancolique et touchant"],
  ["Scènes effrayantes ou angoissantes", "Thèmes de mort ou de deuil", "Détresse émotionnelle"],
)
// c97a2fff-9a1c-4f82-81b5-d9ed780a7303
const SCROOGE_1951 = row(
  "Scrooge (Un Conte De Noël)",
  ["Fantastique", "Drame"],
  ["Noël"],
  2,
  0.86,
  ["Sombre et tendu", "Nostalgique et poétique"],
  ["Scènes effrayantes ou angoissantes", "Thèmes de mort ou de deuil", "Détresse émotionnelle"],
)
// a8799c08-a651-4bb7-9dad-1a69853eadaf
const DROLE_DE_NOEL = row(
  "Le Drôle de Noël de Scrooge",
  ["Animation", "Familial", "Fantastique", "Drame"],
  ["Noël"],
  2,
  1,
  ["Sombre et tendu", "Mélancolique et touchant"],
  ["Scènes effrayantes ou angoissantes", "Thèmes de mort ou de deuil", "Détresse émotionnelle"],
)
const TOTORO = row(
  "Mon voisin Totoro",
  ["Fantastique", "Animation", "Familial"],
  [],
  1,
  1,
  ["Doux et chaleureux", "Nostalgique et poétique"],
  ["Hôpital ou scènes médicales", "Détresse émotionnelle", "Séparation ou abandon", "Thèmes de mort ou de deuil"],
)
// Fear axis 2: the highest a kept title carries.
const GRINCH_1966 = row(
  "Comment le Grinch a volé Noël !",
  ["Animation", "Familial", "Comédie"],
  ["Noël"],
  1,
  1,
  ["Drôle et léger", "Joyeux et coloré"],
  ["Scènes effrayantes ou angoissantes", "Suspense ou tension intense", "Comportements à risque imités"],
)
const MAMAN = row(
  "Maman, j'ai raté l'avion !",
  ["Comédie", "Familial"],
  ["Noël"],
  2,
  1,
  ["Drôle et léger", "Nostalgique et poétique"],
  ["Violence", "Scènes effrayantes ou angoissantes", "Comportements à risque imités", "Séparation ou abandon", "Suspense ou tension intense"],
)
const KLAUS = row(
  "Klaus",
  ["Animation", "Familial", "Aventure", "Comédie", "Fantastique"],
  ["Noël"],
  2,
  1,
  ["Doux et chaleureux", "Nostalgique et poétique"],
  ["Violence", "Détresse émotionnelle", "Suspense ou tension intense", "Séparation ou abandon", "Maltraitance ou harcèlement"],
)
// Gift page: a PEGI 12 action game with violence 3 and no gore stays.
const HADES = row("Hades", ["RPG", "Action"], ["Mythologie"], 3, 1, ["Action intense"], ["Violence", "Scènes effrayantes ou angoissantes"])

describe("isChristmasFamilySafe — the catalogue on 6 Dec 2026", () => {
  it("excludes Scrooge (2026) and Violent Night 2 with their current stored data", () => {
    expect(christmasExclusionReasons(SCROOGE_2026)).toEqual(["frightening", "dark-tone"])
    expect(christmasExclusionReasons(VIOLENT_NIGHT_2)).toEqual(["dark-tone", "graphic-violence", "violence"])
    expect(isChristmasFamilySafe(SCROOGE_2026)).toBe(false)
    expect(isChristmasFamilySafe(VIOLENT_NIGHT_2)).toBe(false)
  })

  it("keeps the family classics: the Grinches, the classic Scrooges, Klaus, Totoro, Maman j'ai raté l'avion", () => {
    for (const r of [GRINCH_2018, GRINCH_1966, SCROOGE_1970, SCROOGE_1951, DROLE_DE_NOEL, TOTORO, MAMAN, KLAUS, HADES]) {
      expect({ title: r.title, reasons: christmasExclusionReasons(r) }).toEqual({ title: r.title, reasons: [] })
    }
  })

  it("drops the hand-picked « L'Étrange Noël de monsieur Jack »: three fear flags (the rule wins over the pick)", () => {
    expect(fearAxis(JACK.contentMetrics!)).toBe(3)
    expect(christmasExclusionReasons(JACK)).toEqual(["frightening"])
  })

  it("drops gift-page games with a horror theme or gore + violence 4", () => {
    expect(christmasExclusionReasons(MINA)).toEqual(["horror"])
    expect(christmasExclusionReasons(HADES_II)).toEqual(["graphic-violence", "violence"])
  })
})

describe("christmasExclusionReasons — each rule on its own", () => {
  const safe: ChristmasGuardItem = {
    genres: ["Animation", "Familial"],
    topics: ["Noël"],
    isEnriched: true,
    contentMetrics: { violence: 1, enrichmentConfidence: 1, toneTags: ["Joyeux et coloré"], sensitiveWarnings: [] },
  }
  const withMetrics = (m: Partial<NonNullable<ChristmasGuardItem["contentMetrics"]>>): ChristmasGuardItem => ({
    ...safe,
    contentMetrics: { ...safe.contentMetrics!, ...m },
  })

  it("starts from a safe title", () => {
    expect(isChristmasFamilySafe(safe)).toBe(true)
  })

  it("horror: in the genres or the topics, any spelling, accents folded", () => {
    for (const g of ["Horreur", "Épouvante", "Épouvante-Horreur", "Horror", "horreur"]) {
      expect(christmasExclusionReasons({ ...safe, genres: [g] })).toEqual(["horror"])
      expect(christmasExclusionReasons({ ...safe, topics: [g] })).toEqual(["horror"])
    }
    // « Fantastique » is plain fantasy, not horror.
    expect(isChristmasFamilySafe({ ...safe, genres: ["Fantastique"] })).toBe(true)
  })

  it("frightening: the blog-link fear axis from NOEL_FEAR_AXIS_MIN, warnings gated by confidence", () => {
    expect(NOEL_FEAR_AXIS_MIN).toBe(3)
    const three = ["Scènes effrayantes ou angoissantes", "Images dérangeantes", "Clowns effrayants"]
    expect(christmasExclusionReasons(withMetrics({ sensitiveWarnings: three }))).toEqual(["frightening"])
    expect(isChristmasFamilySafe(withMetrics({ sensitiveWarnings: three.slice(0, 2) }))).toBe(true)
    // Below the fiche's confidence gate the warnings do not count (same as the blog link)…
    expect(isChristmasFamilySafe(withMetrics({ sensitiveWarnings: three, enrichmentConfidence: 0.3 }))).toBe(true)
  })

  it("dark tone: « Effrayant et angoissant » or « Sombre et intense » (not « Sombre et tendu »)", () => {
    expect(christmasExclusionReasons(withMetrics({ toneTags: ["Effrayant et angoissant"] }))).toEqual(["dark-tone"])
    expect(christmasExclusionReasons(withMetrics({ toneTags: ["Sombre et intense"] }))).toEqual(["dark-tone"])
    expect(isChristmasFamilySafe(withMetrics({ toneTags: ["Sombre et tendu"] }))).toBe(true)
  })

  it("graphic violence: counted whatever the confidence", () => {
    for (const w of ["Violence intense ou graphique", "Sang ou blessures"]) {
      expect(christmasExclusionReasons(withMetrics({ sensitiveWarnings: [w], enrichmentConfidence: 0.2 }))).toEqual([
        "graphic-violence",
      ])
    }
    expect(isChristmasFamilySafe(withMetrics({ sensitiveWarnings: ["Violence"] }))).toBe(true)
  })

  it("violence: up to NOEL_VIOLENCE_MAX kept, from 4 excluded", () => {
    expect(NOEL_VIOLENCE_MAX).toBe(3)
    expect(isChristmasFamilySafe(withMetrics({ violence: 3 }))).toBe(true)
    expect(christmasExclusionReasons(withMetrics({ violence: 4 }))).toEqual(["violence"])
  })

  it("fails closed: a provisional (not enriched) title or one without analysis is never family-safe", () => {
    expect(christmasExclusionReasons({ ...safe, isEnriched: false })).toEqual(["not-verified"])
    expect(christmasExclusionReasons({ ...safe, isEnriched: undefined })).toEqual(["not-verified"])
    expect(christmasExclusionReasons({ ...safe, contentMetrics: null })).toEqual(["no-analysis"])
  })
})
