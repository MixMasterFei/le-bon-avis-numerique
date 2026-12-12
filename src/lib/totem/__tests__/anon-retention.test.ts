import { describe, expect, it, vi } from "vitest"

const { deleteMany } = vi.hoisted(() => ({ deleteMany: vi.fn() }))
vi.mock("@/lib/prisma", () => ({ prisma: { totemConversation: { deleteMany } } }))

import {
  ANON_CONVERSATION_RETENTION_MONTHS,
  anonymousConversationCutoff,
  pruneAnonymousConversations,
} from "../persistence"

describe("account-less Totem conversations: 12-month retention", () => {

  it("matches the privacy policy: 12 months after the last message", () => {
    expect(ANON_CONVERSATION_RETENTION_MONTHS).toBe(12)
    expect(anonymousConversationCutoff(new Date("2026-12-12T10:00:00Z")).toISOString()).toBe("2025-12-12T10:00:00.000Z")
  })

  it("deletes only account-less conversations older than the cutoff", async () => {
    deleteMany.mockResolvedValue({ count: 3 })
    const n = await pruneAnonymousConversations(new Date("2026-12-12T10:00:00Z"))
    expect(n).toBe(3)
    expect(deleteMany).toHaveBeenCalledWith({
      where: { userId: null, lastMessageAt: { lt: new Date("2025-12-12T10:00:00Z") } },
    })
  })

  it("never throws", async () => {
    deleteMany.mockImplementation(async () => {
      throw new Error("db down")
    })
    const deleted = await pruneAnonymousConversations()
    expect(deleted).toBe(0)
  })
})
