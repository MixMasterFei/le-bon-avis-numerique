import { describe, expect, it, vi } from "vitest"

const h = vi.hoisted(() => ({
  findUnique: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  messageCreate: vi.fn(),
  transaction: vi.fn(async (ops: Promise<unknown>[]) => Promise.all(ops)),
}))

vi.mock("@/lib/prisma", () => ({
  prisma: {
    totemConversation: { findUnique: h.findUnique, create: h.create, update: h.update, deleteMany: vi.fn() },
    totemMessage: { create: h.messageCreate },
    $transaction: h.transaction,
  },
}))

import { getOrCreateConversation, recordUserMessage } from "../persistence"

describe("conversation retention clock", () => {
  it("a parent's message moves lastMessageAt, even if the assistant never answers", async () => {
    h.messageCreate.mockResolvedValue({ id: "m1" })
    h.update.mockResolvedValue({})
    const message = await recordUserMessage({ conversationId: "c1", content: "Bonjour" })
    expect(message).toEqual({ id: "m1" })
    expect(h.update).toHaveBeenCalledWith({
      where: { id: "c1" },
      data: { lastMessageAt: expect.any(Date) },
    })
  })

  it("an account-less thread past 12 months is never reopened, even before the nightly sweep", async () => {
    const old = new Date()
    old.setUTCMonth(old.getUTCMonth() - 13)
    h.findUnique.mockResolvedValue({ id: "old", userId: null, sessionId: "s1", lastMessageAt: old })
    h.create.mockResolvedValue({ id: "fresh" })
    const conversation = await getOrCreateConversation({ conversationId: "old", userId: null, sessionId: "s1" })
    expect(conversation).toEqual({ id: "fresh" })
  })

  it("a recent account-less thread is reopened by its own session", async () => {
    const recent = { id: "recent", userId: null, sessionId: "s1", lastMessageAt: new Date() }
    h.findUnique.mockResolvedValue(recent)
    const conversation = await getOrCreateConversation({ conversationId: "recent", userId: null, sessionId: "s1" })
    expect(conversation).toBe(recent)
  })

  it("an account's thread is never expired by the account-less rule", async () => {
    const old = new Date()
    old.setUTCMonth(old.getUTCMonth() - 30)
    const mine = { id: "mine", userId: "u1", sessionId: "x", lastMessageAt: old }
    h.findUnique.mockResolvedValue(mine)
    const conversation = await getOrCreateConversation({ conversationId: "mine", userId: "u1", sessionId: "s1" })
    expect(conversation).toBe(mine)
  })
})
