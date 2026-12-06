// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest"

// The hand-picked « Films de Noël en famille » collection is a Christmas
// surface: the guard runs over the curated ids too (the rule wins over the
// pick), on the page and on the homepage strip's count + preview posters.

const db = vi.hoisted(() => ({ prisma: { mediaItem: { findMany: vi.fn() } } }))
vi.mock("@/lib/prisma", () => db)

import { getCollectionSummaries, getCollectionWithItems, isChristmasCollection } from "../collections"
import { COLLECTIONS } from "../collections-data"
import { NOEL_COLLECTION_ID } from "../noel/pages"

const SAFE = { violence: 1, positiveMessages: 4, enrichmentConfidence: 1, toneTags: ["Joyeux et coloré"], sensitiveWarnings: [] }
const row = (id: string, title: string, contentMetrics: object) => ({
  id,
  title,
  originalTitle: null,
  type: "MOVIE",
  posterUrl: `/${id}.jpg`,
  releaseDate: new Date("1990-12-01"),
  expertAgeRec: 8,
  genres: ["Familial"],
  synopsisFr: null,
  topics: ["Noël"],
  isEnriched: true,
  contentMetrics,
})

const noel = COLLECTIONS.find((c) => c.id === NOEL_COLLECTION_ID)!
const [first, second] = noel.curatedIds!
// L'Étrange Noël de monsieur Jack's stored flags on 6 Dec 2026 (fear axis 3).
const JACK = {
  ...SAFE,
  violence: 2,
  sensitiveWarnings: ["Scènes effrayantes ou angoissantes", "Images dérangeantes", "Suspense ou tension intense"],
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.spyOn(console, "warn").mockImplementation(() => {})
})

describe("Christmas collection guard", () => {
  it("recognises the Noël collection, and only Christmas collections", () => {
    expect(isChristmasCollection(noel)).toBe(true)
    expect(COLLECTIONS.filter(isChristmasCollection).map((c) => c.id)).toEqual([NOEL_COLLECTION_ID])
  })

  it("drops a curated title the guard excludes, keeps the curated order, and logs the drop", async () => {
    db.prisma.mediaItem.findMany.mockResolvedValue([row(second, "Le Grinch", SAFE), row(first, "L'Étrange Noël de monsieur Jack", JACK)])
    const data = await getCollectionWithItems(NOEL_COLLECTION_ID)
    expect(data!.items.map((i) => i.id)).toEqual([second])
    // The extra guard metrics never reach the page / API payload.
    expect(data!.items[0].contentMetrics).toEqual({ violence: 1, positiveMessages: 4 })
    expect(console.warn).toHaveBeenCalledWith(expect.stringContaining("frightening"))
  })

  it("leaves other curated collections untouched", async () => {
    const other = COLLECTIONS.find((c) => c.curatedIds && c.id !== NOEL_COLLECTION_ID)!
    db.prisma.mediaItem.findMany.mockResolvedValue([row(other.curatedIds![0], "Un film sombre", JACK)])
    const data = await getCollectionWithItems(other.id)
    expect(data!.items.map((i) => i.id)).toEqual([other.curatedIds![0]])
  })

  it("the homepage strip counts and previews only what the page shows", async () => {
    db.prisma.mediaItem.findMany.mockImplementation(async (args: { where: { id?: { in: string[] } } }) =>
      args.where.id?.in === noel.curatedIds
        ? [
            row(first, "L'Étrange Noël de monsieur Jack", JACK),
            ...noel.curatedIds!.slice(1, 4).map((id) => row(id, id, SAFE)),
          ]
        : [],
    )
    const summary = (await getCollectionSummaries()).find((s) => s.id === NOEL_COLLECTION_ID)!
    expect(summary.count).toBe(3)
    expect(summary.previewPosters).toEqual(noel.curatedIds!.slice(1, 4).map((id) => `/${id}.jpg`))
  })
})
