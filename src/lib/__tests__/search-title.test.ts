import { beforeEach, describe, expect, it, vi } from "vitest"

const { raw } = vi.hoisted(() => ({ raw: vi.fn() }))
vi.mock("@/lib/prisma", () => ({ prisma: { $queryRawUnsafe: raw } }))

import { matchMediaIdsByTitle, searchMediaIdsByTitle } from "../search-normalize"

beforeEach(() => raw.mockReset())

describe("searchMediaIdsByTitle", () => {
  it("searches the expansion of a nickname, never the nickname itself", async () => {
    raw.mockResolvedValueOnce([{ id: "gta6" }, { id: "gta5" }])
    const result = await searchMediaIdsByTitle("gta")
    expect(result).toEqual({ ids: ["gta6", "gta5"], approximate: false })
    expect(raw).toHaveBeenCalledOnce()
    const [sql, compact, pattern] = raw.mock.calls[0]
    expect(compact).toBe("grandtheftauto")
    expect(pattern).toBe("(^|[^a-z0-9])g[^a-z0-9]*r[^a-z0-9]*a[^a-z0-9]*n[^a-z0-9]*d[^a-z0-9]*t[^a-z0-9]*h[^a-z0-9]*e[^a-z0-9]*f[^a-z0-9]*t[^a-z0-9]*a[^a-z0-9]*u[^a-z0-9]*t[^a-z0-9]*o")
    expect(sql).toContain("~ $2")
  })

  it("concatenates several expansions in order, without duplicates", async () => {
    raw.mockResolvedValueOnce([{ id: "fc27" }, { id: "fc26" }]).mockResolvedValueOnce([{ id: "fc26" }, { id: "fifa23" }])
    expect((await searchMediaIdsByTitle("fifa")).ids).toEqual(["fc27", "fc26", "fifa23"])
    expect(raw.mock.calls.map((c) => c[1])).toEqual(["easportsfc", "fifa"])
  })

  it("keeps short queries off the inside-a-word substring match", async () => {
    raw.mockResolvedValue([])
    await searchMediaIdsByTitle("zut")
    expect(raw.mock.calls[0][0]).not.toContain("LIKE '%'")
    raw.mockClear()
    await searchMediaIdsByTitle("odyssee")
    expect(raw.mock.calls[0][0]).toContain("LIKE '%'")
  })

  it("retries with typo tolerance only when asked, and flags it", async () => {
    raw.mockResolvedValueOnce([]) // exact search: nothing
    raw.mockResolvedValueOnce([
      { id: "blanche", title: "Patrouille blanche", originalTitle: null },
      { id: "serie", title: "La Pat' Patrouille", originalTitle: "PAW Patrol" },
    ])
    const result = await searchMediaIdsByTitle("pat patrouil x", { fuzzy: true })
    // « x » is too short to have typo slack and matches nothing: no result.
    expect(result).toEqual({ ids: [], approximate: false })

    raw.mockReset()
    raw.mockResolvedValueOnce([])
    raw.mockResolvedValueOnce([
      { id: "blanche", title: "Patrouille blanche", originalTitle: null },
      { id: "serie", title: "La Pat' Patrouille", originalTitle: "PAW Patrol" },
    ])
    const typo = await searchMediaIdsByTitle("pat patrouilel", { fuzzy: true })
    expect(typo).toEqual({ ids: ["serie", "blanche"], approximate: true })
    expect(raw.mock.calls[1][1]).toBe("(^|[^a-z0-9])(pat)")
  })

  it("never guesses for the assistant: matchMediaIdsByTitle has no typo retry", async () => {
    raw.mockResolvedValue([])
    expect(await matchMediaIdsByTitle("pat patrouilel")).toEqual([])
    expect(raw).toHaveBeenCalledOnce()
  })

  it("applies the public gates and a closed type before the LIMIT", async () => {
    raw.mockResolvedValue([])
    await searchMediaIdsByTitle("zelda", { type: "GAME", publicOnly: true, limit: 8 })
    const sql = raw.mock.calls[0][0] as string
    expect(sql).toContain("type = 'GAME'")
    expect(sql).toContain("poster_url IS NOT NULL")
    expect(sql).toContain("data_quality_score >= 30")
    expect(sql).toContain("LIMIT 8")
    raw.mockClear()
    await searchMediaIdsByTitle("zelda", { publicOnly: true })
    expect(raw.mock.calls[0][0]).toContain("type <> 'MANGA'")
  })

  it("also matches the Québec title, without repeating a film", async () => {
    raw.mockResolvedValue([])
    await searchMediaIdsByTitle("origine")
    const sql = raw.mock.calls[0][0] as string
    // One QC row per film at most (unique media_id + region): the join cannot duplicate ids.
    expect(sql).toContain("LEFT JOIN media_regional_ratings qc ON qc.media_id = media_items.id AND qc.region = 'QC'")
    expect(sql).toContain("qc.local_title")
    // `id` exists in both tables once joined.
    expect(sql).toMatch(/SELECT media_items\.id\s/)
  })

  it("falls back to a plain LIKE when the ranked query fails", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {})
    raw.mockRejectedValueOnce(new Error("regex unsupported")).mockResolvedValueOnce([{ id: "x" }])
    expect((await searchMediaIdsByTitle("zelda")).ids).toEqual(["x"])
    expect(raw.mock.calls[1][1]).toBe("%zelda%")
    error.mockRestore()
  })
})
