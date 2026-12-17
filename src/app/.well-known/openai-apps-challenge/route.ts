// Domain verification for the ChatGPT plugin directory: when the MCP server is
// connected in the OpenAI dashboard, the portal shows a challenge token and
// fetches it here as plain text (only the token: no JSON, no newline). The
// token comes from the OPENAI_APPS_CHALLENGE environment variable, set in
// Vercel when the portal shows it; unset, the route is a plain 404.
// Docs: developers.openai.com/plugins/deploy/submission (« Domain verification
// details »). Setup steps: docs/agents/connector-listing.md § 7.

export const dynamic = "force-dynamic"

export function challengeResponse(token: string | undefined): Response {
  const value = token?.trim()
  if (!value) return new Response("Not found", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } })
  return new Response(value, {
    status: 200,
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
  })
}

export function GET(): Response {
  return challengeResponse(process.env.OPENAI_APPS_CHALLENGE)
}
