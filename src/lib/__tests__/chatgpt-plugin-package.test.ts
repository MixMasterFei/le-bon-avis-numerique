// @vitest-environment node
// Pins the ChatGPT plugin package (integrations/chatgpt/) against the
// submission limits in developers.openai.com/plugins/deploy/submission and
// against the live MCP server, so a renamed tool or a longer subtitle fails
// here instead of in the OpenAI portal.
import { existsSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"

const ROOT = join(process.cwd(), "integrations/chatgpt")
const plugin = JSON.parse(readFileSync(join(ROOT, "plugin.json"), "utf8"))
const mcp = JSON.parse(readFileSync(join(ROOT, "mcp.json"), "utf8"))
const openai = plugin.extensions["com.openai"]
const ui = openai.interface
const routeSource = readFileSync(join(process.cwd(), "src/app/api/mcp/[transport]/route.ts"), "utf8")
const toolNames = [...routeSource.matchAll(/registerTool\(\s*"([a-z_]+)"/g)].map((m) => m[1])

describe("ChatGPT plugin package", () => {
  it("respects the listing limits", () => {
    expect(plugin.name).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/)
    expect(plugin.version).toMatch(/^\d+\.\d+\.\d+$/)
    expect(ui.displayName.length).toBeLessThanOrEqual(30)
    expect(ui.displayName).not.toMatch(/\b(mcp|plugin|server)\b/i)
    expect(ui.shortDescription.length).toBeLessThanOrEqual(30)
    expect(ui.longDescription.length).toBeLessThanOrEqual(4000)
    expect(ui.developerName.length).toBeLessThanOrEqual(80)
    expect(ui.capabilities.length).toBeLessThanOrEqual(20)
    for (const capability of ui.capabilities) expect(capability.length).toBeLessThanOrEqual(120)
    expect(ui.defaultPrompt.length).toBeLessThanOrEqual(3)
    expect(new Set(ui.defaultPrompt).size).toBe(ui.defaultPrompt.length)
    for (const prompt of ui.defaultPrompt) expect(prompt.length).toBeLessThanOrEqual(128)
    expect(plugin.keywords.length).toBeLessThanOrEqual(25)
    for (const [, t] of Object.entries(openai.publication.translations) as [string, { subtitle: string; description: string }][]) {
      expect(t.subtitle.length).toBeLessThanOrEqual(30)
      expect(t.subtitle).not.toContain("\n")
      expect(t.description.length).toBeLessThanOrEqual(4000)
    }
  })

  it("never advertises pricing or a free offer (guideline 1.3)", () => {
    const texts = [ui.shortDescription, ui.longDescription, ...Object.values(openai.publication.translations).flatMap((t) => Object.values(t as object))]
    for (const text of texts) expect(String(text)).not.toMatch(/\b(free|gratuit\w*|price|prix|subscription|abonnement|trial|essai)\b/i)
  })

  it("lists the four HTTPS listing URLs and only bundled assets", () => {
    for (const key of ["websiteURL", "supportURL", "privacyPolicyURL", "termsOfServiceURL"]) {
      expect(ui[key]).toMatch(/^https:\/\/totemavise\.com(\/|$)/)
      expect(ui[key].length).toBeLessThanOrEqual(1024)
    }
    // Pages that must exist in the app (the terms page is tracked separately:
    // it is legal text and ships once Xavier has signed it off).
    for (const key of ["supportURL", "privacyPolicyURL"]) {
      const path = new URL(ui[key]).pathname.slice(1)
      expect(existsSync(join(process.cwd(), "src/app", path, "page.tsx")), path).toBe(true)
    }
    for (const key of ["logo", "composerIcon"]) {
      expect(ui[key]).toMatch(/^\.\/assets\//)
      expect(existsSync(join(ROOT, ui[key]))).toBe(true)
    }
  })

  it("has exactly five positive and three negative review cases naming real tools", () => {
    const { positive, negative } = openai.review.test_cases
    expect(positive).toHaveLength(5)
    expect(negative).toHaveLength(3)
    expect(toolNames).toEqual(["search_media", "get_age_verdict", "recommend_for_age"])
    for (const c of positive) {
      expect(c.prompt && c.description && c.expected_behavior).toBeTruthy()
      for (const tool of c.tools_triggered.split(",").map((s: string) => s.trim())) expect(toolNames).toContain(tool)
    }
    for (const c of negative) expect(c.prompt && c.description).toBeTruthy()
    // Reviewer access goes through the dashboard form, never the ZIP.
    expect(JSON.stringify(openai.review)).not.toMatch(/test_credentials|reviewer_instructions/)
  })

  it("points at the public, anonymous MCP endpoint", () => {
    const servers = Object.values(mcp.mcpServers) as { type: string; url: string; extensions: { "com.openai": { auth: { type: string } } } }[]
    expect(servers).toHaveLength(1)
    expect(servers[0].type).toBe("streamable-http")
    expect(servers[0].url).toBe("https://totemavise.com/api/mcp/mcp")
    expect(servers[0].extensions["com.openai"].auth.type).toBe("none")
  })
})
