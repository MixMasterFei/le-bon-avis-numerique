import { NextRequest, NextResponse } from "next/server"
import { isCronOrAdminAuthorized } from "@/lib/cron-auth"
import { logCronRun } from "@/lib/cron-log"
import { runSeoStrikingDistance, toLoggedQueries } from "@/lib/seo-striking-distance"
import { runSeoAutofix, synopsisModelAlertLine } from "@/lib/seo-autofix"
import { sendSeoReport } from "@/lib/email"
import { prisma } from "@/lib/prisma"
import { withPrismaRetry } from "@/lib/prisma-retry"
import { buildCountrySection, parseLoggedCountries, toLoggedCountries, type LoggedCountry } from "@/lib/gsc-countries"

/** The previous run's per-country figures, for the « sem. préc. » trend. Never throws. */
async function previousCountries(): Promise<LoggedCountry[] | null> {
  try {
    const rows = await withPrismaRetry(() =>
      prisma.cronLog.findMany({
        where: { task: "seo-striking-distance", status: { in: ["success", "partial"] } },
        orderBy: { createdAt: "desc" },
        take: 5,
        select: { details: true },
      })
    )
    for (const row of rows) {
      const parsed = parseLoggedCountries((row.details as { countries?: unknown } | null)?.countries)
      if (parsed) return parsed
    }
  } catch (error) {
    console.warn("[seo-striking-distance] previous country figures unavailable:", error)
  }
  return null
}

// Write-side: the agent runs maillage + up to 3 sequential ~35s text-model
// synopsis rewrites on top of the GSC pull, so the old 60s ceiling would time out.
// 300, not 180: the funnel now genuinely reaches MAX_TARGETS=60 fiches (the
// query-level cap no longer starves it), and the worst-case LLM budget
// (3 synopses + 3 titres at the 35s AbortController ceiling) is ~210s on its
// own. Pro plan allows 300.
export const maxDuration = 300

export async function GET(req: NextRequest) {
  if (!(await isCronOrAdminAuthorized(req))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  const startTime = Date.now()
  // ?email=always forces the digest even with 0 opportunities (handy for a
  // first manual verification); default only emails when there's something to act on.
  const forceEmail = req.nextUrl.searchParams.get("email") === "always"
  // Writes are ON by default IN PRODUCTION since 2026-07-10 (owner call: "the
  // best automatic system linked to SEO") — every write is gated
  // (keyword/faithfulness/length checks), reversible, and reported in the
  // weekly email. Fail-closed everywhere else: previews and local dev always
  // dry-run (VERCEL_ENV guard), so a missing/mis-scoped env var can never
  // silently enable writes outside prod. Kill-switch: SEO_AGENT_AUTOFIX="false"
  // in Vercel. ?dryRun=1 forces report-only for a single run regardless.
  const writesEnabled =
    process.env.VERCEL_ENV === "production" &&
    process.env.SEO_AGENT_AUTOFIX !== "false"
  const forceDryRun = req.nextUrl.searchParams.get("dryRun") === "1"
  const dryRun = !writesEnabled || forceDryRun

  try {
    const result = await runSeoStrikingDistance()

    if (!result.configured) {
      // Diagnostic: which env-var NAMES the runtime can see (booleans only,
      // never values). Pinpoints a missing var / wrong-scope / typo at a glance.
      const present = {
        GSC_OAUTH_CLIENT_ID: Boolean(process.env.GSC_OAUTH_CLIENT_ID),
        GSC_OAUTH_CLIENT_SECRET: Boolean(process.env.GSC_OAUTH_CLIENT_SECRET),
        GSC_OAUTH_REFRESH_TOKEN: Boolean(process.env.GSC_OAUTH_REFRESH_TOKEN),
        GSC_PROPERTY_URL: Boolean(process.env.GSC_PROPERTY_URL),
      }
      await logCronRun({
        task: "seo-striking-distance",
        status: "partial",
        summary: "GSC non configuré — aucune analyse",
        details: { configured: false, present },
        startTime,
      })
      return NextResponse.json({ success: false, reason: "gsc_not_configured", present })
    }

    // Write-side: act on the opportunities (maillage + synopsis), then report
    // exactly what was done in the same email.
    // The email shows the top 25; the agent works from the deeper pool so it
    // keeps finding fresh fiches once the head of the list is saturated.
    // « Déjà bien placées, peu cliquées » (6 Dec 2026): pages ranked < 8 with
    // a low CTR get the canonical seoTitle only — first call on the shared
    // 12-titles budget, same dryRun / kill switch as every other lever.
    const autofix = await runSeoAutofix(result.actionableQueries, {
      dryRun,
      topPositions: result.topPositionPages ?? [],
    })
    const top = autofix.outcomes.topPositions
    const topTitles = dryRun ? top.wouldSet : top.set
    // A dead model must not look green: ≥ 50 % of the attempted synopsis
    // rewrites « ai-failed » → "partial" + an alert line atop the email.
    const modelHealth = autofix.outcomes.synopsisModel
    const modelAlert = synopsisModelAlertLine(modelHealth)
    const countrySection = buildCountrySection(result.countries, await previousCountries())

    let emailed = false
    if (result.strikingQueries.length > 0 || topTitles > 0 || forceEmail || modelAlert) {
      const wroteNothing =
        autofix.linksCreated === 0 && autofix.synopsesRewritten === 0 && autofix.titlesSet === 0 && top.set === 0
      const fixedNote = dryRun
        ? ""
        : wroteNothing && autofix.saturated === autofix.targetsExamined
          ? ` · ${autofix.targetsExamined} fiche(s) déjà optimisée(s)`
          : ` · ${autofix.linksCreated} lien(s) · ${autofix.synopsesRewritten} synopsis · ${autofix.titlesSet} titre(s)` +
            (top.set > 0 ? ` · ${top.set} titre(s) déjà bien placés` : "")
      await sendSeoReport({
        subject: `SEO — ${modelAlert ? "réécritures en échec · " : ""}${result.strikingQueries.length} opportunité(s) à portée de page 1${fixedNote}`,
        report: (modelAlert ? `${modelAlert}\n\n` : "") + result.report + autofix.section + countrySection,
      })
      emailed = true
    }

    const offTopic = result.offTopicExcluded ?? []
    const offTopicNote =
      offTopic.length > 0
        ? ` (hors sujet exclues : ${offTopic.length} requête(s), ${offTopic.reduce((s, q) => s + q.impressions, 0)} impressions)`
        : ""

    await logCronRun({
      task: "seo-striking-distance",
      status: modelHealth.degraded ? "partial" : "success",
      summary: `${modelHealth.degraded ? `réécritures de synopsis en échec : ${modelHealth.failed}/${modelHealth.attempted} — modèle indisponible ? · ` : ""}${result.totalStriking} requêtes striking-distance · ${result.totalImpressionsAtStake} impressions en jeu${offTopicNote}${dryRun ? " · simulation" : ` · ${autofix.targetsExamined} fiches examinées, ${autofix.linksCreated} liens, ${autofix.synopsesRewritten} synopsis, ${autofix.titlesSet} titres, ${autofix.saturated} déjà optimisées`} · déjà bien placées : ${top.candidates} page(s), ${dryRun ? `${top.wouldSet} titre(s) à poser` : `${top.set} titre(s) posé(s)`}${emailed ? " · email envoyé" : ""}`,
      details: {
        configured: true,
        strikingCount: result.strikingQueries.length,
        totalStriking: result.totalStriking,
        actionableCount: result.actionableQueries.length,
        totalImpressionsAtStake: result.totalImpressionsAtStake,
        // « Hors sujet (exclues) »: non-family queries (OFF_TOPIC_QUERIES),
        // never targeted and not counted in totalImpressionsAtStake.
        offTopicExcluded: result.offTopicExcluded ?? [],
        range: result.range,
        emailed,
        dryRun,
        // « Par pays (francophonie) »: impressions and clicks per market over
        // the same window, read back next week for the trend (null = the
        // country query failed).
        countries: result.countries ? toLoggedCountries(result.countries) : null,
        // The queries themselves (best opportunity first), so the weekly SEO
        // review can rank by impressions and follow a page week over week.
        topQueries: toLoggedQueries(result.actionableQueries),
        linksCreated: autofix.linksCreated,
        synopsesRewritten: autofix.synopsesRewritten,
        titlesSet: autofix.titlesSet,
        flagged: autofix.flagged,
        skippedNonMedia: autofix.skippedNonMedia,
        distinctTargets: autofix.distinctTargets,
        droppedByCap: autofix.droppedByCap,
        missingItems: autofix.missingItems,
        targetsExamined: autofix.targetsExamined,
        linkOnlyExamined: autofix.linkOnlyExamined,
        linkOnlyLinksCreated: autofix.linkOnlyLinksCreated,
        saturated: autofix.saturated,
        // Per-lever tallies — tells "nothing left to do" apart from "every
        // write rejected" without re-reading the email.
        outcomes: autofix.outcomes,
        // Up to 30 refusals with their draft (≤ 300 chars), so the guards can
        // be judged from cron_logs alone. Failed model calls are not refusals.
        refusalsDetail: autofix.refusalsDetail,
        // Before/after for any rewrite, so a bad one can be reverted by hand.
        rewrites: autofix.targets
          .filter((t) => t.synopsis === "rewritten")
          .map((t) => ({ id: t.routeId, title: t.title, before: t.synopsisBefore, after: t.synopsisAfter })),
        // SEO titles set (meta only), for visibility / hand-revert.
        seoTitles: autofix.targets
          .filter((t) => t.seoTitle === "set")
          .map((t) => ({ id: t.routeId, title: t.title, seoTitle: t.seoTitleAfter })),
        // « Déjà bien placées, peu cliquées »: every page examined, with the
        // GSC figures it was chosen on (tallies in outcomes.topPositions).
        topPositionTitles: autofix.topPositionTargets.map((t) => ({
          id: t.routeId,
          title: t.title,
          query: t.query,
          position: Math.round(t.position * 10) / 10,
          impressions: t.impressions,
          ctr: Math.round(t.ctr * 10000) / 10000,
          action: t.seoTitle,
          seoTitle: t.seoTitleAfter,
          refusal: t.seoTitleRefusal,
        })),
      },
      startTime,
    })

    return NextResponse.json({
      success: true,
      strikingCount: result.strikingQueries.length,
      totalStriking: result.totalStriking,
      actionableCount: result.actionableQueries.length,
      totalImpressionsAtStake: result.totalImpressionsAtStake,
      offTopicExcluded: result.offTopicExcluded ?? [],
      range: result.range,
      emailed,
      dryRun,
      autofix: {
        linksCreated: autofix.linksCreated,
        synopsesRewritten: autofix.synopsesRewritten,
        titlesSet: autofix.titlesSet,
        flagged: autofix.flagged,
        skippedNonMedia: autofix.skippedNonMedia,
        distinctTargets: autofix.distinctTargets,
        droppedByCap: autofix.droppedByCap,
        missingItems: autofix.missingItems,
        targetsExamined: autofix.targetsExamined,
        linkOnlyExamined: autofix.linkOnlyExamined,
        linkOnlyLinksCreated: autofix.linkOnlyLinksCreated,
        saturated: autofix.saturated,
        outcomes: autofix.outcomes,
        targets: autofix.targets,
        topPositionTargets: autofix.topPositionTargets,
      },
      // Echo the top few so a manual trigger shows results without the email.
      top: result.strikingQueries.slice(0, 8),
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : "SEO striking-distance failed"
    console.error("[seo-striking-distance] failed:", error)

    await logCronRun({
      task: "seo-striking-distance",
      status: "error",
      summary: message,
      startTime,
    })

    return NextResponse.json({ error: message }, { status: 500 })
  }
}
