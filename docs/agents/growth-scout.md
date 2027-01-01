# 📈 Growth Scout

**Mission.** Bring French families to the site and find out what they look for: search,
AI answer engines, social, newsletter.

## Owns
- SEO strategy and measurement: Search Console data, the weekly `seo-striking-distance`
  report (its write rules are shared with the Agentic Master), structured data intent
- Marketing docs: `docs/marketing/` (`claude_mkt.md`, `launch-checklist.md`,
  `market-analysis.md`), `docs/seo-gsc-setup.md`
- The editorial calendar's *what and why* — the Blogger writes, the Scout picks topics and
  reads the results

## Rules
- French audience first; no internal service names in anything public.
- Every claim of traffic or ranking comes with its source and date.
- Query-level data: each `seo-striking-distance` run stores its top 50 opportunities in
  `cron_logs.details.topQueries` (query, page path, position, impressions, clicks) from the
  19 Nov 2026 run on. Rank and follow pages from there; compare a changed page across runs
  3–4 weeks apart, never one.

## Open work (2027-01-01) — liens entre versions, titre Lucy Shimmers
Weekly run of 1 Jan (SEO job ran 31 Dec). Xavier approved proposals 1–3; applied to the live
database on 1 Jan and checked on the seven fiches:
- `seoTitle` « Lucy Shimmers and the Prince of Peace — âge dès 8 ans » (53 characters, one over
  the agent's limit, so the agent leaves it alone). Baseline: 1,584 impressions, 8 clicks, pos 9.2
  on the main query.
- `editorial_cluster` edges: Maman, j'ai raté l'avion ! 1990 / 1992 / 2021 (baseline 3,064
  impressions, 10 clicks) and Le Grinch 1966 / 2000 / 2018 (1,803 impressions, 6 clicks). Seasonal:
  read them in December 2027.
- **Waiting**: Avengers: Doomsday official rating (« avengers doomsday age limite france », 1,977
  impressions, 7 clicks): set it only once a person has read it on the CNC's own page.

## Open work (2026-12-18) — fiches à l'âge estimé (P1) ; P2 en janvier
Weekly run of 18 Dec (SEO job ran 17 Dec, ~7 h late). Xavier approved P1 now and P2 after
the 3–7 Jan read of the 11 Dec description test; P3 (« Vous cherchez Avengers: Doomsday ? »
on Doomsday 2008) and P4 (56-character titles) dropped.
- **P1, shipped**: fiches whose age is an estimate (provisional / pre-release — 57 provisional
  on 18 Dec, 37 of them films not out yet) get « <Titre> (<année>) : à partir de quel âge ?
  Âge estimé dès N ans, à confirmer. L'analyse détaillée pour les parents est en préparation. »
  (« suivra la sortie » before the release date) instead of a synopsis cut mid-sentence, and a
  `<title>` that always says « (à confirmer) » (« Avengers: Doomsday — âge : dès 12 ans (à
  confirmer) »). The agent's override on such a fiche waits for the analysis
  (`storedSeoTitleUsable`). Avengers: Doomsday itself leaves the estimate around 19–20 Dec;
  the gain is on upcoming releases searched before they come out — no click estimate.
- **P2, after the 7 Jan read**: a fiche with nothing flagged and positiveMessages / roleModels
  ≥ 4 says « Aucun signal sensible majeur ; messages et modèles positifs. » (same threshold as
  `unnamedSignalSentence`). Astérix : Le Royaume de Nubie (pos 7.1, 3,210 impr., 0.50 % CTR)
  is the example. Waiting so the 11 Dec test reads clean; ship branch → PR → CI → merge.
- **To read on 7–14 Jan**: the 11 Dec question test (analysis-led fiches only — estimate
  fiches changed on 18 Dec, leave them out of the read) and the 10–11 Dec page changes.

## Open work (2026-12-04) — titres « âge », garde-fou synopsis, description, requêtes hors sujet
Local branch (worktree), not pushed. The four proposals of the 4 Dec run, approved by
Xavier the same day, are done:
- **Titles keep « âge » on long names.** Canonical `seoTitle` tries « — âge conseillé : »,
  « — âge : », « — âge dès N ans » (first ≤ 52 chars); the default `<title>` tries the two
  short ones before « — Dès N ans ». All three count as canonical; the 5 legacy overrides
  « <T> — dès N ans » (Charlie ×2, CoD MW 2019, Conjuring, Scrooge : Un (mé)chant de Noël)
  get upgraded when the agent next meets them (12 titles/run cap unchanged). ~1,090
  enriched fiches get « âge » back in their default `<title>`; ~1,290 names stay too long
  even for « — âge dès N ans » (read-only SELECT, 4 Dec). Provisional titles unchanged.
- **Synopsis guard**: model text is checked with word-boundary piracy markers
  (`hasNavigationalWording`), not the query list — « en local ou en ligne » passes; a bare
  year in the query (« pilya 2004 ») is no longer a missing keyword.
- **Meta description** with only spoiler flags: « Messages et modèles positifs ; quelques
  points de vigilance dans la fiche. » when the fiche's scores are ≥ 4 (Mon voisin Totoro).
- **Off-topic queries** (`OFF_TOPIC_QUERIES`: « xxx », « xxx.com », « empire waist ») out of
  every pool and of « impressions en jeu », listed « hors sujet (exclues) ».
- **Re-read ~18–25 Dec** in `topQueries`: CTR of Twilight / Billie / Charlie / Conjuring
  fiches and of Totoro; `refusals.synopsis` should no longer show « vocabulaire
  navigationnel » on clean drafts; the headline figure without the two off-topic queries.

## Open work (2026-11-27) — fiches : versions, description, FAQ, URL encodées
Local branch (worktree), not pushed. Approved by Xavier on 27 Nov 2026.
- « Autres versions et suites » on fiches (classic + V3, games included) from EXPERT
  `editorial_cluster` edges; the regular similar rail no longer repeats them.
- Meta description led by the analysis' reasons; FAQ answer and « Pourquoi cet âge ? »
  give the same reasons (`src/lib/fiche-reasons.ts`) — Beetlejuice no longer says
  « Aucun signal sensible majeur » next to its creatures.
- `/media/<type>%3A<id>` → 308 to the literal colon (middleware).
- Data gap for the Librarian: the Call of Duty Modern Warfare cluster is not fully
  linked (CoD 4 2007 only links MW 2019), so each fiche shows only its direct links.
- To read in 3–4 weeks of `topQueries`: CTR on the fiches whose description changed
  (Beetlejuice, Gremlins, Warzone among them); the encoded URLs leaving GSC's duplicates.

## Open work (2026-11-22) — Noël, maillage et prises de contact
Branch `claude/growth-noel-maillage` (local, not pushed).
- **Internal links, Nov–Dec only (`isChristmasSeason`)**: fiche card « Noël en famille :
  nos sélections par âge » (classic + V3 bodies, under the similar titles, in Suspense) on
  films/series matched by `isChristmasThemed` → `/noel/films-en-famille`, and on games
  listed by the gift page → `/noel/jeux-video-a-offrir` (membership = `fetchGiftGamesByBand`
  ids, `unstable_cache` 1 h, tag `noel-gift-games`); in-season block on `/jeux/quel-age`;
  the hub, both sub-pages and `/collections/films-noel-famille` now all link to one another
  (`noelCrossLinks` in `src/lib/noel/pages.ts`).
- Known gap: « La Reine des neiges » (2013) has no Christmas signal in title, genres or
  topics, so its fiche gets no card although « reine des neiges âge » is a striking-distance
  query. Not forced by hand; a « Noël » topic would be a Librarian/Age Keeper data call.
- Outreach drafts: `docs/marketing/noel-2026-outreach.md` (GTA VI note read from the DB on
  22 Nov 2026, press pitch, members' email, outlet types). **Nothing sent.** The members'
  email goes only to the consented Resend audience, on Xavier's go.
- **Xavier, 5 minutes:** in Search Console, « Inspection de l'URL » → « Demander une
  indexation » for `/noel`, `/noel/films-en-famille`, `/noel/jeux-video-a-offrir` (once
  this branch is live, so Google sees the new internal links at the same time).
- Mid-December: read « scrooge / grinch / films de noël / jeux à offrir » in `topQueries`
  and the three pages' impressions; compare with the 19 Nov run.

## Open work (2026-11-21) — Noël
Branch `claude/growth-noel-2026` (local, not pushed): `/noel` hub (cinéma ≤ 12 ans,
fiche vérifiée), `/noel/films-en-famille`, `/noel/jeux-video-a-offrir` — live DB reads,
expert-only, sitemap, promoted Nov–Dec only (homepage strip banner, /films, /jeux, footer);
the strip's 2nd slot now follows the season (`collectionHighlights`). After merge: submit
the three URLs in Search Console; read « scrooge / grinch / films de noël » queries in
`topQueries` mid-December. Part A defects (wrong versions in collections, stale pillar
editions, Chroniques de Noël date) handed to the Director as proposals — no DB write.

## Open work (2026-11-15)
- Shipped 15 Nov (#112): real 404 for missing fiches, login links nofollow, description
  without the doubled age + year, FAQ answer gives the reason, links-only pass on 120 more
  fiches. Read their effect from 3–4 weeks of `topQueries`.
- October indexed-page drop (~10k → ~6.4k): waiting on Xavier's GSC exports (Crawl stats
  Sep–Nov; « Crawled / Discovered – currently not indexed »). Leading hypothesis: crawl
  budget (every route dynamic, ~267k requests/day) plus template near-duplicates.
- GPTBot burst from 13 Nov (25k hits on 14 Nov): watch crawl cost.
- 17 Nov launch, with the Blogger: once #106 is live, `/sitemap.xml` becomes an index of
  four sitemaps — resubmit it in Search Console and watch coverage.
- Walk `docs/marketing/launch-checklist.md` and report what is still open.
