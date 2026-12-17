// @vitest-environment node
import { afterEach, describe, expect, it } from "vitest"
import { GET, challengeResponse } from "@/app/.well-known/openai-apps-challenge/route"

describe("ChatGPT domain verification challenge", () => {
  afterEach(() => {
    delete process.env.OPENAI_APPS_CHALLENGE
  })

  it("answers 404 while no token is configured", async () => {
    expect(GET().status).toBe(404)
    expect(challengeResponse("   ").status).toBe(404)
  })

  it("returns exactly the token, as plain text", async () => {
    process.env.OPENAI_APPS_CHALLENGE = "  tok_abc123\n"
    const response = GET()
    expect(response.status).toBe(200)
    expect(response.headers.get("content-type")).toMatch(/^text\/plain/)
    expect(await response.text()).toBe("tok_abc123")
  })
})
