import { describe, expect, it, vi } from "vitest"

vi.mock("@/lib/prisma", () => ({ prisma: {} }))

import { runRetentionSweep, type RetentionCategory } from "../retention-sweep"
import { anonymousConversationCutoff } from "../totem/persistence"

const NOW = new Date("2026-12-13T04:11:00Z")

function deleters(overrides: Partial<Record<RetentionCategory, (now: Date) => Promise<number>>> = {}) {
  return {
    anonConversations: vi.fn(async () => 2),
    nlSearchQueries: vi.fn(async () => 31),
    expiredSharedBoards: vi.fn(async () => 1),
    ...overrides,
  }
}

describe("runRetentionSweep", () => {
  it("runs every category with the same clock and reports the counts", async () => {
    const d = deleters()
    const result = await runRetentionSweep(NOW, d)
    expect(result.status).toBe("success")
    expect(result.deleted).toEqual({ anonConversations: 2, nlSearchQueries: 31, expiredSharedBoards: 1 })
    for (const fn of Object.values(d)) expect(fn).toHaveBeenCalledWith(NOW)
    expect(result.summary).toBe(
      "Supprimé : 2 conversation(s) sans compte, 31 recherche(s), 1 tableau(x) partagé(s) expiré(s).",
    )
  })

  it("a second run the same night deletes nothing and stays green", async () => {
    const result = await runRetentionSweep(NOW, deleters({
      anonConversations: async () => 0,
      nlSearchQueries: async () => 0,
      expiredSharedBoards: async () => 0,
    }))
    expect(result.status).toBe("success")
    expect(Object.values(result.deleted)).toEqual([0, 0, 0])
  })

  it("a database failure is an error, and never stops the other categories", async () => {
    const d = deleters({ nlSearchQueries: async () => { throw new Error("connection reset") } })
    const result = await runRetentionSweep(NOW, d)
    expect(result.status).toBe("error")
    expect(result.failed).toEqual(["nlSearchQueries"])
    expect(d.anonConversations).toHaveBeenCalled()
    expect(d.expiredSharedBoards).toHaveBeenCalled()
    expect(result.summary).toMatch(/^Échec : recherche\(s\)\./)
  })
})

describe("anonymousConversationCutoff", () => {
  it("is exactly 12 months back, leap day included", () => {
    expect(anonymousConversationCutoff(new Date("2026-12-13T04:11:00Z")).toISOString()).toBe(
      "2025-12-13T04:11:00.000Z",
    )
    // 29 Feb 2028 has no twin in 2027: the cutoff lands on 1 March, so a
    // message of 28 Feb 2027 is past it and one of 1 March 2027 is not.
    const cutoff = anonymousConversationCutoff(new Date("2028-02-29T12:00:00Z"))
    expect(cutoff.toISOString()).toBe("2027-03-01T12:00:00.000Z")
  })
})
