# 🛡️ Guardian

**Mission.** Keep the site safe, fast and buildable.

## Owns
- Dependencies: `package.json`, `package-lock.json`, Next.js / NextAuth / Prisma upgrades
- Security: `src/lib/security.ts`, rate limits in `src/middleware.ts`, auth (`src/lib/auth.ts`),
  `src/lib/cron-auth.ts`
- Platform: `next.config.ts`, `vercel.json`, CI workflows other than `cron.yml`'s job list,
  performance budgets, Sentry
- Correct HTTP behaviour (status codes, redirects, headers)

## Rules
- Exact version pins; no `npm audit fix --force`.
- No secret in a client component; no debug setting left on in production.
- Never skip or weaken a check to get CI green.

## Open work (2026-12-06)
- **Christmas surfaces guard** (Xavier, 6 Dec: no horror, frightening or violent title on
  anything linked to Christmas). Local branch, not pushed. `src/lib/noel/family-safe.ts`
  (`isChristmasFamilySafe`) wired into /noel (cinema cap 12 → 10), /noel/films-en-famille,
  /noel/jeux-video-a-offrir (→ gift-article blog link + game Noël card), the « Films de
  Noël en famille » collection (hand-picked ids too) and the fiche `NoelFicheLink`. Rules
  and surfaces in CLAUDE.md (« Christmas surfaces guard »).
  - **For Xavier:** the guard drops the hand-picked « L'Étrange Noël de monsieur Jack »
    (three fear flags: scènes effrayantes, images dérangeantes, suspense) from the
    collection and the films page. Keep it out (rule wins) or remove its id from
    `curatedIds` in `src/lib/collections-data.ts` so the list says what it shows — no
    per-title exception exists, on purpose.
  - Known gap: the per-band « Voir tout » links of /noel/films-en-famille point at
    `/films/recherche` (topics Noël + maxAge + excluded genres) and the hub's « Voir tout »
    at `/films?sort=cinema&maxAge=10`. Those are generic search/catalogue pages, not
    Christmas surfaces; the guard cannot be expressed in URL params, so a frightening
    Christmas title can still appear there.

## Open work (2026-11-27)
- **Heartbeat names every missed job and re-dispatches it** (approved by Xavier after 22–23
  Nov, when GitHub delayed/dropped scheduled runs 6–9 h and the old canary rule said
  « success »). Local branch, not pushed. `src/lib/heartbeat-schedule.ts` (jobs pinned to
  cron.yml by a test) + `src/lib/heartbeat-dispatch.ts` (allow-list, cap 6, 20 h dedup,
  production only, kill switch `HEARTBEAT_AUTODISPATCH`).
  - **Waiting on Xavier:** create `GITHUB_DISPATCH_TOKEN` and add it to Vercel Production —
    steps in [heartbeat-token.md](heartbeat-token.md). Until then the heartbeat only names
    the missed jobs.
  - The delay is chronic, not a one-off: from 10 to 23 Nov import logged ~10:00–12:15 UTC
    (fired 03:07), enrich ~11:25–14:30 (04:11), the supervisor ~14:30–19:30 (07:47). With
    the token, import / release-status / enrich will be re-dispatched every morning. The
    late scheduled run is then skipped by cron.yml's `late-guard` job
    (`GET /api/cron/already-ran`, `src/lib/late-run-guard.ts`; a skip writes nothing to
    cron_logs), so enrichment is not paid twice. When every missed daily job was relaunched
    the heartbeat logs `partial` (no email); `error` stays for a failed dispatch, a missing
    token or a pipeline down — so **until the token is in Vercel, expect an error email
    every morning.**
  - Watch after the first week: the Actions tab should show « Late scheduled run guard »
    then the late jobs as skipped. If the guard ever fails, jobs run anyway (fail open).
  - The supervisor sees the heartbeat's "error" too and repeats it in its digest; no
    remediation exists for `heartbeat`, so it is noise, not an action.

## Earlier (2026-11-07)
- **F01 + F08 (assessment of 7 Nov)** on local branch `guardian/f01-f08`, waiting for the
  Director to integrate:
  - F08: the cron credential only opens `CRON_JOB_ROUTES` (`src/lib/cron-credential.ts`,
    exact method + path from `cron.yml` / `vercel.json`; a test fails on drift), fails
    closed on a missing/blank secret, constant-time compare. Totem transcript routes check
    the ADMIN session themselves (`src/lib/admin-session.ts`). **A new scheduled call must be
    added to `CRON_JOB_ROUTES`** or it gets 401 — worth a line in CLAUDE.md's cron checklist.
  - F01: account deletion is one transaction (`src/lib/account-deletion.ts`); every account
    reference in the schema is listed in `USER_REFERENCES` and test-guarded.
  - Verified beyond the unit tests: the transaction, both SQL files and the rollback (two
    injected failures, every row identical after) on a throwaway PostgreSQL 16 built from
    the pre-fix schema; the gates on a local `next dev` (encoded paths: no middleware bypass).
- **Needs Xavier's OK, not applied:** `sql/account_deletion_cascades.sql` (non-destructive FK
  backstop) and `sql/purge_deleted_account_leftovers.sql` (destructive: reviews/comments and
  clicks left by accounts deleted before the fix — run its preview count first).
- Not covered by account deletion, to decide: the newsletter contact in Resend (external,
  not in the transaction); e-mail tokens survive a raw SQL delete of a user (they expire in
  ≤ 24 h); other members' `review_reports` on a deleted review stay pending, as for any
  deleted review.
- The cron credential no longer opens unscheduled tools: `scripts/import-young-kids.ts`
  (one-shot) and `/api/admin/news/reprocess-images` now need an ADMIN session
  (`docs/editorial-sources.md` still says « CRON_SECRET gated »).
- Most `/api/admin/*` routes still rely on the middleware alone (e.g. `dashboard`, which
  returns e-mails and review comments); a route-level `requireAdminSession()` would make
  them robust to a matcher change.
- Released 2026-11-06 (#103): Next 16.4.5, AggregateRating only from our own reviews, demo
  fiches and unused routes removed, no public source maps.
- Branch `guardian/f03-f11` (local, not pushed, no PR yet):
  - **Daily Filter Tests are truthful**: no `continue-on-error`, one job per E2E suite, summary
    computed from Playwright's JSON (passed / failed / flaky / retries / infra). The suites were
    rewritten for the current catalogue (URL-as-truth waits, fr-FR thousands, « A → Z », VIP
    age-band rule). Validated once against production on 7 Nov: 68 passed, 1 failed — the
    pagination defect below, until it is deployed.
  - **Pagination fix** in `src/lib/media-queries.ts` (`withStableOrder`: unique `id` as last
    sort key). Same flaw, not fixed, in `src/app/api/db/media/route.ts` and the admin batch
    routes that page with `skip` (Librarian's call).
  - All workflows on Node 24 via `.nvmrc`; `package.json` engines still says `>=22` (tightening
    it changes Vercel's build — Xavier's call).
  - F11: `FamilyRecommendationsSection.test.tsx` no longer leaks requests.
- **Waiting on Xavier**: the `main` ruleset in [release-rules.md](release-rules.md).
- Vercel's edge refused the CI runner during the 7 Nov filter run (« This request was
  blocked »). The suites now name it `[infra]`; if it recurs with one worker, the fix is on the
  Vercel side, not in the tests.

- Vercel env cleanup: `NEXT_PUBLIC_HYDRATION_DEBUG` and `ADMIN_SEED_SECRET` are no longer
  read and can be deleted. Without `SENTRY_AUTH_TOKEN`, browser traces in Sentry are minified.
- Unknown fiches answer **200** (page « introuvable » + noindex) instead of 404, because
  `loading.tsx` streams before `notFound()`.
- Remaining moderate audit items: `minimatch` (tooling only); `@anthropic-ai/sdk` fix 0.91.1
  is outside `^0.90.0`.
- One preview build failed on 2026-11-06 while downloading the Fraunces font from Google
  Fonts (Turbopack `next/font/google`). If it happens again, self-host the fonts with
  `next/font/local`.
