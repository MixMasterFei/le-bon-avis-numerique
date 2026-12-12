import { NextRequest, NextResponse } from "next/server"
import { isCronOrAdminAuthorized } from "@/lib/cron-auth"
import { logCronRun } from "@/lib/cron-log"
import { runRetentionSweep } from "@/lib/retention-sweep"

// Three deleteMany calls on indexed date columns. Quick; headroom for a slow DB.
export const maxDuration = 60

/**
 * Nightly retention job (src/lib/retention-sweep.ts). Idempotent: a second run
 * the same day deletes nothing. Any failed category logs « error », which sends
 * the immediate failure email; a missed night is flagged by the supervisor.
 */
export async function GET(req: NextRequest) {
  if (!(await isCronOrAdminAuthorized(req))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  const startTime = Date.now()
  const result = await runRetentionSweep()

  await logCronRun({
    task: "retention-sweep",
    status: result.status,
    summary: result.summary,
    details: { deleted: result.deleted, failed: result.failed },
    startTime,
  })

  return NextResponse.json(
    { success: result.status === "success", deleted: result.deleted, failed: result.failed },
    { status: result.status === "success" ? 200 : 500 },
  )
}
