import { beforeEach, describe, expect, it, vi } from "vitest"
import type { NextRequest } from "next/server"

const { create, update, findFirst } = vi.hoisted(() => ({
  create: vi.fn(),
  update: vi.fn(),
  findFirst: vi.fn(),
}))
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => ({ user: { id: "u1" } })) }))
vi.mock("@/lib/prisma", () => ({
  prisma: {
    familyMember: { count: vi.fn(async () => 1), findFirst, update },
    $transaction: (fn: (tx: unknown) => unknown) => fn({ familyMember: { create }, user: { update: vi.fn() } }),
  },
}))

import { POST } from "@/app/api/user/family/route"
import { PATCH } from "@/app/api/user/family/[id]/route"
import { BIRTH_MONTH_REQUIRED_MESSAGE, isBirthMonthMissing, parseBirthMonth } from "../birth-date"

const req = (body: unknown) => ({ json: async () => body }) as unknown as NextRequest
const ctx = { params: Promise.resolve({ id: "m1" }) }

beforeEach(() => {
  create.mockReset().mockImplementation(async ({ data }) => ({ id: "m1", ...data }))
  update.mockReset().mockImplementation(async ({ data }) => ({ id: "m1", ...data }))
  findFirst.mockReset().mockResolvedValue({ id: "m1", birthYear: 2011, birthMonth: null })
})

describe("birth month helpers", () => {
  it("parses 1–12 only", () => {
    expect(parseBirthMonth("5")).toBe(5)
    expect(parseBirthMonth(12)).toBe(12)
    for (const bad of ["", null, undefined, 0, 13, "abc"]) expect(parseBirthMonth(bad)).toBeNull()
  })

  it("is missing only when a year is given without a valid month", () => {
    expect(isBirthMonthMissing(2011, null)).toBe(true)
    expect(isBirthMonthMissing("2011", "")).toBe(true)
    expect(isBirthMonthMissing(2011, 5)).toBe(false)
    expect(isBirthMonthMissing(null, null)).toBe(false)
  })
})

describe("family member API", () => {
  it("refuses a new profile with a year and no month", async () => {
    const res = await POST(req({ name: "Léa", birthYear: "2015" }))
    expect(res.status).toBe(400)
    expect((await res.json()).error).toBe(BIRTH_MONTH_REQUIRED_MESSAGE)
    expect(create).not.toHaveBeenCalled()
  })

  it("creates a profile with both", async () => {
    const res = await POST(req({ name: "Léa", birthYear: "2015", birthMonth: "3" }))
    expect(res.status).toBe(201)
    expect(create.mock.calls[0][0].data).toMatchObject({ birthYear: 2015, birthMonth: 3 })
  })

  it("keeps other edits working on an older profile without a month", async () => {
    expect((await PATCH(req({ interests: ["Lego"] }), ctx)).status).toBe(200)
  })

  it("asks for the month when the birth date of that profile is edited", async () => {
    expect((await PATCH(req({ birthYear: 2012 }), ctx)).status).toBe(400)
    expect(update).not.toHaveBeenCalled()
    expect((await PATCH(req({ birthYear: 2011, birthMonth: 5 }), ctx)).status).toBe(200)
    expect((await PATCH(req({ birthMonth: 5 }), ctx)).status).toBe(200)
  })
})
