// @vitest-environment node
import { describe, expect, it, vi } from "vitest"

// 4 Dec 2026: « xxx » and « empire waist » were 3,307 of the 7,376
// « impressions en jeu ». They must leave every pool and the headline figure,
// and be reported « hors sujet (exclues) ».

const { querySearchAnalytics } = vi.hoisted(() => ({ querySearchAnalytics: vi.fn() }))
vi.mock("../gsc", () => ({
  isGscConfigured: () => true,
  gscDateRange: () => ({ startDate: "2026-11-03", endDate: "2026-11-30" }),
  querySearchAnalytics,
}))

import { runSeoStrikingDistance } from "../seo-striking-distance"

const gscRow = (query: string, page: string, impressions: number, position = 10) => ({
  keys: [query, `https://totemavise.com${page}`],
  clicks: 1,
  impressions,
  ctr: 0.01,
  position,
})

describe("runSeoStrikingDistance — requêtes hors sujet", () => {
  it("drops them from the pools and the headline figure, and lists them", async () => {
    querySearchAnalytics.mockResolvedValue([
      gscRow("xxx", "/media/movie:a", 1817),
      gscRow("empire waist", "/media/movie:b", 1490),
      gscRow("xxx.com", "/media/movie:a", 111),
      gscRow("arcane age", "/media/tv:c", 300),
      gscRow("bluey age", "/media/tv:d", 200),
    ])
    const r = await runSeoStrikingDistance()
    expect(r.strikingQueries.map((q) => q.query)).toEqual(["arcane age", "bluey age"])
    expect(r.actionableQueries.map((q) => q.query)).toEqual(["arcane age", "bluey age"])
    expect(r.totalStriking).toBe(2)
    expect(r.totalImpressionsAtStake).toBe(500)
    expect(r.offTopicExcluded).toEqual([
      { query: "xxx", impressions: 1817 },
      { query: "empire waist", impressions: 1490 },
      { query: "xxx.com", impressions: 111 },
    ])
    expect(r.report).toContain("## Hors sujet (exclues)")
    expect(r.report).toContain("- « xxx » — 1817 impressions")
    expect(r.report).toContain("~500 impressions/mois en jeu")
  })

  it("no section when nothing is excluded", async () => {
    querySearchAnalytics.mockResolvedValue([gscRow("arcane age", "/media/tv:c", 300)])
    const r = await runSeoStrikingDistance()
    expect(r.offTopicExcluded).toEqual([])
    expect(r.report).not.toContain("Hors sujet")
  })
})
