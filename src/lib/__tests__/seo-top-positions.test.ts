// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest"

// « Déjà bien placées, peu cliquées » (approved by Xavier, 6 Dec 2026).
// Search Console, six months to 4 Dec: Spider-Man: Brand New Day 202,396
// impressions at 0.89 % CTR, position 7.1, still on the old default <title>.
// Pages ranked < 8 with ≥ 1,000 impressions and < 2 % CTR get the canonical
// seoTitle — and nothing else: no link, no synopsis, no model call.

const { prisma, hasHomonym, createTextCompletion } = vi.hoisted(() => ({
  prisma: {
    mediaItem: { findUnique: vi.fn(), update: vi.fn(), findMany: vi.fn() },
    mediaSimilarity: { findMany: vi.fn(), create: vi.fn() },
  },
  hasHomonym: vi.fn(),
  createTextCompletion: vi.fn(),
}))
vi.mock("../prisma", () => ({ prisma }))
vi.mock("../homonyms", () => ({ hasHomonym }))
vi.mock("../openai-text-model", () => ({
  buildTextCompletionParams: (p: unknown) => p,
  createTextCompletion,
}))

import {
  MAX_TOP_POSITION_PAGES,
  selectTopPositionPages,
  TOP_POSITION_MAX,
  TOP_POSITION_MAX_CTR,
  TOP_POSITION_MIN_IMPRESSIONS,
  type StrikingQuery,
  type TopPositionPage,
} from "../seo-striking-distance"
import { buildTopPositionsSection, decideSeoTitle, runSeoAutofix } from "../seo-autofix"
import { buildCanonicalSeoTitle } from "../fiche-title"

const SITE = "https://totemavise.com"
const row = (query: string, page: string, impressions: number, clicks: number, position: number) => ({
  keys: [query, `${SITE}${page}`],
  impressions,
  clicks,
  ctr: impressions > 0 ? clicks / impressions : 0,
  position,
})

describe("selectTopPositionPages — the pool", () => {
  it("constants: position < 8, ≥ 1,000 impressions, CTR < 2 %", () => {
    expect(TOP_POSITION_MAX).toBe(8)
    expect(TOP_POSITION_MIN_IMPRESSIONS).toBe(1000)
    expect(TOP_POSITION_MAX_CTR).toBe(0.02)
  })

  it("keeps a well-ranked, much-shown, rarely-clicked page", () => {
    const pages = selectTopPositionPages([row("spider-man brand new day", "/media/movie:sm", 33000, 294, 7.1)])
    expect(pages).toHaveLength(1)
    expect(pages[0]).toMatchObject({ page: `${SITE}/media/movie:sm`, query: "spider-man brand new day", impressions: 33000, clicks: 294 })
    expect(pages[0].position).toBeCloseTo(7.1)
  })

  it("position boundary: < 8 in, 8 out (the striking pool starts at 8)", () => {
    expect(selectTopPositionPages([row("a", "/media/movie:a", 5000, 10, 7.99)])).toHaveLength(1)
    expect(selectTopPositionPages([row("a", "/media/movie:a", 5000, 10, 8)])).toHaveLength(0)
    expect(selectTopPositionPages([row("a", "/media/movie:a", 5000, 10, 12)])).toHaveLength(0)
  })

  it("impressions boundary: 1,000 in, 999 out", () => {
    expect(selectTopPositionPages([row("a", "/media/movie:a", 1000, 0, 3)])).toHaveLength(1)
    expect(selectTopPositionPages([row("a", "/media/movie:a", 999, 0, 3)])).toHaveLength(0)
  })

  it("CTR boundary: below 2 % in, 2 % out", () => {
    expect(selectTopPositionPages([row("a", "/media/movie:a", 1000, 19, 3)])).toHaveLength(1)
    expect(selectTopPositionPages([row("a", "/media/movie:a", 1000, 20, 3)])).toHaveLength(0)
    // L'Odyssée: canonical title, 3.1 % at 5.7 — not a target.
    expect(selectTopPositionPages([row("l odyssee age", "/media/movie:o", 10000, 310, 5.7)])).toHaveLength(0)
  })

  it("aggregates per page: impressions and clicks summed, position impression-weighted", () => {
    const pages = selectTopPositionPages([
      row("backrooms", "/media/movie:b", 600, 5, 4),
      row("backrooms age", "/media/movie:b", 400, 4, 9),
    ])
    expect(pages).toHaveLength(1)
    expect(pages[0].impressions).toBe(1000)
    expect(pages[0].clicks).toBe(9)
    expect(pages[0].position).toBeCloseTo(6) // (600×4 + 400×9) / 1000
    expect(pages[0].queries).toBe(2)
    expect(pages[0].query).toBe("backrooms")
  })

  it("off-topic queries leave BEFORE aggregation", () => {
    // « xxx » alone would carry the xXx fiche over the threshold.
    expect(
      selectTopPositionPages([row("xxx", "/media/movie:x", 1800, 2, 3), row("xxx film age", "/media/movie:x", 300, 1, 5)]),
    ).toHaveLength(0)
    expect(selectTopPositionPages([row("empire waist", "/media/movie:e", 5000, 3, 2)])).toHaveLength(0)
    const kept = selectTopPositionPages([
      row("xxx.com", "/media/movie:x", 900, 0, 3),
      row("xxx film age", "/media/movie:x", 1200, 5, 5),
    ])
    expect(kept).toHaveLength(1)
    expect(kept[0].impressions).toBe(1200)
    expect(kept[0].query).toBe("xxx film age")
  })

  it("the lead query is the most-shown non-navigational one", () => {
    const [p] = selectTopPositionPages([
      row("backrooms streaming vf", "/media/movie:b", 3000, 10, 5),
      row("backrooms film", "/media/movie:b", 2000, 10, 5),
    ])
    expect(p.query).toBe("backrooms film")
  })

  it("most impressions first, capped", () => {
    const rows = Array.from({ length: MAX_TOP_POSITION_PAGES + 5 }, (_, i) =>
      row(`titre ${i}`, `/media/movie:p${i}`, 1000 + i * 10, 0, 4),
    )
    const pages = selectTopPositionPages(rows)
    expect(pages).toHaveLength(MAX_TOP_POSITION_PAGES)
    expect(pages[0].page).toBe(`${SITE}/media/movie:p${MAX_TOP_POSITION_PAGES + 4}`)
  })
})

describe("Spider-Man: Brand New Day — the canonical title", () => {
  it("the full form is 54 chars, so the « — âge : » form is used", () => {
    expect("Spider-Man: Brand New Day — âge conseillé : dès 12 ans").toHaveLength(54)
    expect(buildCanonicalSeoTitle({ title: "Spider-Man: Brand New Day", age: 12, year: null })).toBe(
      "Spider-Man: Brand New Day — âge : dès 12 ans",
    )
  })

  it("decideSeoTitle writes it on the provisional fiche with an age", () => {
    expect(
      decideSeoTitle({
        query: "spider-man brand new day",
        title: "Spider-Man: Brand New Day",
        age: 12,
        isEnriched: false,
        storedSeoTitle: null,
        titleNeedsKeyword: true,
        homonym: false,
        releaseDate: new Date("2026-07-31"),
        capReached: false,
      }),
    ).toEqual({ action: "write", title: "Spider-Man: Brand New Day — âge : dès 12 ans" })
  })
})

// ---------------------------------------------------------------------------
// runSeoAutofix with the top-positions pool
// ---------------------------------------------------------------------------

type Item = {
  id: string
  title: string
  type: "MOVIE" | "TV"
  expertAgeRec: number | null
  seoTitle: string | null
  isEnriched: boolean
  releaseDate: Date | null
  genres: string[]
  topics: string[]
  director: string | null
  synopsisFr: string | null
}

const item = (id: string, title: string, over: Partial<Item> = {}): Item => ({
  id,
  title,
  type: "MOVIE",
  expertAgeRec: 12,
  seoTitle: null,
  isEnriched: true,
  releaseDate: new Date("2020-06-01"),
  genres: ["Action"],
  topics: [],
  director: null,
  synopsisFr: "Un synopsis.",
  ...over,
})

const ITEMS: Record<string, Item> = {
  sm: item("sm", "Spider-Man: Brand New Day", { isEnriched: false, releaseDate: new Date("2026-07-31") }),
  bk: item("bk", "Backrooms", { expertAgeRec: 14 }),
  sc: item("sc", "Scrooge", { expertAgeRec: 8, releaseDate: new Date("1951-11-01") }),
  od: item("od", "L'Odyssée", { seoTitle: "L'Odyssée — âge conseillé : dès 13 ans", expertAgeRec: 13 }),
  na: item("na", "Sans âge", { isEnriched: false, expertAgeRec: null }),
}

const topPage = (id: string, query: string, impressions = 5000, position = 6, ctr = 0.009): TopPositionPage => ({
  page: `${SITE}/media/movie:${id}`,
  query,
  position,
  impressions,
  clicks: Math.round(impressions * ctr),
  ctr,
  queries: 3,
})

const striking = (id: string, query: string): StrikingQuery => ({
  query,
  page: `${SITE}/media/movie:${id}`,
  position: 10,
  impressions: 200,
  clicks: 1,
  ctr: 0.005,
  opportunity: 100,
})

beforeEach(() => {
  vi.resetAllMocks()
  vi.stubEnv("OPENAI_API_KEY", "")
  prisma.mediaItem.findUnique.mockImplementation(({ where }: { where: { id: string } }) =>
    Promise.resolve(ITEMS[where.id] ?? null),
  )
  prisma.mediaItem.update.mockResolvedValue({})
  prisma.mediaItem.findMany.mockResolvedValue([])
  // Striking fiches already at the maillage ceiling.
  prisma.mediaSimilarity.findMany.mockResolvedValue(
    Array.from({ length: 4 }, (_, i) => ({ mediaIdA: "x", mediaIdB: `n${i}`, source: "EXPERT" })),
  )
  hasHomonym.mockImplementation((m: { title: string }) => Promise.resolve(m.title === "Scrooge"))
})

describe("runSeoAutofix — « déjà bien placées, peu cliquées »", () => {
  it("writes the canonical seoTitle only: no link, no synopsis, no model call", async () => {
    const r = await runSeoAutofix([], {
      dryRun: false,
      topPositions: [
        topPage("sm", "spider-man brand new day", 33000, 7.1, 0.0089),
        topPage("bk", "backrooms", 6600, 6, 0.0089),
        topPage("sc", "scrooge 1951", 3400, 6.9, 0.0038),
        topPage("od", "l odyssee", 4000, 5.7, 0.019),
        topPage("na", "sans age", 1500, 3, 0.01),
      ],
    })

    expect(prisma.mediaItem.update.mock.calls.map((c) => c[0])).toEqual([
      { where: { id: "sm" }, data: { seoTitle: "Spider-Man: Brand New Day — âge : dès 12 ans" } },
      { where: { id: "bk" }, data: { seoTitle: "Backrooms — âge conseillé : dès 14 ans" } },
      { where: { id: "sc" }, data: { seoTitle: "Scrooge (1951) — âge conseillé : dès 8 ans" } },
    ])
    expect(prisma.mediaSimilarity.findMany).not.toHaveBeenCalled()
    expect(prisma.mediaSimilarity.create).not.toHaveBeenCalled()
    expect(prisma.mediaItem.findMany).not.toHaveBeenCalled()
    expect(createTextCompletion).not.toHaveBeenCalled()

    expect(r.outcomes.topPositions).toEqual({
      candidates: 5,
      examined: 5,
      set: 3,
      wouldSet: 0,
      covered: 1,
      tooLong: 0,
      deferredCap: 0,
      notEnriched: 1,
      refused: 0,
      flaggedJunk: 0,
      skippedNonMedia: 0,
      missingItems: 0,
    })
    // Striking-pool counters untouched.
    expect(r.titlesSet).toBe(0)
    expect(r.linksCreated).toBe(0)
    expect(r.synopsesRewritten).toBe(0)
    expect(r.section).toContain("## Déjà bien placées, peu cliquées : titres posés")
    expect(r.section).toContain("**Spider-Man: Brand New Day** — pos. 7,1 · 33000 impressions · CTR 0,9 % → « Spider-Man: Brand New Day — âge : dès 12 ans »")
    expect(r.section).not.toContain("**L'Odyssée**")
  })

  it("off-topic and non-fiche pages are never targets", async () => {
    const r = await runSeoAutofix([], {
      dryRun: false,
      topPositions: [topPage("bk", "xxx"), { ...topPage("bk", "backrooms"), page: `${SITE}/films` }],
    })
    expect(prisma.mediaItem.update).not.toHaveBeenCalled()
    expect(r.outcomes.topPositions.examined).toBe(0)
    expect(r.outcomes.topPositions.skippedNonMedia).toBe(1)
  })

  it("dry run: nothing written, and the striking pool doesn't report the same title again", async () => {
    const r = await runSeoAutofix([striking("sm", "spider-man brand new day age")], {
      dryRun: true,
      topPositions: [topPage("sm", "spider-man brand new day")],
    })
    expect(prisma.mediaItem.update).not.toHaveBeenCalled()
    expect(r.outcomes.topPositions.wouldSet).toBe(1)
    expect(r.topPositionTargets[0].seoTitleAfter).toBe("Spider-Man: Brand New Day — âge : dès 12 ans")
    expect(r.targets[0].seoTitle).toBe("covered")
    expect(r.section).toContain("titres à poser (simulation) : **1**")
  })

  it("shares the 12-titles cap and is served first", async () => {
    const many: Record<string, Item> = {}
    for (let i = 0; i < 13; i++) many[`t${i}`] = item(`t${i}`, `Titre ${i}`)
    many.s = item("s", "Striking", { isEnriched: false })
    prisma.mediaItem.findUnique.mockImplementation(({ where }: { where: { id: string } }) =>
      Promise.resolve(many[where.id] ?? null),
    )
    const r = await runSeoAutofix([striking("s", "striking age")], {
      dryRun: false,
      topPositions: Object.keys(many)
        .filter((id) => id !== "s")
        .map((id) => topPage(id, `${id} film`)),
    })
    expect(r.outcomes.topPositions.set).toBe(12)
    expect(r.outcomes.topPositions.deferredCap).toBe(1)
    expect(r.targets[0].seoTitle).toBe("deferred-cap")
    expect(prisma.mediaItem.update).toHaveBeenCalledTimes(12)
  })

  it("no pool → the section says so", () => {
    expect(buildTopPositionsSection(false, [], 0)).toContain("Aucune page en position < 8")
  })
})
