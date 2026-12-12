/**
 * Rate limit of the public MCP connector (`/api/mcp/*`), applied by the
 * middleware instead of the generic 100/min-per-IP « api » bucket.
 *
 * Why its own rule: once the connector is listed in an assistant's directory,
 * every user of that assistant reaches us from a handful of shared egress
 * addresses. A per-IP limit sized for one browser would refuse real families
 * as soon as a few of them ask at the same minute. So:
 *
 *   1. per IP, two tiers chosen from the User-Agent:
 *        assistant  a known assistant connector (Claude-User, ChatGPT-User,
 *                   openai-mcp, MistralAI-User…) — shared egress, generous
 *        other      anything else (a script, an unknown client) — tight
 *   2. a GLOBAL ceiling across all callers — the real protection of the
 *      database, which a spoofed User-Agent cannot get around.
 *
 * Both are fixed one-minute windows, in memory, per server instance (same
 * model as the rest of the middleware: no shared store). With several Vercel
 * instances the effective ceiling is a multiple of these numbers; that is
 * acceptable for a coarse brake, and the kill switch below is the hard stop.
 *
 * One tool call over streamable HTTP is 1–3 HTTP requests (initialize,
 * notification, tools/call), all counted.
 *
 * Kill switch: MCP_SERVER="off" (or "0") answers 503 to every request, for
 * an emergency (cost, abuse, a wrong answer being repeated) without a deploy.
 */

export const MCP_RATE_LIMITS = {
  /** Per IP and minute for a recognised assistant connector. */
  assistantPerIp: 240,
  /** Per IP and minute for any other client. */
  otherPerIp: 60,
  /** All callers together, per minute and server instance. */
  global: 600,
  windowMs: 60_000,
} as const

export type McpCallerTier = "assistant" | "other"

// Lower-cased substrings of the User-Agents assistant connectors send when
// they call a remote MCP server on a user's behalf.
const ASSISTANT_UA_TOKENS = [
  "claude-user",
  "chatgpt-user",
  "openai-mcp",
  "mistralai-user",
  "perplexity-user",
] as const

export function mcpCallerTier(userAgent: string | null | undefined): McpCallerTier {
  if (!userAgent) return "other"
  const ua = userAgent.toLowerCase()
  return ASSISTANT_UA_TOKENS.some((token) => ua.includes(token)) ? "assistant" : "other"
}

export function isMcpPath(pathname: string): boolean {
  return pathname === "/api/mcp" || pathname.startsWith("/api/mcp/")
}

export function isMcpServerDisabled(env: string | undefined = process.env.MCP_SERVER): boolean {
  const value = env?.trim().toLowerCase()
  return value === "off" || value === "0"
}

interface Window {
  count: number
  resetAt: number
}

export interface McpRateLimitStore {
  perIp: Map<string, Window>
  global: Window
  /** Last time expired per-IP entries were cleared. */
  lastSweepAt: number
}

export function createMcpRateLimitStore(): McpRateLimitStore {
  return { perIp: new Map(), global: { count: 0, resetAt: 0 }, lastSweepAt: 0 }
}

export type McpRateLimitResult =
  | { allowed: true }
  | { allowed: false; scope: "ip" | "global"; retryAfterSeconds: number }

const MAX_TRACKED_IPS = 5_000

/**
 * Counts the request and says whether it may go through. A refused request
 * is not counted, so a client that keeps retrying does not extend its own
 * penalty. The global window is checked first: when the whole server is
 * saturated, nobody gets in, whatever their own count.
 */
export function checkMcpRateLimit(
  store: McpRateLimitStore,
  ip: string,
  userAgent: string | null | undefined,
  now: number = Date.now(),
): McpRateLimitResult {
  const { windowMs, global: globalMax } = MCP_RATE_LIMITS

  if (store.global.resetAt <= now) store.global = { count: 0, resetAt: now + windowMs }
  if (store.global.count >= globalMax) {
    return { allowed: false, scope: "global", retryAfterSeconds: secondsUntil(store.global.resetAt, now) }
  }

  // Privacy policy § 3.6: an IP is kept only while its one-minute window is
  // open. Expired entries are cleared at the first request once a window has
  // passed (at most one pass per minute, so the cost stays flat), and right
  // away if the map grows past the cap. Nothing here is ever persisted; an
  // idle instance keeps nothing past its own shutdown.
  if (now - store.lastSweepAt >= windowMs || store.perIp.size > MAX_TRACKED_IPS) {
    for (const [key, w] of store.perIp) if (w.resetAt <= now) store.perIp.delete(key)
    store.lastSweepAt = now
  }
  const tier = mcpCallerTier(userAgent)
  const perIpMax = tier === "assistant" ? MCP_RATE_LIMITS.assistantPerIp : MCP_RATE_LIMITS.otherPerIp
  const key = `${tier}:${ip}`
  let w = store.perIp.get(key)
  if (!w || w.resetAt <= now) {
    w = { count: 0, resetAt: now + windowMs }
    store.perIp.set(key, w)
  }
  if (w.count >= perIpMax) {
    return { allowed: false, scope: "ip", retryAfterSeconds: secondsUntil(w.resetAt, now) }
  }

  w.count++
  store.global.count++
  return { allowed: true }
}

function secondsUntil(resetAt: number, now: number): number {
  return Math.max(1, Math.ceil((resetAt - now) / 1000))
}

/**
 * JSON-RPC error body: MCP clients surface `error.message` to the assistant,
 * which can then tell the parent to retry — a bare 429 page says nothing.
 */
export function mcpRefusalBody(reason: "rate" | "disabled", retryAfterSeconds?: number): string {
  const message =
    reason === "disabled"
      ? "Le service Totem Avisé pour les assistants est momentanément indisponible. Les fiches restent consultables sur totemavise.com."
      : `Totem Avisé reçoit beaucoup de demandes en ce moment. Réessayez dans ${retryAfterSeconds ?? 60} secondes.`
  return JSON.stringify({ jsonrpc: "2.0", error: { code: -32000, message }, id: null })
}
