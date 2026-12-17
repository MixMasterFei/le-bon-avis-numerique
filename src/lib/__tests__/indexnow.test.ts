// @vitest-environment node
import { existsSync, readFileSync } from "node:fs"
import path from "node:path"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const { db, sanityFetch } = vi.hoisted(() => ({
  db: {
    cronLog: { findMany: vi.fn() },
    mediaItem: { findMany: vi.fn() },
  },
  sanityFetch: vi.fn(),
}))
vi.mock("@/lib/prisma", () => ({ prisma: db }))
vi.mock("@/sanity/client", () => ({ sanityClient: { fetch: sanityFetch } }))

import {
  INDEXNOW_KEY,
  INDEXNOW_MAX_URLS,
  buildIndexNowPayload,
  chunk,
  classifyIndexNowStatus,
  indexNowRunStatus,
  indexNowSummary,
  sameHostUrls,
  takeWindow,
  windowStart,
} from "@/lib/indexnow"
import { runIndexNow } from "@/lib/indexnow-run"
import { CRON_JOB_ROUTES } from "@/lib/cron-credential"
import { EXPECTED_TASKS } from "@/lib/cron-supervisor"

const NOW = new Date("2026-12-18T07:50:00.000Z")
const HOUR = 3_600_000
const BASE = "https://totemavise.com"

describe("IndexNow key", () => {
  it("is served as public/<key>.txt with the key as its only content", () => {
    expect(INDEXNOW_KEY).toMatch(/^[a-f0-9]{32}$/)
    const file = path.join(process.cwd(), "public", `${INDEXNOW_KEY}.txt`)
    expect(existsSync(file)).toBe(true)
    expect(readFileSync(file, "utf8")).toBe(INDEXNOW_KEY)
  })

  it("is announced at the root of the host, so it covers every URL of the site", () => {
    expect(buildIndexNowPayload(BASE, [`${BASE}/blog`])).toEqual({
      host: "totemavise.com",
      key: INDEXNOW_KEY,
      keyLocation: `${BASE}/${INDEXNOW_KEY}.txt`,
      urlList: [`${BASE}/blog`],
    })
  })
})

describe("URL list", () => {
  it("keeps one copy of each URL of our host and drops the rest (one foreign URL fails a whole batch)", () => {
    expect(
      sameHostUrls(BASE, [
        `${BASE}/media/movie:a`,
        `${BASE}/media/movie:a`,
        "https://www.totemavise.com/media/movie:b",
        "https://example.com/x",
        "not a url",
        `${BASE}/blog/noel`,
      ])
    ).toEqual([`${BASE}/media/movie:a`, `${BASE}/blog/noel`])
  })

  it("splits into protocol-sized batches", () => {
    expect(chunk([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]])
    expect(chunk([], 2)).toEqual([])
  })
})

describe("window", () => {
  it("starts at the end of the last window sent", () => {
    const last = new Date(NOW.getTime() - 26 * HOUR)
    expect(windowStart({ now: NOW, lastWindowEnd: last })).toEqual(last)
  })

  it("never reaches more than a week back automatically", () => {
    const old = new Date(NOW.getTime() - 30 * 24 * HOUR)
    expect(windowStart({ now: NOW, lastWindowEnd: old })).toEqual(new Date(NOW.getTime() - 7 * 24 * HOUR))
  })

  it("looks back one day on a first run, or when the stored end is in the future", () => {
    const dayBefore = new Date(NOW.getTime() - 24 * HOUR)
    expect(windowStart({ now: NOW, lastWindowEnd: null })).toEqual(dayBefore)
    expect(windowStart({ now: NOW, lastWindowEnd: new Date(NOW.getTime() + HOUR) })).toEqual(dayBefore)
  })

  it("lets a manual catch-up choose its window, capped at 30 days", () => {
    expect(windowStart({ now: NOW, lastWindowEnd: null, sinceHours: 72 })).toEqual(new Date(NOW.getTime() - 72 * HOUR))
    expect(windowStart({ now: NOW, lastWindowEnd: null, sinceHours: 10_000 })).toEqual(
      new Date(NOW.getTime() - 720 * HOUR)
    )
  })

  const row = (n: number, at: number) => ({ url: `${BASE}/media/movie:${n}`, changedAt: new Date(at) })

  it("sends everything under the cap and ends the window now", () => {
    const rows = [row(1, 1000), row(2, 2000)]
    expect(takeWindow(rows, 3, NOW)).toEqual({
      urls: rows.map((r) => r.url),
      windowEnd: NOW,
      capped: false,
      skippedTies: false,
    })
  })

  it("over the cap, stops before the first row left out so the next run starts there", () => {
    // max 3, so 4 rows fetched; rows 3 and 4 share a timestamp (one bulk update).
    const rows = [row(1, 1000), row(2, 2000), row(3, 3000), row(4, 3000)]
    const taken = takeWindow(rows, 3, NOW)
    expect(taken.urls).toEqual([rows[0].url, rows[1].url])
    expect(taken.windowEnd).toEqual(new Date(2999))
    expect(taken.capped).toBe(true)
    expect(taken.skippedTies).toBe(false)
  })

  it("over the cap with one shared timestamp, sends the first batch and says the rest was skipped", () => {
    const rows = [row(1, 5000), row(2, 5000), row(3, 5000)]
    const taken = takeWindow(rows, 2, NOW)
    expect(taken.urls).toEqual([rows[0].url, rows[1].url])
    expect(taken.windowEnd).toEqual(new Date(5000))
    expect(taken.skippedTies).toBe(true)
  })
})

describe("engine answers", () => {
  it("reads 200 and 202 as accepted, and names the refusals", () => {
    expect(classifyIndexNowStatus(200)).toBe("accepted")
    expect(classifyIndexNowStatus(202)).toBe("accepted")
    expect(classifyIndexNowStatus(403)).toBe("rejected-key")
    expect(classifyIndexNowStatus(422)).toBe("rejected-urls")
    expect(classifyIndexNowStatus(400)).toBe("rejected-urls")
    expect(classifyIndexNowStatus(429)).toBe("rate-limited")
    expect(classifyIndexNowStatus(503)).toBe("failed")
  })

  it("is green when nothing was refused, partial when some batches were, red when all were", () => {
    const ok = { urls: 3, status: 200, outcome: "accepted" as const }
    const ko = { urls: 3, status: 403, outcome: "rejected-key" as const }
    expect(indexNowRunStatus([])).toBe("success")
    expect(indexNowRunStatus([ok, ok])).toBe("success")
    expect(indexNowRunStatus([ok, ko])).toBe("partial")
    expect(indexNowRunStatus([ko])).toBe("error")
  })

  it("summarises in plain French", () => {
    expect(indexNowSummary({ fiches: 0, articles: 0, batches: [], capped: false, sent: true })).toBe(
      "Aucune page modifiée depuis le dernier envoi."
    )
    expect(
      indexNowSummary({ fiches: 12, articles: 1, batches: [{ urls: 14, status: 202, outcome: "accepted" }], capped: false, sent: true })
    ).toBe("12 fiches et 1 article signalés aux moteurs IndexNow.")
    expect(
      indexNowSummary({ fiches: 2, articles: 0, batches: [], capped: false, sent: false, disabledReason: "INDEXNOW=off" })
    ).toBe("Envoi désactivé (INDEXNOW=off) : 2 fiches et 0 article auraient été signalés.")
    expect(
      indexNowSummary({ fiches: 2, articles: 0, batches: [{ urls: 2, status: 403, outcome: "rejected-key" }], capped: false, sent: true })
    ).toContain("clé refusée")
  })
})

describe("daily run", () => {
  const fiche = (id: string, type: string, at: Date) => ({ id, type, contentUpdatedAt: at })
  let fetchImpl: ReturnType<typeof vi.fn>

  beforeEach(() => {
    vi.resetAllMocks()
    vi.stubEnv("VERCEL_ENV", "production")
    vi.stubEnv("INDEXNOW", "")
    fetchImpl = vi.fn().mockResolvedValue(new Response(null, { status: 202 }))
    db.cronLog.findMany.mockResolvedValue([
      { details: { sent: false } }, // a disabled run: no windowEnd, ignored
      { details: { windowEnd: new Date(NOW.getTime() - 24 * HOUR).toISOString() } },
    ])
    db.mediaItem.findMany.mockResolvedValue([
      fiche("a1", "MOVIE", new Date(NOW.getTime() - 3 * HOUR)),
      fiche("b2", "GAME", new Date(NOW.getTime() - 2 * HOUR)),
    ])
    sanityFetch.mockResolvedValue([{ slug: "jeux-video-noel-selon-age" }])
  })

  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it("sends the changed fiches, the article and the blog listing in one request, from the stored cursor", async () => {
    const result = await runIndexNow({ now: NOW, fetchImpl: fetchImpl as unknown as typeof fetch })

    expect(db.mediaItem.findMany).toHaveBeenCalledTimes(1)
    const where = db.mediaItem.findMany.mock.calls[0][0].where
    expect(where.contentUpdatedAt).toEqual({ gt: new Date(NOW.getTime() - 24 * HOUR), lte: NOW })
    expect(where.type).toEqual({ in: ["MOVIE", "TV", "GAME"] })
    expect(db.mediaItem.findMany.mock.calls[0][0].take).toBe(INDEXNOW_MAX_URLS + 1)

    expect(fetchImpl).toHaveBeenCalledTimes(1)
    const [endpoint, init] = fetchImpl.mock.calls[0]
    expect(endpoint).toBe("https://api.indexnow.org/indexnow")
    expect(JSON.parse(init.body)).toEqual({
      host: "totemavise.com",
      key: INDEXNOW_KEY,
      keyLocation: `${BASE}/${INDEXNOW_KEY}.txt`,
      urlList: [
        `${BASE}/media/movie:a1`,
        `${BASE}/media/game:b2`,
        `${BASE}/blog/jeux-video-noel-selon-age`,
        `${BASE}/blog`,
      ],
    })
    expect(result.status).toBe("success")
    expect(result.windowEnd).toBe(NOW.toISOString())
    expect(result.fiches).toBe(2)
    expect(result.articles).toBe(1)
  })

  it("sends nothing and moves no cursor outside production", async () => {
    vi.stubEnv("VERCEL_ENV", "preview")
    const result = await runIndexNow({ now: NOW, fetchImpl: fetchImpl as unknown as typeof fetch })
    expect(fetchImpl).not.toHaveBeenCalled()
    expect(result.sent).toBe(false)
    expect(result.windowEnd).toBeNull()
    expect(result.summary).toContain("hors production")
  })

  it("obeys the kill switch and the dry run", async () => {
    vi.stubEnv("INDEXNOW", "off")
    const off = await runIndexNow({ now: NOW, fetchImpl: fetchImpl as unknown as typeof fetch })
    vi.stubEnv("INDEXNOW", "")
    const dry = await runIndexNow({ now: NOW, dryRun: true, fetchImpl: fetchImpl as unknown as typeof fetch })
    expect(fetchImpl).not.toHaveBeenCalled()
    expect(off.summary).toContain("INDEXNOW=off")
    expect(dry.urls).toHaveLength(4)
    expect(dry.windowEnd).toBeNull()
  })

  it("keeps the cursor when the engines refuse the key", async () => {
    fetchImpl.mockResolvedValue(new Response(null, { status: 403 }))
    const result = await runIndexNow({ now: NOW, fetchImpl: fetchImpl as unknown as typeof fetch })
    expect(result.status).toBe("error")
    expect(result.windowEnd).toBeNull()
    expect(result.summary).toContain("clé refusée")
  })

  it("still sends the fiches when the blog is down, but keeps the cursor for the articles", async () => {
    sanityFetch.mockRejectedValue(new Error("down"))
    const result = await runIndexNow({ now: NOW, fetchImpl: fetchImpl as unknown as typeof fetch })
    expect(fetchImpl).toHaveBeenCalledTimes(1)
    expect(JSON.parse(fetchImpl.mock.calls[0][1].body).urlList).toHaveLength(2)
    expect(result.status).toBe("partial")
    expect(result.windowEnd).toBeNull()
  })

  it("does not call the engines when nothing changed, and still moves the cursor", async () => {
    db.mediaItem.findMany.mockResolvedValue([])
    sanityFetch.mockResolvedValue([])
    const result = await runIndexNow({ now: NOW, fetchImpl: fetchImpl as unknown as typeof fetch })
    expect(fetchImpl).not.toHaveBeenCalled()
    expect(result.status).toBe("success")
    expect(result.windowEnd).toBe(NOW.toISOString())
    expect(result.summary).toBe("Aucune page modifiée depuis le dernier envoi.")
  })
})

describe("scheduling", () => {
  it("is a cron route and an expected daily task", () => {
    expect(CRON_JOB_ROUTES).toContainEqual({ method: "GET", path: "/api/cron/indexnow", calledBy: "cron.yml" })
    const task = EXPECTED_TASKS.find((t) => t.task === "indexnow")
    expect(task?.staleAfterHours).toBe(36)
  })

  it("runs in the supervisor's slot and on its re-dispatch, so the night's changes are sent the same morning", () => {
    const workflow = readFileSync(path.join(process.cwd(), ".github/workflows/cron.yml"), "utf8")
    const job = workflow.slice(workflow.indexOf("\n  indexnow:"))
    const condition = job.slice(0, job.indexOf("steps:"))
    expect(condition).toContain("github.event.schedule == '47 7 * * *'")
    expect(condition).toContain("github.event.inputs.task == 'indexnow'")
    expect(condition).toContain("github.event.inputs.task == 'supervisor'")
    expect(job).toContain("$SITE_URL/api/cron/indexnow")
  })
})
