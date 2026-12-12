import { deleteExpiredAnonymousConversations } from "@/lib/totem/persistence"
import { deleteExpiredNlSearchQueries } from "@/lib/nl-search/telemetry"
import { deleteExpiredSharedBoards } from "@/lib/nl-search/boards"

/**
 * Nightly enforcement of the retention periods the privacy policy promises
 * (§ 7, 12 Dec 2026). Before this job, each was deleted only when new activity
 * happened to trigger a sweep, so a quiet month meant nothing was deleted.
 *
 * - account-less assistant conversations: 12 months after the last message
 *   (messages and feedback cascade);
 * - « Recherche magique » history: 90 days;
 * - shared boards: once their 30-day link has expired, unless saved (votes
 *   cascade).
 *
 * Runs daily (« Scheduled Maintenance », 04:11 UTC), so a record is physically
 * deleted at most about a day after its period ends; reads already treat it as
 * gone (expired links 404, expired conversations are never reopened).
 *
 * Logs counts only: never a query, a message, a name or an IP.
 */

export type RetentionCategory = "anonConversations" | "nlSearchQueries" | "expiredSharedBoards"

export interface RetentionSweepResult {
  deleted: Record<RetentionCategory, number>
  /** Categories whose delete failed — the job is « error » when any did. */
  failed: RetentionCategory[]
  status: "success" | "error"
  summary: string
}

type Deleter = (now: Date) => Promise<number>

export const RETENTION_DELETERS: Record<RetentionCategory, Deleter> = {
  anonConversations: deleteExpiredAnonymousConversations,
  nlSearchQueries: deleteExpiredNlSearchQueries,
  expiredSharedBoards: deleteExpiredSharedBoards,
}

const LABELS: Record<RetentionCategory, string> = {
  anonConversations: "conversation(s) sans compte",
  nlSearchQueries: "recherche(s)",
  expiredSharedBoards: "tableau(x) partagé(s) expiré(s)",
}

/**
 * Runs every category, even when one fails, so a broken table never holds back
 * the others. Each deleter is injectable for tests.
 */
export async function runRetentionSweep(
  now: Date = new Date(),
  deleters: Record<RetentionCategory, Deleter> = RETENTION_DELETERS,
): Promise<RetentionSweepResult> {
  const deleted: Record<RetentionCategory, number> = { anonConversations: 0, nlSearchQueries: 0, expiredSharedBoards: 0 }
  const failed: RetentionCategory[] = []

  for (const category of Object.keys(deleters) as RetentionCategory[]) {
    try {
      deleted[category] = await deleters[category](now)
    } catch (error) {
      // The category name and the error class only: a Prisma message can
      // quote values from the row.
      console.error(`[retention-sweep] ${category} failed:`, error instanceof Error ? error.name : "unknown")
      failed.push(category)
    }
  }

  const counts = (Object.keys(deleted) as RetentionCategory[]).map((c) => `${deleted[c]} ${LABELS[c]}`).join(", ")
  const summary = failed.length
    ? `Échec : ${failed.map((c) => LABELS[c]).join(", ")}. Supprimé : ${counts}.`
    : `Supprimé : ${counts}.`

  return { deleted, failed, status: failed.length ? "error" : "success", summary }
}
