import { NextResponse } from "next/server"
import { getClientIpFromHeaders } from "@/lib/client-ip"
import { parseCataloguePage } from "@/lib/pagination"
import { checkAuthRateLimit } from "@/lib/auth-rate-limit"
import type { NextFetchEvent, NextRequest } from "next/server"
import {
  detectAiBot,
  detectAiReferrer,
  classifyAiSurface,
  summarizeUserAgent,
  AGENT_SAMPLE_RATE,
} from "@/lib/ai-bots"
import { isPrivatePath, isAiFacingEndpoint } from "@/lib/private-paths"
import { resolveMergedMediaPath } from "@/lib/merged-media"
import { encodedFicheRedirectPath } from "@/lib/media-route"
import { isCronJobRequest } from "@/lib/cron-credential"
import { isGuideReleased } from "@/lib/game-guide-flag"
import {
  checkMcpRateLimit,
  createMcpRateLimitStore,
  isMcpPath,
  isMcpServerDisabled,
  mcpRefusalBody,
} from "@/lib/mcp/rate-limit"

// Security headers applied to all responses
function applySecurityHeaders(response: NextResponse): NextResponse {
  response.headers.set("X-Frame-Options", "DENY")
  response.headers.set("X-Content-Type-Options", "nosniff")
  response.headers.set("Referrer-Policy", "strict-origin-when-cross-origin")
  response.headers.set("X-XSS-Protection", "1; mode=block")
  // geolocation=(self) — same-origin only. Required for the Météo
  // widget's "Activer la localisation" prompt on /apercudecouverte-v3.
  // camera and microphone stay fully denied (no feature uses them).
  response.headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=(self)")
  response.headers.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains")
  return response
}

// Routes that require authentication
const protectedRoutes = ["/profil", "/mes-avis", "/ma-liste", "/mes-favoris"]

// Routes that require admin role (both UI and API)
const adminRoutes = ["/admin", "/api/admin"]
// Espace de pilotage en lecture seule (/steph). Ouvert à ADMIN *et* MODERATOR
// pour qu'un compte sans droits d'écriture puisse le consulter : la page ne
// déclenche aucune action, elle n'affiche que des chiffres. /admin, lui, reste
// strictement ADMIN.
const staffRoutes = ["/steph"]
// Note: /studio is NOT protected here — Sanity Studio has its own auth (Sanity accounts)

// API routes with their rate limit types.
// Auth-bucket routes (5/min) cover anything an attacker can abuse for
// email enumeration, token brute-forcing, or transactional-email spam:
// signin (callback), signup (register), password reset request +
// completion, email-verification resend, and email-verification token
// confirmation. Any new auth endpoint should land here, not in the
// generic 100/min "api" fallback.
const rateLimitedRoutes: Record<string, string> = {
  "/api/auth/register": "auth",
  "/api/auth/callback": "auth",
  "/api/auth/forgot-password": "auth",
  "/api/auth/reset-password": "auth",
  "/api/auth/resend-verification": "auth",
  "/api/auth/verify-email": "auth",
  "/api/movies/search": "search",
  "/api/tv/search": "search",
  "/api/games/search": "search",
  "/api/movies": "api",
  "/api/tv": "api",
  "/api/games": "api",
  "/api/media": "api",
  // Totem chat is the only endpoint here that fans out to a paid LLM call —
  // give it a tight per-IP bucket instead of the generic 100/min fallback.
  // Coarse flood defense only; the real throttles (5/h anon, 30/h auth,
  // daily caps) live in the route via src/lib/totem/{rate-limit,daily-cap}.
  "/api/totem/chat": "totem",
}

// Rate limit configuration
const RATE_LIMITS: Record<string, { maxRequests: number; windowMs: number }> = {
  auth: { maxRequests: 5, windowMs: 60000 },
  search: { maxRequests: 30, windowMs: 60000 },
  api: { maxRequests: 100, windowMs: 60000 },
  admin: { maxRequests: 50, windowMs: 60000 },
  totem: { maxRequests: 20, windowMs: 60000 },
}

// The public MCP connector has its own limiter (per-IP tiers by User-Agent +
// a global ceiling + the MCP_SERVER kill switch): src/lib/mcp/rate-limit.ts.
const mcpRateLimitStore = createMcpRateLimitStore()

// In-memory rate limiting (per-instance only).
const rateLimitStore = new Map<
  string,
  { count: number; resetTime: number }
>()

// E2E suites drive every request from a single localhost IP, so the whole
// run shares one bucket — the per-test sign-ins alone (auth: 5/min) and the
// seed calls quickly trip the limiter and fail unrelated specs. ALLOW_TEST_SEED
// is only ever set in the isolated CI test environment (it also gates the
// dev-only seed route), so it doubles as a safe "skip rate limiting here"
// signal. It is NEVER set on public production.
const RATE_LIMIT_DISABLED = process.env.ALLOW_TEST_SEED === "true" &&
  !process.env.VERCEL_ENV &&
  (process.env.NODE_ENV === "test" || process.env.CI === "true")

export async function middleware(request: NextRequest, event: NextFetchEvent) {
  const { pathname, searchParams, host } = request.nextUrl

  // ===== SEO: www → apex 301 =====
  // Canonical domain is totemavise.com (no www). Permanent redirect ensures
  // search engines consolidate link equity and don't index the www variant.
  if (host.startsWith("www.")) {
    const url = request.nextUrl.clone()
    url.host = host.replace(/^www\./, "")
    return NextResponse.redirect(url, { status: 301 })
  }

  // ===== SEO: Pagination normalization for catalogue pages =====
  // - page=1 → 301 to clean URL (avoid duplicate content)
  // - invalid syntax/offset overflow → 404; pages validate their actual totals
  const catalogueRoutes = ["/films", "/series", "/jeux"]
  if (catalogueRoutes.includes(pathname)) {
    const rawPage = searchParams.get("page")
    if (rawPage !== null) {
      const parsedPage = parseCataloguePage(rawPage)
      if (parsedPage === null) {
        return plainNotFound()
      }

      // page=1 → 301 redirect to clean URL
      if (parsedPage === 1) {
        const url = request.nextUrl.clone()
        url.searchParams.delete("page")
        return NextResponse.redirect(url, { status: 301 })
      }
    }
  }

  // ===== SEO: merged fiches → 301 to the survivor =====
  // A duplicate fiche that was folded into another (src/lib/merged-media.ts)
  // keeps its indexed URL alive instead of 404-ing.
  const mergedPath = resolveMergedMediaPath(pathname)
  if (mergedPath) {
    const url = request.nextUrl.clone()
    url.pathname = mergedPath
    return NextResponse.redirect(url, { status: 301 })
  }

  // ===== SEO: percent-encoded fiche URLs → 308 to the literal colon =====
  // `/media/movie%3A<id>` rendered the fiche with a 200 (the page decodes its
  // param, so its own canonical check passes), and Google counted it as a
  // second page. Any case of `%3a`, any known type, subpaths and the query
  // string kept. The target holds a literal `:`, which this pattern never
  // matches again — no loop. Merged fiches were already sent to their
  // survivor just above, in one hop.
  const encodedFiche = encodedFicheRedirectPath(pathname)
  if (encodedFiche) {
    const url = request.nextUrl.clone()
    url.pathname = encodedFiche
    return NextResponse.redirect(url, { status: 308 })
  }

  // ===== SEO: Media route prefix normalization =====
  // Unprefixed /media/{uuid} must 301 to /media/{type}:{uuid} for canonical URL.
  // Next.js permanentRedirect() returns 308, not 301, so we handle it via rewrite.
  // 
  // IMPORTANT: We use rewrite (not fetch) to avoid Vercel Deployment Protection.
  // A fetch() to the same deployment requires auth cookies that Googlebot won't have.
  // Rewrite stays in-process and the Route Handler returns the 301 directly.
  //
  // Pattern: /media/{uuid} where uuid is a valid UUID v4 (no colon = no type prefix)
  const mediaMatch = pathname.match(/^\/media\/([^/:]+)$/)
  if (mediaMatch) {
    const rawId = mediaMatch[1]
    // UUID v4 pattern (case-insensitive)
    const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
    if (UUID_REGEX.test(rawId)) {
      // Rewrite to internal Route Handler that does DB lookup and returns 301
      const url = request.nextUrl.clone()
      url.pathname = `/api/internal/media-canonical/${rawId}`
      return NextResponse.rewrite(url)
    }
  }

  // AI-visibility telemetry: log AI crawlers (GPTBot, ClaudeBot, Perplexity…)
  // and AI-assistant referrals (chatgpt.com, perplexity.ai…). Middleware is
  // the only place that sees EVERY hit (including ISR-cached responses that
  // never run the route handler), and bots don't execute JS so Plausible is
  // blind to them. Fire-and-forget: adds zero latency, can never block.
  if (request.method === "GET" && !pathname.startsWith("/api/")) {
    try {
      const userAgent = request.headers.get("user-agent")
      const known =
        detectAiBot(userAgent) ?? detectAiReferrer(request.headers.get("referer"))

      // Agent non reconnu : on en échantillonne un sur AGENT_SAMPLE_RATE, sous
      // le jeton résumé, avec kind "sample". Les listes fermées ne voyaient que
      // 0,5 % du trafic ; ces lignes-là nomment les 99,5 % restants. Le `count`
      // stocké est un échantillon : multiplier par AGENT_SAMPLE_RATE pour
      // estimer le volume réel.
      const hit =
        known ??
        (Math.random() < 1 / AGENT_SAMPLE_RATE
          ? { kind: "sample" as const, bot: summarizeUserAgent(userAgent) }
          : null)

      if (hit && process.env.CRON_SECRET) {
        event.waitUntil(
          fetch(new URL("/api/track/ai-bot", request.url), {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "x-track-secret": process.env.CRON_SECRET,
            },
            body: JSON.stringify({
              bot: hit.bot,
              kind: hit.kind,
              surface: classifyAiSurface(pathname),
              path: pathname,
            }),
          }).catch(() => {}),
        )
      }
    } catch {
      // Telemetry must never affect the request.
    }
  }

  // ===== Enforce robots.txt on crawlers that ignore it =====
  // robots.txt already tells every crawler group to stay out of PRIVATE_PATHS,
  // but compliance is voluntary and some crawlers simply don't. Meta-ExternalAgent
  // alone fetched /coin-famille 126 912 times over 5 days in Aug 2026 — and
  // /coin-famille is `force-dynamic` (session + family members + smart-filter
  // passes), so every one of those hits was an uncacheable serverless render
  // plus Prisma round-trips on a pooler capped at 1 connection. That is what
  // drove the Vercel "Edge Requests traffic spike" / usage-anomaly alerts, the
  // Pro-credit burn, and the connection-pool timeouts on /media/[id].
  //
  // Answering 403 here costs one middleware invocation and stops the render and
  // the DB work. This only enforces what robots.txt already advertises — it is
  // not a new policy, so the "allow AI bots to index the catalog" strategy in
  // robots.ts is untouched: public surfaces stay fully crawlable.
  //
  // Deliberately placed AFTER the telemetry block above so blocked crawlers are
  // still recorded in ai_bot_hits and the cost avoided stays measurable.
  if (
    isPrivatePath(pathname) &&
    !isAiFacingEndpoint(pathname) &&
    detectAiBot(request.headers.get("user-agent"))
  ) {
    return applySecurityHeaders(
      new NextResponse(null, {
        status: 403,
        headers: { "X-Robots-Tag": "noindex, nofollow" },
      }),
    )
  }

  // MCP connector: kill switch, then its own limiter (assistants arrive from a
  // few shared addresses, so the generic per-IP bucket below would refuse real
  // users). Never falls through to the generic bucket.
  if (isMcpPath(pathname)) {
    const mcpHeaders = { "Content-Type": "application/json", "Cache-Control": "no-store" }
    if (isMcpServerDisabled()) {
      return applySecurityHeaders(new NextResponse(mcpRefusalBody("disabled"), {
        status: 503,
        headers: { ...mcpHeaders, "Retry-After": "3600" },
      }))
    }
    if (!RATE_LIMIT_DISABLED) {
      const mcpLimit = checkMcpRateLimit(
        mcpRateLimitStore,
        getClientIpFromHeaders(request.headers),
        request.headers.get("user-agent"),
      )
      if (!mcpLimit.allowed) {
        return applySecurityHeaders(new NextResponse(mcpRefusalBody("rate", mcpLimit.retryAfterSeconds), {
          status: 429,
          headers: {
            ...mcpHeaders,
            "Retry-After": String(mcpLimit.retryAfterSeconds),
            "X-RateLimit-Scope": mcpLimit.scope,
          },
        }))
      }
    }
  }

  // Apply rate limiting for API routes
  if (pathname.startsWith("/api/") && !isMcpPath(pathname) && !RATE_LIMIT_DISABLED) {
    const clientIp = getClientIpFromHeaders(request.headers)
    const limitType = getRateLimitType(pathname)

    const rateLimitResult = limitType === "auth"
      ? await checkAuthRateLimit(clientIp)
      : await checkRateLimit(clientIp, limitType)

    if ("unavailable" in rateLimitResult && rateLimitResult.unavailable) {
      return applySecurityHeaders(NextResponse.json(
        { error: "Authentification temporairement indisponible. Veuillez réessayer." },
        { status: 503, headers: { "Retry-After": "60", "Cache-Control": "no-store" } },
      ))
    }

    if (!rateLimitResult.allowed) {
      return applySecurityHeaders(new NextResponse(
        JSON.stringify({
          error: "Trop de requetes. Veuillez reessayer plus tard.",
          retryAfter: Math.ceil(rateLimitResult.resetIn / 1000),
        }),
        {
          status: 429,
          headers: {
            "Content-Type": "application/json",
            "X-RateLimit-Remaining": "0",
            "X-RateLimit-Reset": Math.ceil(
              rateLimitResult.resetIn / 1000
            ).toString(),
            "Retry-After": Math.ceil(rateLimitResult.resetIn / 1000).toString(),
          },
        }
      ))
    }
  }

  // Check admin routes
  if (adminRoutes.some((route) => pathname.startsWith(route))) {
    // The automation credential (Bearer CRON_SECRET) opens only the job
    // endpoints the schedulers call — CRON_JOB_ROUTES in cron-credential.ts.
    // Every other admin page or API (Totem transcripts, accounts, dashboard…)
    // needs an ADMIN session, whatever the request's Authorization header.
    const isCronAuth = isCronJobRequest(request)

    // Development-only bypass - NEVER works in production
    const isDev = process.env.NODE_ENV === "development"
    const bypassAuth = isDev && process.env.ADMIN_BYPASS_AUTH === "true"

    if (!isCronAuth && !bypassAuth) {
      const { auth } = await import("@/lib/auth")
      const session = await auth()

      if (!session?.user) {
        // API routes get JSON response, UI routes get redirected
        if (pathname.startsWith("/api/")) {
          return applySecurityHeaders(new NextResponse(
            JSON.stringify({ error: "Authentification requise" }),
            { status: 401, headers: { "Content-Type": "application/json" } }
          ))
        }
        const url = new URL("/connexion", request.url)
        url.searchParams.set("callbackUrl", pathname)
        return NextResponse.redirect(url)
      }

      if (session.user.role !== "ADMIN") {
        return applySecurityHeaders(new NextResponse(
          JSON.stringify({ error: "Acces non autorise" }),
          {
            status: 403,
            headers: { "Content-Type": "application/json" },
          }
        ))
      }
    }
  }

  // Parents' guides (/jeux/guide/<key>) not released yet (GAME_GUIDES_PUBLIC
  // off, or no human review recorded for that guide): a real 404 for everyone
  // but admins. The page's own notFound() came too late —
  // /jeux/loading.tsx opens a Suspense boundary, the response is already
  // streaming with 200 when the gate runs, so visitors and crawlers got an
  // empty « 200 » shell (a soft 404). The page keeps its own check as a
  // second line of defence.
  if (pathname.startsWith("/jeux/guide/") && !isGuideReleased(pathname.slice("/jeux/guide/".length).split("/")[0])) {
    const { auth } = await import("@/lib/auth")
    const session = await auth()
    if (session?.user?.role !== "ADMIN") {
      return applySecurityHeaders(plainNotFound())
    }
  }

  // Check staff routes (/steph) — ADMIN or MODERATOR, read-only surface
  if (staffRoutes.some((route) => pathname.startsWith(route))) {
    const { auth } = await import("@/lib/auth")
    const session = await auth()

    if (!session?.user) {
      const url = new URL("/connexion", request.url)
      url.searchParams.set("callbackUrl", pathname)
      return NextResponse.redirect(url)
    }

    const role = session.user.role
    if (role !== "ADMIN" && role !== "MODERATOR") {
      return applySecurityHeaders(
        new NextResponse(JSON.stringify({ error: "Acces non autorise" }), {
          status: 403,
          headers: { "Content-Type": "application/json" },
        })
      )
    }
  }

  // Check protected routes
  if (protectedRoutes.some((route) => pathname.startsWith(route))) {
    const { auth } = await import("@/lib/auth")
    const session = await auth()

    if (!session?.user) {
      const url = new URL("/connexion", request.url)
      url.searchParams.set("callbackUrl", pathname)
      return NextResponse.redirect(url)
    }
  }

  // Onboarding redirect — force new users to complete onboarding
  // Skip for: API routes, auth routes, onboarding page itself, static files
  // A media fiche carrying ?fit=1 is the intentional quick family-fit funnel:
  // OAuth returns there, the user creates one minimal member inline, then that
  // flow marks onboarding complete. Keep every other page on the full wizard.
  const isMediaFamilyFitReturn =
    pathname.startsWith("/media/") &&
    request.nextUrl.searchParams.get("fit") === "1"
  const skipOnboarding =
    pathname.startsWith("/api/") ||
    pathname.startsWith("/auth/") ||
    pathname.startsWith("/onboarding") ||
    pathname.startsWith("/_next") ||
    pathname.startsWith("/connexion") ||
    pathname.startsWith("/inscription") ||
    pathname.startsWith("/mot-de-passe-oublie") ||
    pathname.startsWith("/reinitialiser-mot-de-passe") ||
    pathname.startsWith("/verifier-email") ||
    isMediaFamilyFitReturn ||
    pathname.includes(".")

  if (!skipOnboarding) {
    try {
      const { getToken } = await import("next-auth/jwt")
      // NextAuth v5's getToken does NOT read AUTH_SECRET from the environment
      // on its own — without an explicit `secret` it THROWS ("Must pass
      // `secret`"), which the catch below used to swallow, leaving this whole
      // redirect silently dead (new users never saw /onboarding at all).
      const token = await getToken({
        req: request,
        secret: process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET,
        secureCookie: request.nextUrl.protocol === "https:",
      })
      if (token && token.onboardingCompleted === false) {
        // A raw JWT may have been revoked by a reset/deletion, or its onboarding
        // state may have changed on another device. Confirm before redirecting.
        const { auth } = await import("@/lib/auth")
        const session = await auth()
        if (session?.user && session.user.onboardingCompleted === false) {
          return NextResponse.redirect(new URL("/onboarding", request.url))
        }
      }
    } catch (error) {
      // Token parsing failed — don't block the request, but never fail
      // silently again (a swallowed throw here is how the redirect died).
      console.error("[middleware] onboarding getToken failed:", error instanceof Error ? error.message : error)
    }
  }

  return applySecurityHeaders(NextResponse.next())
}

// Determine rate limit type for a route
function getRateLimitType(pathname: string): string {
  for (const [route, type] of Object.entries(rateLimitedRoutes)) {
    if (pathname.startsWith(route)) {
      return type
    }
  }
  return "api"
}

// Unified rate limit check: in-memory only
async function checkRateLimit(
  clientIp: string,
  limitType: string
): Promise<{ allowed: boolean; remaining: number; resetIn: number }> {
  return checkInMemoryRateLimit(clientIp, limitType)
}

function checkInMemoryRateLimit(
  clientIp: string,
  limitType: string
): { allowed: boolean; remaining: number; resetIn: number } {
  const config = RATE_LIMITS[limitType] || RATE_LIMITS.api
  const now = Date.now()
  const key = `${clientIp}:${limitType}`

  const entry = rateLimitStore.get(key)

  // Clean up expired entries periodically
  if (rateLimitStore.size > 10000) {
    for (const [k, v] of rateLimitStore.entries()) {
      if (v.resetTime < now) {
        rateLimitStore.delete(k)
      }
    }
  }

  // No existing entry or expired
  if (!entry || entry.resetTime < now) {
    rateLimitStore.set(key, {
      count: 1,
      resetTime: now + config.windowMs,
    })
    return {
      allowed: true,
      remaining: config.maxRequests - 1,
      resetIn: config.windowMs,
    }
  }

  // Check if limit exceeded
  if (entry.count >= config.maxRequests) {
    return {
      allowed: false,
      remaining: 0,
      resetIn: entry.resetTime - now,
    }
  }

  // Increment count
  entry.count++
  rateLimitStore.set(key, entry)

  return {
    allowed: true,
    remaining: config.maxRequests - entry.count,
    resetIn: entry.resetTime - now,
  }
}

/** Minimal 404 page served straight from the middleware (no app shell). */
function plainNotFound(): NextResponse {
  return new NextResponse(
    `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><meta name="robots" content="noindex"><title>Page introuvable</title></head><body><h1>404 — Page introuvable</h1><p>Cette page n'existe pas.</p><p><a href="/">Retour à l'accueil</a></p></body></html>`,
    {
      status: 404,
      headers: { "Content-Type": "text/html; charset=utf-8" },
    }
  )
}

export const config = {
  // Node, not Edge — `auth()` pulls the full NextAuth config (PrismaAdapter +
  // bcryptjs) and `checkAuthRateLimit` uses node:crypto. Consequence to keep in
  // mind when editing the matcher below: since 4 sept 2026 EVERY path that
  // matches bills a function invocation, including ones whose response is
  // otherwise cached. Getting back to Edge needs the NextAuth split-config
  // (edge-safe `auth.config` for the middleware, full config for the routes).
  runtime: "nodejs",
  matcher: [
    // Match all routes except static files, Next.js internals, and the purely
    // informational pages listed below.
    //
    // Those pages need nothing this middleware does: no auth gate, no rate
    // limit, no pagination normalisation, no private-path bot block. The only
    // thing they lose is AI-bot telemetry — not worth a billed invocation on
    // ~38 000 crawler hits a day. Their canonical www→apex redirect is NOT
    // affected: www.totemavise.com is a Vercel domain-level 308 to the apex,
    // so it resolves before any code runs (which also makes the www branch at
    // the top of this file unreachable in production). Measured 25 sept 2026: /confidentialite
    // 17 897, /mentions-legales 7 500, /notre-methode 4 463, /cookies 2 841,
    // /objectif 2 752, /nos-valeurs 2 666 — all in a single 24 h window, on a
    // site taking roughly 63 human visits a day from search.
    "/((?!_next/static|_next/image|favicon.ico|icon.png|confidentialite|mentions-legales|conditions-utilisation|cookies|nos-valeurs|objectif|notre-methode|a-propos|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|css|js|woff|woff2|ttf|eot)$).*)",
  ],
}
