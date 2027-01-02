import { beforeEach, describe, expect, it, vi } from "vitest"
import { NextRequest } from "next/server"

const { findMember, findSettings, findSimilar, findMedia } = vi.hoisted(() => ({
  findMember: vi.fn(),
  findSettings: vi.fn(),
  findSimilar: vi.fn(),
  findMedia: vi.fn(),
}))
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => ({ user: { id: "u1" } })) }))
vi.mock("@/lib/prisma", () => ({
  prisma: {
    familyMember: { findFirst: findMember },
    familySettings: { findUnique: findSettings },
    mediaSimilarity: { findMany: findSimilar },
    mediaItem: { findMany: findMedia },
  },
}))

import { GET } from "../route"
import { dislikeMultiplier } from "@/lib/recs-preferences"

const title = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  title: id,
  type: "MOVIE",
  posterUrl: "https://x/p.jpg",
  genres: ["Aventure"],
  topics: [] as string[],
  expertAgeRec: 12,
  dataQualityScore: 95,
  releaseDate: null,
  contentMetrics: null,
  ...over,
})

const recs = async () => {
  const res = await GET(new NextRequest("http://x/api/recommendations?familyMemberId=m1"))
  return ((await res.json()).recommendations as { id: string }[]).map((r) => r.id)
}

beforeEach(() => {
  findSettings.mockReset().mockResolvedValue({ blockedTopics: ["Guerre"] })
  findMedia.mockReset().mockResolvedValue([])
  findSimilar.mockReset().mockResolvedValue([])
  findMember.mockReset().mockResolvedValue({
    id: "m1",
    name: "Léa",
    birthYear: 2010,
    birthMonth: 1,
    useCustomSettings: true,
    dislikedGenres: ["Horreur", "Romance"],
    avoidTopics: ["Suicide"],
    reactions: [{ mediaId: "loved", reaction: "LOVED", media: { ...title("loved") } }],
  })
})

const CANDIDATES = [
  title("romance", { genres: ["Aventure", "Romance"] }),
  title("ok"),
  title("horror-film", { genres: ["Aventure", "Horreur"] }),
  title("horror-game", { type: "GAME", topics: ["Horreur"] }),
  title("avoided", { topics: ["suicide"] }),
  title("blocked-by-family", { topics: ["Guerre"] }),
  title("avoided-warning", { contentMetrics: { toneTags: [], sensitiveWarnings: ["Automutilation ou suicide"] } }),
]

describe("GET /api/recommendations — dislikes and topics to avoid", () => {
  it("filters titles similar to a favourite, and ranks soft dislikes lower", async () => {
    findSimilar.mockResolvedValue(
      CANDIDATES.map((c) => ({ mediaIdA: "loved", mediaIdB: c.id, similarityScore: 0.8, mediaA: title("loved"), mediaB: c })),
    )
    expect(await recs()).toEqual(["ok", "romance"])
  })

  it("filters the genre search, in the query and after it", async () => {
    findMedia.mockResolvedValue(CANDIDATES)
    expect(await recs()).toEqual(["ok", "romance"])
    const { NOT } = findMedia.mock.calls[0][0].where
    expect(NOT).toContainEqual({ genres: { hasSome: ["Horreur"] } })
    expect(NOT).toContainEqual({ topics: { hasSome: ["Suicide", "Guerre"] } })
    expect(NOT).toContainEqual(expect.objectContaining({ type: "GAME", topics: expect.anything() }))
  })

  it("changes nothing for a member without dislikes", async () => {
    findSettings.mockResolvedValue(null)
    findMember.mockResolvedValue({ ...(await findMember()), dislikedGenres: [], avoidTopics: [] })
    findMedia.mockResolvedValue(CANDIDATES)
    expect(await recs()).toHaveLength(CANDIDATES.length)
    expect(findMedia.mock.calls[0][0].where.NOT).toEqual([])
    expect(dislikeMultiplier({ ...title("x"), sensitiveWarnings: [] }, { dislikedGenres: [], avoidTopics: [] })).toBe(1)
  })
})
