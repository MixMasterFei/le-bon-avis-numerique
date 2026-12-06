import { fearAxis } from "@/lib/blog-links"

// « Christmas surfaces » guard — ONE rule for every place that lists titles
// under a Noël banner: /noel (cinema picks), /noel/films-en-famille,
// /noel/jeux-video-a-offrir (and the gift-list membership that the fiches'
// blog link and Noël card read), the « Films de Noël en famille » collection,
// and the fiche-side « Noël en famille : nos sélections par âge » card.
//
// Why (6 Dec 2026): « Scrooge » (2026, Ti West's horror-tinged version) and
// « Violent Night 2 » sat on /noel « avec les enfants ». Xavier's rule: no
// horror, frightening or violent title on anything linked to Christmas. The
// age cap alone could not hold that line — an age is one number and can be
// wrong for a week; the content analysis says WHY a title is wrong for a
// family evening, so the guard reads it directly.
//
// Pure (no Prisma, no Next): every reason is pinned by
// src/lib/__tests__/noel-family-safe.test.ts with real catalogue rows.
// Fail-closed: a title without a verified analysis is not family-safe.

export type ChristmasExclusionReason =
  /** « Horreur » / « Épouvante » in the genres or the topics (games carry it as a topic). */
  | "horror"
  /** Fear axis of the blog links (fear warnings + 2 for the fear tone) ≥ NOEL_FEAR_AXIS_MIN. */
  | "frightening"
  /** Tone « Effrayant et angoissant » or « Sombre et intense ». */
  | "dark-tone"
  /** Warning « Violence intense ou graphique » or « Sang ou blessures ». */
  | "graphic-violence"
  /** Violence score ≥ NOEL_VIOLENCE_MAX + 1. */
  | "violence"
  /** Not enriched: the age is a guess (provisional), never a family pick. */
  | "not-verified"
  /** No content analysis to check against. */
  | "no-analysis"

/**
 * Fear axis from which a title is excluded. 3 = three fear warnings, or the
 * fear tone + one. Calibrated on the catalogue (6 Dec 2026): Le Grinch (1),
 * Klaus (1), Le Drôle de Noël de Scrooge (1), Comment le Grinch a volé Noël !
 * (2) and Maman, j'ai raté l'avion ! (2) stay; Scrooge 2026 (4) goes.
 */
export const NOEL_FEAR_AXIS_MIN = 3
/** Highest violence score (0-5) a Christmas surface keeps. */
export const NOEL_VIOLENCE_MAX = 3

const HORROR = /\b(horreur|horror|epouvante)\b/
const DARK_TONES = new Set(["effrayant et angoissant", "sombre et intense"])
const GRAPHIC_WARNINGS = new Set(["violence intense ou graphique", "sang ou blessures"])

function fold(s: string): string {
  return s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
}

export interface ChristmasGuardMetrics {
  violence?: number | null
  toneTags?: readonly string[] | null
  sensitiveWarnings?: readonly string[] | null
  enrichmentConfidence?: number | null
}

export interface ChristmasGuardItem {
  genres?: readonly string[] | null
  topics?: readonly string[] | null
  isEnriched?: boolean | null
  contentMetrics?: ChristmasGuardMetrics | null
}

/** Prisma `select` carrying everything the guard reads — spread it into a query. */
export const CHRISTMAS_GUARD_SELECT = {
  genres: true,
  topics: true,
  isEnriched: true,
  contentMetrics: {
    select: { violence: true, toneTags: true, sensitiveWarnings: true, enrichmentConfidence: true },
  },
} as const

/** Every reason the title is kept off Christmas surfaces; empty = family-safe. */
export function christmasExclusionReasons(item: ChristmasGuardItem): ChristmasExclusionReason[] {
  const reasons: ChristmasExclusionReason[] = []
  if ([...(item.genres ?? []), ...(item.topics ?? [])].some((g) => HORROR.test(fold(g)))) reasons.push("horror")
  if (item.isEnriched !== true) reasons.push("not-verified")

  const m = item.contentMetrics
  if (!m) {
    reasons.push("no-analysis")
    return reasons
  }
  // Same axis as the « films qui font peur » blog link (single source):
  // fear warnings above the fiche's confidence gate + 2 for the fear tone.
  if (fearAxis(m) >= NOEL_FEAR_AXIS_MIN) reasons.push("frightening")
  if ((m.toneTags ?? []).some((t) => DARK_TONES.has(fold(t)))) reasons.push("dark-tone")
  // Graphic violence counts whatever the confidence: excluding cites nothing
  // on the page, so the fail-safe reading is the right one.
  if ((m.sensitiveWarnings ?? []).some((w) => GRAPHIC_WARNINGS.has(fold(w)))) reasons.push("graphic-violence")
  if (typeof m.violence === "number" && m.violence > NOEL_VIOLENCE_MAX) reasons.push("violence")
  return reasons
}

/** True when the title may appear on a Christmas surface. */
export function isChristmasFamilySafe(item: ChristmasGuardItem): boolean {
  return christmasExclusionReasons(item).length === 0
}
