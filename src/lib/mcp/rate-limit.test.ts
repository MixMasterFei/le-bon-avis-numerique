import { describe, expect, it } from "vitest"
import {
  MCP_RATE_LIMITS,
  checkMcpRateLimit,
  createMcpRateLimitStore,
  isMcpPath,
  isMcpServerDisabled,
  mcpCallerTier,
  mcpRefusalBody,
} from "./rate-limit"

const CLAUDE = "Mozilla/5.0 (compatible; Claude-User/1.0; +Claude-User@anthropic.com)"
const OPENAI = "openai-mcp/1.0.0"
const SCRIPT = "python-requests/2.32"

function hammer(store: ReturnType<typeof createMcpRateLimitStore>, ip: string, ua: string | null, n: number, now: number) {
  let last = checkMcpRateLimit(store, ip, ua, now)
  for (let i = 1; i < n; i++) last = checkMcpRateLimit(store, ip, ua, now)
  return last
}

describe("mcpCallerTier", () => {
  it("recognises assistant connectors, case-insensitively", () => {
    expect(mcpCallerTier(CLAUDE)).toBe("assistant")
    expect(mcpCallerTier(OPENAI)).toBe("assistant")
    expect(mcpCallerTier("Mozilla/5.0 ChatGPT-User/1.0")).toBe("assistant")
    expect(mcpCallerTier("MistralAI-User/1.0")).toBe("assistant")
  })
  it("puts everything else, including no User-Agent, in the tight tier", () => {
    expect(mcpCallerTier(SCRIPT)).toBe("other")
    expect(mcpCallerTier(null)).toBe("other")
    expect(mcpCallerTier("")).toBe("other")
  })
})

describe("checkMcpRateLimit", () => {
  const now = 1_000_000

  it("lets a shared assistant address through far beyond the generic 100/min", () => {
    const store = createMcpRateLimitStore()
    expect(hammer(store, "1.1.1.1", CLAUDE, MCP_RATE_LIMITS.assistantPerIp, now)).toEqual({ allowed: true })
    const refused = checkMcpRateLimit(store, "1.1.1.1", CLAUDE, now)
    expect(refused).toMatchObject({ allowed: false, scope: "ip" })
  })

  it("keeps an unknown client to the tight per-IP limit", () => {
    const store = createMcpRateLimitStore()
    expect(hammer(store, "2.2.2.2", SCRIPT, MCP_RATE_LIMITS.otherPerIp, now)).toEqual({ allowed: true })
    expect(checkMcpRateLimit(store, "2.2.2.2", SCRIPT, now)).toMatchObject({ allowed: false, scope: "ip" })
    // Another address is unaffected.
    expect(checkMcpRateLimit(store, "3.3.3.3", SCRIPT, now)).toEqual({ allowed: true })
  })

  it("a spoofed User-Agent cannot get past the global ceiling", () => {
    const store = createMcpRateLimitStore()
    let ip = 0
    for (let i = 0; i < MCP_RATE_LIMITS.global; i++) {
      expect(checkMcpRateLimit(store, `10.0.0.${ip++ % 250}-${i}`, CLAUDE, now).allowed).toBe(true)
    }
    expect(checkMcpRateLimit(store, "9.9.9.9", CLAUDE, now)).toMatchObject({ allowed: false, scope: "global" })
  })

  it("does not count refused requests, and opens again after the window", () => {
    const store = createMcpRateLimitStore()
    hammer(store, "4.4.4.4", SCRIPT, MCP_RATE_LIMITS.otherPerIp, now)
    for (let i = 0; i < 50; i++) checkMcpRateLimit(store, "4.4.4.4", SCRIPT, now + 1000)
    expect(store.global.count).toBe(MCP_RATE_LIMITS.otherPerIp)
    const refused = checkMcpRateLimit(store, "4.4.4.4", SCRIPT, now + 30_000)
    expect(refused).toMatchObject({ allowed: false, retryAfterSeconds: 30 })
    expect(checkMcpRateLimit(store, "4.4.4.4", SCRIPT, now + MCP_RATE_LIMITS.windowMs)).toEqual({ allowed: true })
  })

  it("forgets an address once its minute is over, on a quiet instance far below the cap", () => {
    // Privacy policy § 3.6: the IP is cleared at the next request after its
    // window, not only when thousands of addresses pile up.
    const store = createMcpRateLimitStore()
    const t0 = 1_000_000
    checkMcpRateLimit(store, "5.5.5.5", SCRIPT, t0)
    checkMcpRateLimit(store, "6.6.6.6", CLAUDE, t0 + 10_000)
    expect(store.perIp.size).toBe(2)
    // An idle gap, then one unrelated request: both old windows are over.
    checkMcpRateLimit(store, "7.7.7.7", SCRIPT, t0 + 10_000 + MCP_RATE_LIMITS.windowMs)
    expect([...store.perIp.keys()]).toEqual(["other:7.7.7.7"])
  })

  it("keeps an address whose window is still open", () => {
    const store = createMcpRateLimitStore()
    const t0 = 2_000_000
    checkMcpRateLimit(store, "8.8.8.8", SCRIPT, t0)
    checkMcpRateLimit(store, "9.9.9.9", SCRIPT, t0 + 50_000)
    checkMcpRateLimit(store, "1.2.3.4", SCRIPT, t0 + MCP_RATE_LIMITS.windowMs)
    expect(store.perIp.has("other:8.8.8.8")).toBe(false)
    expect(store.perIp.has("other:9.9.9.9")).toBe(true)
  })
})

describe("paths, kill switch and refusal body", () => {
  it("matches the connector paths only", () => {
    expect(isMcpPath("/api/mcp/mcp")).toBe(true)
    expect(isMcpPath("/api/mcp/sse")).toBe(true)
    expect(isMcpPath("/api/mcp")).toBe(true)
    expect(isMcpPath("/api/mcpx")).toBe(false)
    expect(isMcpPath("/api/media")).toBe(false)
  })

  it("MCP_SERVER=off or 0 disables the server; anything else keeps it on", () => {
    expect(isMcpServerDisabled("off")).toBe(true)
    expect(isMcpServerDisabled(" OFF ")).toBe(true)
    expect(isMcpServerDisabled("0")).toBe(true)
    expect(isMcpServerDisabled(undefined)).toBe(false)
    expect(isMcpServerDisabled("on")).toBe(false)
  })

  it("answers a JSON-RPC error the assistant can relay, in French, naming no provider", () => {
    const body = JSON.parse(mcpRefusalBody("rate", 42))
    expect(body).toMatchObject({ jsonrpc: "2.0", id: null, error: { code: -32000 } })
    expect(body.error.message).toContain("42 secondes")
    const off = JSON.parse(mcpRefusalBody("disabled"))
    expect(off.error.message).toContain("totemavise.com")
    expect(mcpRefusalBody("rate", 1) + mcpRefusalBody("disabled")).not.toMatch(/claude|openai|anthropic|chatgpt|mistral/i)
  })
})
