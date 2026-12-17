// « Par pays (francophonie) » section of the weekly SEO report (17 Dec 2026).
//
// The yardstick of the francophone plan (docs/roadmap/francophonie.md): how
// many Google impressions and clicks each French-speaking market brings, from
// Search Console's own country breakdown. Unlike the audience tools, it needs
// no cookie consent, so the figures are complete.
//
// Pure: the GSC call lives in seo-striking-distance.ts, the previous week's
// figures are read back from cron_logs by the route.

import type { GscRow } from "./gsc"

/** Search Console reports countries as lower-case ISO 3166-1 alpha-3 codes. */
export interface CountryMarket {
  code: string
  label: string
  /** Always listed, even at zero, so a market that disappears is visible. */
  core?: boolean
}

export const FRANCOPHONE_MARKETS: readonly CountryMarket[] = [
  { code: "fra", label: "France", core: true },
  { code: "bel", label: "Belgique", core: true },
  { code: "che", label: "Suisse", core: true },
  // Search Console cannot separate Québec from the rest of Canada.
  { code: "can", label: "Canada (dont Québec)", core: true },
  { code: "lux", label: "Luxembourg", core: true },
  { code: "mco", label: "Monaco" },
  { code: "mar", label: "Maroc" },
  { code: "dza", label: "Algérie" },
  { code: "tun", label: "Tunisie" },
  { code: "sen", label: "Sénégal" },
  { code: "civ", label: "Côte d'Ivoire" },
  { code: "cmr", label: "Cameroun" },
  { code: "cod", label: "RD Congo" },
]

/** French overseas departments and territories, which GSC reports under their own codes. */
export const FRENCH_OVERSEAS_CODES: readonly string[] = [
  "reu", "glp", "mtq", "guf", "myt", "ncl", "pyf", "spm", "blm", "maf", "wlf",
]
export const OVERSEAS_CODE = "outre-mer"
export const OTHERS_CODE = "autres"

export interface CountryFigures {
  code: string
  label: string
  clicks: number
  impressions: number
  /** clicks / impressions, 0 when there is no impression. */
  ctr: number
  /** Impression-weighted average position, null when there is no impression. */
  position: number | null
  /** Share of all the window's impressions, 0–1. */
  share: number
}

export interface CountrySummary {
  totalClicks: number
  totalImpressions: number
  /** Francophone markets (core ones always), then overseas France, then the rest of the world. */
  rows: CountryFigures[]
}

interface Acc {
  clicks: number
  impressions: number
  weightedPosition: number
}

function add(acc: Acc, row: GscRow): void {
  acc.clicks += row.clicks
  acc.impressions += row.impressions
  acc.weightedPosition += row.position * row.impressions
}

function figures(code: string, label: string, acc: Acc, total: number): CountryFigures {
  return {
    code,
    label,
    clicks: acc.clicks,
    impressions: acc.impressions,
    ctr: acc.impressions > 0 ? acc.clicks / acc.impressions : 0,
    position: acc.impressions > 0 ? acc.weightedPosition / acc.impressions : null,
    share: total > 0 ? acc.impressions / total : 0,
  }
}

/** Rows of a Search Console query with `dimensions: ["country"]`. */
export function summarizeCountries(rows: GscRow[]): CountrySummary {
  const byCode = new Map<string, Acc>()
  const overseas: Acc = { clicks: 0, impressions: 0, weightedPosition: 0 }
  const others: Acc = { clicks: 0, impressions: 0, weightedPosition: 0 }
  const known = new Set(FRANCOPHONE_MARKETS.map((m) => m.code))
  const overseasCodes = new Set(FRENCH_OVERSEAS_CODES)
  let totalClicks = 0
  let totalImpressions = 0

  for (const row of rows) {
    const code = (row.keys[0] ?? "").toLowerCase()
    totalClicks += row.clicks
    totalImpressions += row.impressions
    if (known.has(code)) {
      const acc = byCode.get(code) ?? { clicks: 0, impressions: 0, weightedPosition: 0 }
      add(acc, row)
      byCode.set(code, acc)
    } else if (overseasCodes.has(code)) {
      add(overseas, row)
    } else {
      add(others, row)
    }
  }

  const empty: Acc = { clicks: 0, impressions: 0, weightedPosition: 0 }
  const listed: CountryFigures[] = FRANCOPHONE_MARKETS.filter(
    (m) => m.core || (byCode.get(m.code)?.impressions ?? 0) > 0,
  ).map((m) => figures(m.code, m.label, byCode.get(m.code) ?? empty, totalImpressions))
  if (overseas.impressions > 0) {
    listed.push(figures(OVERSEAS_CODE, "Outre-mer français", overseas, totalImpressions))
  }
  listed.push(figures(OTHERS_CODE, "Autres pays", others, totalImpressions))

  return { totalClicks, totalImpressions, rows: listed }
}

/** What a run keeps in cron_logs.details.countries, read back the next week for the trend. */
export interface LoggedCountry {
  code: string
  label: string
  clicks: number
  impressions: number
  ctr: number
  position: number | null
}

export function toLoggedCountries(summary: CountrySummary): LoggedCountry[] {
  return summary.rows.map((r) => ({
    code: r.code,
    label: r.label,
    clicks: r.clicks,
    impressions: r.impressions,
    ctr: Math.round(r.ctr * 10000) / 10000,
    position: r.position == null ? null : Math.round(r.position * 10) / 10,
  }))
}

/** Reads `details.countries` of an earlier run, ignoring anything malformed. */
export function parseLoggedCountries(value: unknown): LoggedCountry[] | null {
  if (!Array.isArray(value)) return null
  const rows = value.filter(
    (v): v is LoggedCountry =>
      typeof v === "object" &&
      v !== null &&
      typeof (v as LoggedCountry).code === "string" &&
      typeof (v as LoggedCountry).clicks === "number" &&
      typeof (v as LoggedCountry).impressions === "number",
  )
  return rows.length > 0 ? rows : null
}

const int = (n: number) => n.toLocaleString("fr-FR")
const pct = (x: number) => `${(x * 100).toFixed(1).replace(".", ",")} %`
const pos = (p: number | null) => (p == null ? "—" : p.toFixed(1).replace(".", ","))

function trend(previous: LoggedCountry | undefined): string {
  if (!previous) return ""
  return ` (sem. préc. : ${int(previous.impressions)} impr., ${int(previous.clicks)} clics)`
}

/**
 * Markdown section appended to the weekly SEO email. `summary` null = the
 * country query failed this week (the rest of the report is unaffected).
 */
export function buildCountrySection(
  summary: CountrySummary | null,
  previous: LoggedCountry[] | null = null,
): string {
  const lines = ["", "## Par pays (francophonie)", ""]
  if (!summary) {
    lines.push("Répartition par pays indisponible cette semaine (Search Console n'a pas répondu).")
    return lines.join("\n")
  }
  if (summary.totalImpressions === 0) {
    lines.push("Aucune impression sur la fenêtre.")
    return lines.join("\n")
  }
  const prevByCode = new Map((previous ?? []).map((p) => [p.code, p]))
  lines.push(
    `Impressions et clics Google sur la même fenêtre de 28 jours, par pays de l'internaute ` +
      `(${int(summary.totalImpressions)} impressions, ${int(summary.totalClicks)} clics au total). ` +
      "Search Console ne sépare pas le Québec du reste du Canada.",
    "",
  )
  for (const r of summary.rows) {
    lines.push(
      `- ${r.label} : ${int(r.impressions)} impressions (${pct(r.share)}), ${int(r.clicks)} clics, ` +
        `CTR ${pct(r.ctr)}, position moy. ${pos(r.position)}${trend(prevByCode.get(r.code))}`,
    )
  }
  const abroad = summary.rows
    .filter((r) => r.code !== "fra" && r.code !== OVERSEAS_CODE && r.code !== OTHERS_CODE)
    .reduce((s, r) => s + r.impressions, 0)
  lines.push(
    "",
    `Francophonie hors France : ${int(abroad)} impressions (${pct(abroad / summary.totalImpressions)} du total).`,
  )
  return lines.join("\n")
}
