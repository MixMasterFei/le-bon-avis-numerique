import { beforeEach, describe, expect, it, vi } from "vitest"
const db = vi.hoisted(() => ({ findFirst: vi.fn(), query: vi.fn(), movies: vi.fn(), quebec: vi.fn() }))
vi.mock("@/lib/prisma", () => ({ prisma: { mediaItem: { findFirst: db.findFirst }, mediaRegionalRating: { findUnique: db.quebec }, $queryRaw: db.query } }))
vi.mock("@/lib/prisma-retry", () => ({ withPrismaRetry: (run: () => unknown) => run() }))
vi.mock("@/lib/media-queries", () => ({ fetchMovies: db.movies, fetchSeries: db.movies, fetchGames: db.movies }))
import { loadMediaMdInput } from "@/lib/markdown/media-md-data"
import { renderMediaMarkdown, mediaAssessment, type MediaMdInput } from "@/lib/markdown/media-md"
import { searchCatalog, searchMedia, ageVerdict, recommendForAge } from "./totem-tools"
import { executeTool, toolOutputSchema } from "./result"
import { GET as markdownMedia } from "@/app/md/media/[id]/route"
import { GET as markdownSelection } from "@/app/md/selection/[type]/[age]/route"

const uuid = "7bee43dc-3c39-4fe8-87a0-13dabfab4c06"
const metrics = { violence: 4, sexNudity: 1, language: 2, substanceUse: 0, consumerism: 0, positiveMessages: 4, roleModels: 3, whatParentsNeedToKnow: ["Combats intenses."] }
const movie = {
  id: uuid, title: "Matrix", originalTitle: "The Matrix", type: "MOVIE", tmdbId: 603, igdbId: null,
  posterUrl: "https://example.com/poster.jpg", dataQualityScore: 80, expertAgeRec: 14, officialRating: "16",
  isEnriched: true, releaseStatus: "Released", releaseDate: new Date("1999-03-31"),
  // updatedAt is churned by bookkeeping writes; the freshness surfaces must
  // report contentUpdatedAt (last change to age / synopsis / analysis).
  updatedAt: new Date("2026-11-06"), contentUpdatedAt: new Date("2026-09-04"),
  topics: ["science-fiction"], genres: ["Science-Fiction"], contentMetrics: {
    ...metrics, enrichmentSource: "AI", enrichmentConfidence: 0.8, pass1At: new Date("2026-07-01"), pass2At: null,
    sensitiveWarnings: ["Scènes effrayantes ou angoissantes"], sensitiveWarningsAt: new Date("2026-07-01"),
  },
}
const input: MediaMdInput = { ...movie, type: "MOVIE", releaseDate: "1999-03-31", hasContentAnalysis: true,
  assessmentConfidence: 0.8, assessmentSource: "AI", assessedAt: new Date("2026-07-01"),
  sensitiveWarnings: movie.contentMetrics.sensitiveWarnings, sensitiveWarningsAt: new Date("2026-07-01"), contentMetrics: metrics }
beforeEach(() => { vi.clearAllMocks(); db.findFirst.mockResolvedValue(movie); db.query.mockResolvedValue([]); db.movies.mockResolvedValue({ items: [] }); db.quebec.mockResolvedValue(null) })

describe("typed media identifiers", () => {
  it.each(["movie:603oops", "game:123bad", "603", "unknown:603", "book:603", "movie:2147483648", "movie:%ZZ", "movie:", "movie:0", "movie:-1", `manga:${uuid}`])("rejects %s without querying", async (id) => {
    expect(await loadMediaMdInput(id)).toBeNull()
    expect(db.findFirst).not.toHaveBeenCalled()
  })
  it.each([["movie", "MOVIE", "tmdbId"], ["tv", "TV", "tmdbId"], ["game", "GAME", "igdbId"]])("keeps the %s numeric namespace", async (prefix, type, provider) => {
    db.findFirst.mockResolvedValue(null)
    expect(await loadMediaMdInput(`${prefix}:603`)).toBeNull()
    expect(db.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ type, [provider]: 603, dataQualityScore: { gte: 30 } }) }))
    expect(db.findFirst).toHaveBeenCalledTimes(1)
  })
  it("keeps the type constraint for UUIDs and supports encoded route IDs", async () => {
    await loadMediaMdInput(`game%3A${uuid}`)
    expect(db.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ id: uuid, type: "GAME" }) }))
  })
  it("preserves raw UUID lookup and assessment dates separately", async () => {
    const result = await loadMediaMdInput(uuid)
    expect(result?.assessedAt).toEqual(new Date("2026-07-01"))
    expect(result?.contentUpdatedAt).toEqual(new Date("2026-09-04"))
  })
  it("dates the fiche by its last CONTENT change, never by the churned updatedAt", async () => {
    const markdown = renderMediaMarkdown((await loadMediaMdInput(uuid))!)
    expect(markdown).toContain("Fiche mise à jour: 2026-09-04")
    expect(markdown).not.toContain("2026-11-06")
    const verdict = await ageVerdict({ id: `movie:${uuid}` })
    expect(verdict.data.result.kind === "verdict" && verdict.data.result.media?.updatedAt).toBe("2026-09-04T00:00:00.000Z")
  })
})

describe("catalogue search and disambiguation", () => {
  it.each(["Vice versa", "Vice-Versa", "VICE VERSA"])("normalizes %s before the database query", async (query) => {
    await searchCatalog(query)
    const sql = db.query.mock.calls[0][0]
    expect(sql.values).toContain("viceversa")
    expect(sql.text).toContain("unaccent")
    expect(sql.text).toContain("poster_url IS NOT NULL")
    expect(sql.text.indexOf("data_quality_score")).toBeLessThan(sql.text.indexOf("LIMIT"))
  })
  it("parameterizes quotes and SQL-like input", async () => {
    const malicious = "Matrix'; DROP TABLE media_items; --"
    await searchCatalog(malicious, "jeu", 10, 2024)
    const sql = db.query.mock.calls[0][0]
    expect(sql.text).not.toContain(malicious)
    expect(sql.values).toContain("GAME")
    expect(sql.values).toContainEqual(new Date("2024-01-01T00:00:00Z"))
  })
  it.each(["  ", "!!!", "%_"])("rejects empty normalized query %s", async (query) => {
    expect((await searchMedia(query)).data.status).toBe("invalid_input")
    expect(db.query).not.toHaveBeenCalled()
  })
  it("does not choose between exact-title remakes", async () => {
    db.query.mockResolvedValue([{ ...movie, title: "L'Odyssée", originalTitle: null, releaseDate: new Date("2016-10-12") }, { ...movie, id: "other", title: "L'Odyssée", originalTitle: null, releaseDate: new Date("2026-07-15") }])
    const result = await ageVerdict({ title: "Odyssee" })
    expect(result.data.status).toBe("ambiguous")
    expect(db.findFirst).not.toHaveBeenCalled()
    expect(result.text).toContain("2016")
    expect(result.text).toContain("2026")
    // Each candidate links its fiche, so the assistant can send the parent there.
    expect(result.text).toContain("fiche : https://totemavise.com/media/")
    expect(toolOutputSchema.safeParse(result.data).success).toBe(true)
  })
  it("resolves an exact original-language title", async () => {
    db.query.mockResolvedValue([movie, { ...movie, id: "other", title: "Matrix Reloaded", originalTitle: "The Matrix Reloaded" }])
    const result = await ageVerdict({ title: "The Matrix" })
    expect(result.data.status).toBe("ok")
    expect(result.text).toBe(renderMediaMarkdown((await loadMediaMdInput(uuid))!))
    expect(toolOutputSchema.safeParse(result.data).success).toBe(true)
  })
  it("rejects a contradictory year on an explicit ID", async () => {
    expect((await ageVerdict({ id: `movie:${uuid}`, year: 2020 })).data.status).toBe("invalid_input")
  })
  it("returns an empty result for an absent title", async () => {
    const result = await searchMedia("absent")
    expect(result.data.status).toBe("not_found")
    expect(toolOutputSchema.safeParse(result.data).success).toBe(true)
  })
  it("searches the Québec title too, one row per film", async () => {
    await searchCatalog("Sens dessus dessous")
    const sql = db.query.mock.calls[0][0]
    expect(sql.text).toContain("LEFT JOIN media_regional_ratings qc ON qc.media_id = media_items.id AND qc.region = 'QC'")
    expect(sql.text).toContain("qc.local_title")
    expect(sql.text).toMatch(/SELECT media_items\.id,/)
    expect(sql.values).toContain("sensdessusdessous")
  })
  it("resolves an exact Québec title and says it in the search line", async () => {
    const inceptionId = "11111111-2222-4333-8444-555555555555"
    const inception = { ...movie, id: inceptionId, title: "Inception", originalTitle: "Inception", quebecTitle: "Origine" }
    db.query.mockResolvedValue([inception, { ...movie, id: "other", title: "Les Origines du mal", originalTitle: null, quebecTitle: null }])
    db.findFirst.mockResolvedValue({ ...movie, id: inceptionId, title: "Inception", originalTitle: "Inception" })
    const verdict = await ageVerdict({ title: "Origine" })
    expect(verdict.data.status).toBe("ok")
    expect(db.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ id: inceptionId, type: "MOVIE" }) }))
    expect((await searchMedia("Origine")).text).toContain("**Inception** (1999) · Film · titre au Québec : Origine ·")
  })
})

describe("assessment fidelity", () => {
  it("exports all eight indicators, warning reservations and unknown jurisdiction", () => {
    const markdown = renderMediaMarkdown(input)
    // One indicator line each; the quick answer may also quote a score (« violence 2/5 »).
    expect(markdown.match(/^- [^:\n]+: \d\/5/gm)).toHaveLength(8)
    expect(markdown).toContain("Valeur éducative: 2/5")
    expect(markdown).toContain("Scènes effrayantes ou angoissantes")
    expect(markdown).toContain("pas de scènes confirmées")
    expect(markdown).toContain("pays et organisme non renseignés")
    expect(markdown).toContain("Dernière analyse datée: 2026-07-01")
  })
  it("adds the official Québec rating on its own line, source named", async () => {
    db.quebec.mockResolvedValue({ rating: "13", indications: ["VIO"], localTitle: "La matrice", sourceUrl: "https://repertoire.cinema.mcc.gouv.qc.ca/film/1" })
    const markdown = renderMediaMarkdown((await loadMediaMdInput(uuid))!)
    expect(db.quebec).toHaveBeenCalledWith(expect.objectContaining({ where: { mediaId_region: { mediaId: uuid, region: "QC" } } }))
    expect(markdown).toContain(
      "Classement officiel au Québec (Répertoire des films classés, gouvernement du Québec): 13 ans et plus (violence) ; titre au Québec : La matrice",
    )
    // The catalogue classification keeps its own caveated line.
    expect(markdown).toContain("Classification indiquée dans le catalogue: 16 (pays et organisme non renseignés")
  })
  it("reads no Québec row for a game, and survives a failed read", async () => {
    db.findFirst.mockResolvedValue({ ...movie, type: "GAME" })
    await loadMediaMdInput(`game:${uuid}`)
    expect(db.quebec).not.toHaveBeenCalled()
    const error = vi.spyOn(console, "error").mockImplementation(() => {})
    db.findFirst.mockResolvedValue(movie)
    db.quebec.mockRejectedValue(new Error("relation does not exist"))
    const markdown = renderMediaMarkdown((await loadMediaMdInput(uuid))!)
    expect(markdown).not.toContain("Au Québec")
    expect(markdown).not.toContain("Classement officiel au Québec")
    error.mockRestore()
  })
  it("never calls the catalogue classification official, and reads a CNC code in French", () => {
    // Raw value copied at import: shown as stored, with the caveat, never « officielle ».
    expect(renderMediaMarkdown(input)).toContain("Classification indiquée dans le catalogue: 16 (pays et organisme non renseignés")
    expect(renderMediaMarkdown(input)).not.toMatch(/classification officielle: 16/i)
    const cnc = renderMediaMarkdown({ ...input, officialRating: "CSA_12" })
    expect(cnc).toContain("Classification indiquée dans le catalogue: -12 (pays et organisme non renseignés")
    expect(cnc).not.toContain("CSA_12")
  })
  it.each([{ isEnriched: false }, { releaseDate: "2099-01-01" }, { hasContentAnalysis: false }])("withholds unassessed scores and warnings: %j", (overrides) => {
    const media = { ...input, ...overrides }
    expect(mediaAssessment(media).metrics).toBeNull()
    expect(mediaAssessment(media).warnings).toEqual([])
    expect(renderMediaMarkdown(media)).not.toContain("/5")
  })
  it("does not treat missing or low-confidence warnings as a clean bill of health", () => {
    expect(mediaAssessment({ ...input, assessmentConfidence: 0.2 }).warningsStatus).toBe("unavailable")
    expect(mediaAssessment({ ...input, sensitiveWarnings: [], sensitiveWarningsAt: null }).warningsStatus).toBe("unavailable")
  })
  it("keeps confident legacy warnings even when their date is missing", () => {
    expect(mediaAssessment({ ...input, sensitiveWarningsAt: null }).warnings).toHaveLength(1)
  })
  it("cannot recommend an item above the requested age even if browse returns it", async () => {
    db.movies.mockResolvedValue({ items: [
      { ...movie, releaseDate: "1999-03-31", expertAgeRec: 14 },
      { ...movie, releaseDate: "1999-03-31", expertAgeRec: 6, isProvisional: true },
      { ...movie, releaseDate: "1999-03-31", expertAgeRec: 6, releaseStatus: "alpha" },
      { ...movie, releaseDate: "2099-03-31", expertAgeRec: 6 },
      { ...movie, releaseDate: "1999-03-31", expertAgeRec: 6, contentMetrics: null },
      { ...movie, releaseDate: "1999-03-31", expertAgeRec: 7 },
    ] })
    const result = await recommendForAge(7)
    expect(result.data.result.kind === "selection" && result.data.result.items.map((m) => m.age)).toEqual([7])
    expect(toolOutputSchema.safeParse(result.data).success).toBe(true)
  })
})

describe("temporary failures", () => {
  it.each(["constructor", "__proto__", "toString"])("rejects unknown selection type %s before fetching", async (type) => {
    const response = await markdownSelection(new Request("https://example.com"), { params: Promise.resolve({ type, age: "7" }) })
    expect(response.status).toBe(404)
    expect(db.movies).not.toHaveBeenCalled()
  })
  it("returns a structured error and logs no query or private error text", async () => {
    const log = vi.spyOn(console, "info").mockImplementation(() => {})
    const result = await executeTool("search_media", async () => { throw new Error("private query context") })
    expect(result.isError).toBe(true)
    expect(result.structuredContent.status).toBe("unavailable")
    expect(JSON.stringify(log.mock.calls)).not.toContain("private query")
    expect(JSON.stringify(result)).not.toContain("private query")
    log.mockRestore()
  })
  it("returns an uncached 503 for Markdown lookup failure", async () => {
    db.findFirst.mockRejectedValue(new Error("offline"))
    const response = await markdownMedia(new Request("https://example.com"), { params: Promise.resolve({ id: `movie:${uuid}` }) })
    expect(response.status).toBe(503)
    expect(response.headers.get("cache-control")).toBe("no-store")
    expect(response.headers.get("retry-after")).toBe("60")
  })
  it("returns an uncached 503 for selection failure", async () => {
    db.movies.mockRejectedValue(new Error("offline"))
    const response = await markdownSelection(new Request("https://example.com"), { params: Promise.resolve({ type: "films", age: "7" }) })
    expect(response.status).toBe(503)
  })
  it("keeps a real missing identifier as 404", async () => {
    db.findFirst.mockResolvedValue(null)
    const response = await markdownMedia(new Request("https://example.com"), { params: Promise.resolve({ id: `movie:${uuid}` }) })
    expect(response.status).toBe(404)
  })
})
