import { describe, expect, it } from "vitest"
import {
  buildCountrySection,
  parseLoggedCountries,
  summarizeCountries,
  toLoggedCountries,
} from "@/lib/gsc-countries"
import type { GscRow } from "@/lib/gsc"

const row = (code: string, clicks: number, impressions: number, position: number): GscRow => ({
  keys: [code],
  clicks,
  impressions,
  ctr: impressions > 0 ? clicks / impressions : 0,
  position,
})

const ROWS: GscRow[] = [
  row("fra", 800, 20000, 8),
  row("bel", 20, 2000, 12),
  row("can", 5, 1000, 15),
  row("reu", 10, 400, 9),
  row("glp", 2, 100, 11),
  row("usa", 3, 500, 30),
  row("deu", 0, 100, 40),
  row("mar", 4, 300, 10),
]

describe("summarizeCountries", () => {
  const summary = summarizeCountries(ROWS)

  it("totals every country of the window", () => {
    expect(summary.totalImpressions).toBe(24400)
    expect(summary.totalClicks).toBe(844)
  })

  it("lists the core francophone markets even at zero, others only when they have impressions", () => {
    const codes = summary.rows.map((r) => r.code)
    expect(codes.slice(0, 5)).toEqual(["fra", "bel", "che", "can", "lux"])
    expect(summary.rows.find((r) => r.code === "che")).toMatchObject({ impressions: 0, clicks: 0, position: null, ctr: 0 })
    expect(codes).toContain("mar")
    expect(codes).not.toContain("sen")
  })

  it("groups overseas France and the rest of the world, positions weighted by impressions", () => {
    const overseas = summary.rows.find((r) => r.code === "outre-mer")!
    expect(overseas).toMatchObject({ clicks: 12, impressions: 500 })
    expect(overseas.position).toBeCloseTo((9 * 400 + 11 * 100) / 500)
    const others = summary.rows.at(-1)!
    expect(others).toMatchObject({ code: "autres", clicks: 3, impressions: 600 })
    expect(others.position).toBeCloseTo((30 * 500 + 40 * 100) / 600)
  })

  it("gives each row its share of all impressions", () => {
    const total = summary.rows.reduce((s, r) => s + r.share, 0)
    expect(total).toBeCloseTo(1)
    expect(summary.rows[0].share).toBeCloseTo(20000 / 24400)
  })

  it("reads upper-case codes too", () => {
    expect(summarizeCountries([row("BEL", 1, 10, 5)]).rows[1]).toMatchObject({ code: "bel", impressions: 10 })
  })
})

describe("buildCountrySection", () => {
  it("lists each market with its figures and the francophone share outside France", () => {
    const text = buildCountrySection(summarizeCountries(ROWS))
    expect(text).toContain("## Par pays (francophonie)")
    expect(text).toMatch(/- Belgique : 2\s000 impressions \(8,2 %\), 20 clics, CTR 1,0 %, position moy\. 12,0/)
    expect(text).toContain("- Suisse : 0 impressions (0,0 %), 0 clics, CTR 0,0 %, position moy. —")
    expect(text).toContain("Search Console ne sépare pas le Québec du reste du Canada.")
    // Belgique 2 000 + Canada 1 000 + Maroc 300 = 3 300 of 24 400.
    expect(text).toMatch(/Francophonie hors France : 3\s300 impressions \(13,5 % du total\)\./)
  })

  it("adds last week's figures when a previous run logged them", () => {
    // A market missing from last week's log (France here) simply gets no trend.
    const previous = [{ code: "bel", label: "Belgique", clicks: 15, impressions: 1500, ctr: 0.01, position: 13 }]
    const text = buildCountrySection(summarizeCountries(ROWS), previous)
    expect(text).toMatch(/- Belgique : .*\(sem\. préc\. : 1\s500 impr\., 15 clics\)/)
    expect(text).not.toMatch(/- France : .*sem\. préc\./)
  })

  it("says so when the country query failed or the window is empty", () => {
    expect(buildCountrySection(null)).toContain("Répartition par pays indisponible cette semaine")
    expect(buildCountrySection(summarizeCountries([]))).toContain("Aucune impression sur la fenêtre.")
  })
})

describe("logged countries", () => {
  it("round-trips through cron_logs details and ignores malformed values", () => {
    const logged = toLoggedCountries(summarizeCountries(ROWS))
    expect(parseLoggedCountries(JSON.parse(JSON.stringify(logged)))).toEqual(logged)
    expect(logged.find((r) => r.code === "bel")).toEqual({
      code: "bel",
      label: "Belgique",
      clicks: 20,
      impressions: 2000,
      ctr: 0.01,
      position: 12,
    })
    expect(parseLoggedCountries(undefined)).toBeNull()
    expect(parseLoggedCountries([{ code: 3 }, "x"])).toBeNull()
  })
})
