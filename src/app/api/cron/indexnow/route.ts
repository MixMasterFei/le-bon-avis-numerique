import { NextRequest, NextResponse } from "next/server"
import { isCronOrAdminAuthorized } from "@/lib/cron-auth"
import { logCronRun } from "@/lib/cron-log"
import { INDEXNOW_TASK, runIndexNow } from "@/lib/indexnow-run"

// One catalogue query, one blog query, usually one POST with a 20 s timeout.
export const maxDuration = 60

/**
 * Daily IndexNow send (src/lib/indexnow.ts). `?dryRun=1` lists what would be
 * sent: no request to the engines and no `cron_logs` row, so the cursor does
 * not move. `?sinceHours=N` (≤ 720) resends a longer window once, for a
 * catch-up. Sends only in production; `INDEXNOW=off` is the kill switch.
 */
export async function GET(req: NextRequest) {
  if (!(await isCronOrAdminAuthorized(req))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  const params = new URL(req.url).searchParams
  const dryRun = params.get("dryRun") === "1"
  const sinceRaw = params.get("sinceHours")
  const sinceHours = sinceRaw != null && Number.isFinite(Number(sinceRaw)) && Number(sinceRaw) > 0 ? Number(sinceRaw) : null

  const startTime = Date.now()
  try {
    const result = await runIndexNow({ dryRun, sinceHours })

    if (!dryRun) {
      await logCronRun({
        task: INDEXNOW_TASK,
        status: result.status,
        summary: result.summary,
        details: {
          sent: result.sent,
          windowStart: result.windowStart,
          windowEnd: result.windowEnd,
          fiches: result.fiches,
          articles: result.articles,
          capped: result.capped,
          skippedTies: result.skippedTies,
          articlesFailed: result.articlesFailed,
          batches: result.batches,
          sample: result.urls.slice(0, 10),
        },
        startTime,
      })
    }

    return NextResponse.json(
      {
        success: result.status !== "error",
        status: result.status,
        summary: result.summary,
        sent: result.sent,
        windowStart: result.windowStart,
        windowEnd: result.windowEnd,
        fiches: result.fiches,
        articles: result.articles,
        batches: result.batches,
        urls: dryRun ? result.urls.slice(0, 200) : result.urls.slice(0, 10),
      },
      { status: result.status === "error" ? 500 : 200 }
    )
  } catch (error) {
    console.error("[indexnow] run failed:", error instanceof Error ? error.message : "unknown")
    if (!dryRun) {
      await logCronRun({
        task: INDEXNOW_TASK,
        status: "error",
        summary: "Échec : impossible de lire les pages modifiées dans le catalogue.",
        startTime,
      })
    }
    return NextResponse.json({ success: false, error: "IndexNow run failed" }, { status: 500 })
  }
}
