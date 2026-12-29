# CLAUDE.md - Totem Avisé

## Project Identity

**Totem Avisé** (totemavise.com) is a French-language family media guide platform, similar to Common Sense Media. It helps French-speaking families (France first; Belgium, Switzerland, Québec and Luxembourg too — plan in `docs/roadmap/francophonie.md`) choose age-appropriate movies, TV shows, games, books, and apps through independent reviews, expert age ratings, and community feedback.

**Owner:** Xavier (MixMasterFei on GitHub)
**URL:** https://totemavise.com (Deployed on Vercel)
**Repository:** https://github.com/MixMasterFei/le-bon-avis-numerique

---

## AI Assistant Role

You are a **senior full-stack developer and technical advisor** for this project. Your responsibilities:

- Write production-quality TypeScript code following the project's patterns
- Propose improvements backed by technical reasoning
- Always consider the French audience: UI strings in French; official ratings are the CNC's at the cinema (TP, -12, -16, -18), the signalétique jeunesse on TV (-10, -12, -16, -18 — the channels classify, the Arcom controls) and PEGI for games. **The CSA became the Arcom on 1 January 2022: never credit the CSA in rendered text** (a historical mention like « l'Arcom, qui a remplacé le CSA en 2022 » is fine). A stored film/TV rating doesn't record which body issued it, so name both when unsure (« CNC au cinéma, Arcom à la télévision »). The `CSA_*` codes are legacy data names — don't rename them.
- Refer to the roadmap before starting new features: `docs/roadmap/README.md`
- Consult the tech audit for known issues: `docs/tech-audit.md`
- For marketing, growth, SEO, or content tasks, refer to: `docs/marketing/claude_mkt.md`
- For launch readiness and action items: `docs/marketing/launch-checklist.md`
- For visibility tools and market research: `docs/marketing/market-analysis.md`
- **Agent team:** work is split by role (Director, Blogger, Agentic Master, Totem Trainer, Age Keeper, Librarian, Guardian, Growth Scout). If you were given a role, read `docs/agents/README.md` and your card in `docs/agents/` before starting, and keep its « Open work » section current.
- Never commit without being asked. Always explain what you changed and why.
- **No Co-Authored-By in commits.** Do not add `Co-Authored-By: Claude` or any AI attribution to commit messages.
- **No tool/service leaks in source.** Never expose third-party service names (TMDB, IGDB, OpenAI, Claude, Anthropic) in user-facing HTML, meta tags, or rendered text. These are internal implementation details. Backend code comments and variable names are fine.
  - **Exception (approved by Xavier, 7 Nov 2026):** `/assistants-ia` (`src/app/assistants-ia/`) may name Claude, ChatGPT and Le Chat as assistants where families use Totem Avisé. It must never say or suggest which AI Totem uses internally, and no other page is covered.
  - **Exception (approved by Xavier, 17 Dec 2026):** the TMDB credit its API terms require (§ 3 « Attribution »), and only there: the French notice line at the bottom of `SiteFooter` (every page) and the « Crédits » section of `/a-propos` (`#credits`: the official logo `public/credits/tmdb.svg` on TMDB's dark blue + the notice in English and French). Single source `src/lib/tmdb-credit.ts`, pinned by `tmdb-credit.test.ts`. **JustWatch is credited too since 29 Dec 2026 (approved by Xavier, reversing 17 Dec)**, because TMDB's docs make it a condition of the streaming-availability data and say they revoke API access otherwise: « Source : JustWatch » (`STREAMING_SOURCE_LABEL`) next to every list of platforms, plus one sentence in the footer and the « Crédits » section. A new surface that lists streaming platforms must show it.

---

## Tech Stack

| Layer | Technology | Version |
|---|---|---|
| Framework | Next.js (App Router) | 16.1 |
| UI | React | 19.2 |
| Styling | Tailwind CSS | v4 |
| Components | Radix UI + shadcn/ui patterns | latest |
| Icons | lucide-react | 0.562 |
| Auth | NextAuth.js (JWT strategy) | 5.0-beta.30 |
| Database | PostgreSQL via Supabase (pooler mode) | - |
| ORM | Prisma | 5.22 |
| APIs | TMDB, IGDB (Twitch), Google Books | - |
| Email | Resend | 6.6 |
| AI | OpenAI `gpt-6.1-terra` (daily enrichment, synopsis audit, TW backfill, SEO synopsis rewrites — one source: `src/lib/openai-text-model.ts`, migrated from the retired GPT-5 family on 27 Nov 2026) + GPT-4o / GPT-4o-mini (deep enrichment, other call sites) | SDK 6.15 |
| Deploy | Vercel | - |
| CI/CD | GitHub Actions | - |

---

## Coding Conventions

### General
- **Language:** TypeScript with strict mode enabled
- **UI text:** Always in French (e.g. "Rechercher", not "Search")
- **Path alias:** `@/` maps to `./src/`
- **Formatting:** Consistent with existing codebase (no prettier config, follow ESLint)

### Next.js Patterns
- Use App Router conventions (`page.tsx`, `layout.tsx`, `route.ts`)
- Server components by default; add `"use client"` only when needed
- API routes return `NextResponse.json()` with proper status codes
- Use `auth()` from `@/lib/auth` for server-side auth checks
- Use `useSession()` from `next-auth/react` for client-side auth

### Database
- Always use `prisma` from `@/lib/prisma` (singleton pattern with connection pooler)
- Schema uses `@map("snake_case")` for database column names
- TypeScript model fields use camelCase
- **Migrations:** Project uses manual SQL migrations (not `prisma migrate dev`). Apply schema changes via `prisma db execute` with raw SQL, then `prisma generate`. The `topics` table has a schema conflict that blocks `prisma db push` — always use raw SQL for new columns/tables.

### Security
- Sanitize all user inputs with functions from `@/lib/security`
- Rate limiting is configured in `src/middleware.ts` (in-memory, no Upstash)
- Never expose API keys or secrets in client components
- Cron/automated routes use `CRON_SECRET` Bearer token via `@/lib/cron-auth`. The credential opens **only** the (method, path) pairs in `CRON_JOB_ROUTES` (`src/lib/cron-credential.ts`) and fails closed when the secret is missing; every other `/api/admin` route needs a current ADMIN session (`src/lib/admin-session.ts`)

### Components
- UI primitives live in `src/components/ui/` (shadcn/ui style)
- Feature components go in `src/components/{feature}/`
- Use `cn()` from `@/lib/utils` for conditional class names
- Use `SafeImage` from `@/components/ui/SafeImage` for all images

---

## Key File Paths

| Purpose | Path |
|---|---|
| Root layout | `src/app/layout.tsx` |
| Auth config | `src/lib/auth.ts` |
| DB client | `src/lib/prisma.ts` |
| Security utils | `src/lib/security.ts` |
| Cron auth helper | `src/lib/cron-auth.ts` |
| Cron activity logger | `src/lib/cron-log.ts` |
| Seeded shuffle (homepage rotation) | `src/lib/seeded-shuffle.ts` |
| Seasonal gate (no Noël in August) | `src/lib/seasonal.ts` |
| **Christmas surfaces guard (no horror / frightening / violent title near Noël)** | `src/lib/noel/family-safe.ts` (`isChristmasFamilySafe`, pure, tests in `src/lib/__tests__/noel-family-safe.test.ts` with real catalogue rows). Rule from Xavier, 6 Dec 2026, after Scrooge (2026, horror-tinged) and Violent Night 2 sat on /noel « avec les enfants » — « This cannot happen. » A title is excluded when: « Horreur / Épouvante / Horror » in its genres **or topics** (games carry it as a topic) · the blog-link fear axis (`fearAxis`, `src/lib/blog-links.ts` — single source) ≥ `NOEL_FEAR_AXIS_MIN` (3) · tone « Effrayant et angoissant » or « Sombre et intense » · warning « Violence intense ou graphique » or « Sang ou blessures » (whatever the confidence) · violence ≥ 4 · not enriched or no content analysis (fail-closed). **Every Christmas surface that lists titles goes through it**: `/noel` cinema picks (`fetchHolidayCinemaPicks`, cap `NOEL_CINEMA_MAX_AGE` = **10** since 6 Dec 2026), `/noel/films-en-famille`, `/noel/jeux-video-a-offrir` (PEGI floor unchanged) — hence `isNoelGiftGame`, the gift-article blog link and the game Noël card — the Christmas collection(s) (`isChristmasCollection` in `src/lib/collections.ts`: hand-picked ids too, the rule wins over the pick, a drop is `console.warn`ed; homepage strip count/posters follow), and the fiche card `NoelFicheLink` (a Christmas film/series reads its own row via `src/lib/noel/family-safe-lookup.ts`; no « nos sélections par âge » invite on a title that fails). Guard before ranking, so the next title fills the slot and the JSON-LD matches. **A new Christmas surface must call it.** **Their « Voir tout » links never go to a generic listing** (a test scans `src/{app,components,lib}/noel`): the hub's cinema block → `/noel/au-cinema` (cap 10, film not yet out in France labelled « Avant-première · sortie le 9 décembre » / « En avant-première », `avantPremiereLabel` in `src/lib/cinema-policy.ts`), each band of `/noel/films-en-famille` → `/noel/films-en-famille/tous?age=N` (cap 14) — guarded routes (`src/lib/noel/see-all.ts`, noindex), fail-closed with a calm message, showing « Sélection de Noël : sans film qui fait peur ni film violent ». |
| Age badge formatting (0 = « TP ») | `src/lib/age-label.ts` |
| Official rating display (« classif. officielle ») | `src/lib/official-rating.ts` (`isVerifiedOfficialRating`, `verifiedOfficialRatingLabel`) — only the internal CNC/PEGI codes (`TOUS_PUBLICS`, `CSA_10/12/16/18` on films/series, `PEGI_*` on games) are shown or published as official: the fiche chip (both layouts), `OfficialRatingBadge`, JSON-LD `contentRating`. Raw certifications copied at import (`U`, `TP`, `12`, `16`, `NR`…) render no chip and no `contentRating`; they stay in the row for the age estimation. The md/MCP layer keeps its neutral « Classification indiquée dans le catalogue … (pays et organisme non renseignés) » line. Limit: today's imports map the same volunteer certification to `CSA_*` (`mapCertificationToInternal`), and no column records the source. |
| Poster blur rules | `src/lib/should-blur-media.ts` |
| TMDB API | `src/lib/tmdb.ts` |
| IGDB API | `src/lib/igdb.ts` |
| Google Books API | `src/lib/google-books.ts` |
| Middleware | `src/middleware.ts` — also the fiche URL redirects: merged fiche → survivor (301, `src/lib/merged-media.ts`), then percent-encoded `/media/<type>%3A<id>` (any case) → `/media/<type>:<id>` (308, query + subpath kept, `encodedFicheRedirectPath` in `src/lib/media-route.ts`; the page alone answered 200 because it decodes its param) |
| Prisma schema | `prisma/schema.prisma` |
| Global styles | `src/app/globals.css` |
| Settings context | `src/contexts/SettingsContext.tsx` |
| Media card | `src/components/media/MediaCard.tsx` |
| Media detail page | `src/app/media/[id]/page.tsx` |
| Fiche content reasons (meta description + FAQ) | `src/lib/fiche-reasons.ts` (`buildFicheReasons`) — the 2–3 reasons of a fiche, from its own analysis only: scores ≥ 2/5 as shown on the bars (« violence 2/5 », game rows « achats intégrés »), generic « Ce qui peut marquer » flags above the card's confidence gate (« scènes qui peuvent effrayer », « images dérangeantes »…, nouns borrowed from a non-negated parents' bullet: « fantômes et créatures qui peuvent effrayer »). **Spoiler flags (« Noyade », « Accident de voiture », a death…) are never named** — the card is folded for that reason — but they still count as a signal. Single source for the meta description (`buildFicheDescription` → « <Titre> (<année>) : à partir de quel âge ? Conseillé dès N ans. <raisons>. L'analyse pour les parents. » — the question is a growth test approved by Xavier on 11 Dec 2026, kill switch `FICHE_DESCRIPTION_QUESTION="false"` restores « : conseillé dès N ans. » — plus, when another version of the same work (same name, same type, « Autres versions » edge) has a different age, « …, contre dès 12 ans pour la version de 2026 » (`pickVersionContrast`, most recent version, ages read from the rows; reasons are dropped before it), only when the analysis exists: `hasContentAnalysis` and not provisional/pre-release, else the synopsis description), the quick answer / FAQ JSON-LD (`buildQuickAnswer`) and the « Pourquoi cet âge ? » note (`buildAgeRationale`). « Aucun signal sensible majeur » only when nothing at all is flagged. When only spoiler flags carry the signal, the meta description says « Messages et modèles positifs ; quelques points de vigilance dans la fiche. » if the fiche's own positiveMessages / roleModels are ≥ 4 (one of them → « Messages positifs ; … » / « Modèles positifs ; … », `unnamedSignalSentence`, 4 Dec 2026), else « Quelques points de vigilance sont détaillés dans la fiche. »; the quick answer and « Pourquoi cet âge ? » keep the latter (they state the positives in their own sentence). **Estimates** (provisional / pre-release, approved by Xavier on 18 Dec 2026, Growth Scout P1): `buildProvisionalDescription` → « <Titre> (<année>) : à partir de quel âge ? Âge estimé dès N ans, à confirmer. L'analyse détaillée pour les parents est en préparation. » (« … suivra la sortie. » before the release date; same kill switch), never a synopsis cut mid-sentence; their `<title>` always ends « (à confirmer) » (« <Titre> — âge : dès N ans (à confirmer) »), and a stored `seoTitle` stating an age without it waits for the analysis (`storedSeoTitleUsable`). |
| « Autres versions et suites » (fiches) | `src/lib/media-versions.ts` + `src/components/media/MediaVersions.tsx` — EXPERT `MediaSimilarity` edges with `editorial_cluster` in `reasons` (direct edges only), films, series AND games, classic body + V3 dashboard (`versionsBlock`), just above « Titres similaires ». « <Titre> (<année>) · <âge> » per entry, sorted by year, ≤ 8, hidden when empty; heading « Autres versions de <Titre> » when every entry has the same name (case, accents, trailing parenthetical ignored), else « Autres versions et suites ». **No « younger or equal » filter here** — each entry shows its own age; `similar-media.ts` excludes these titles from the regular rail (its age rule unchanged). |
| Homepage « À ne pas manquer cette semaine » | `src/lib/homepage-spotlight.ts` (pure selection, tested) + `src/lib/homepage-spotlight-data.ts` (loader, `unstable_cache` 30 min, tag `homepage-spotlight`) + `src/components/home-redesign/SpotlightBand.tsx`, passed from `page.tsx` as a prop (server HTML, no client fetch). Right after `TopPicksRail` in `HomepageRedesign`. **Informational, deliberately NOT age-capped** (the browse rails default to ≤ 12, which hid GTA VI): every card shows its age, blur rules and « à confirmer » still apply. Sources: active pins of `homepage_spotlight` (admin first, then the watch cron's), topped up by a deterministic fallback (films in French cinemas, trending × recency first; series on a French platform premiered ≤ 120 days and trending; games released ≤ 45 days, ranked by `gameLaunchScore` = log rating count + trending, × `launchRecencyFactor`). Only catalogue titles with an age and a poster. **Composition rules (approved by Xavier 23 Nov 2026, after the first watch run filled all 8 slots and pushed out Zelda: Ocarina of Time and VisionQuest):** admin pins first, never removed by any rule; watch pins ≤ 6 (`SPOTLIGHT_WATCH_MAX`) and always leave 2 slots to the fallback (`SPOTLIGHT_FALLBACK_MIN`, after admin pins), filling more only when the fallback runs short; **reserved slots** for a game out ≤ 30 days and a film in French cinemas (a title already in the band counts, else the best candidate — pins, then fallback — replaces the last non-admin, non-reserved title); **at most 2 titles rated 16+** (`SPOTLIGHT_MAX_MATURE`), all sources together, granted admin → watch → fallback; admin pins count but are never dropped, a 16+ candidate past the cap is skipped for the next one (GTA VI stays eligible). Migration `sql/016_homepage_spotlight.sql` (applied in production 21 Nov 2026; without active pins the band runs on the fallback). Admin: `/admin/operations#a-ne-pas-manquer` (see/remove pins, simulate the watch). |
| Homepage watch (cron) | `src/lib/homepage-watch.ts` (pure: classify / pins / report) + `src/lib/homepage-watch-run.ts` (I/O) + `GET /api/cron/homepage-watch` — see the cron table |
| Homepage games row « Sortis récemment en jeux vidéo » | `GamesRail` in `src/components/home-redesign/rails.tsx`, query in `src/lib/homepage-games-rail.ts` (shared with the watch cron), ranking in `src/lib/games-notable.ts` → `fetchGames({ sortBy: "notable" })`. **A NEWS row, not a recommendation (Xavier, 27 Nov 2026): NO age cap** — no `maxAge`, no `fitsHomepageAge`; each card keeps its age badge, the family-fit dots and the 15+ poster blur. Every other rail keeps its cap. Launches of the last 60 days (never future), enriched only, ranked by `gameLaunchScore` (rating count + fresh trending, × recency) + a bonus for the `/jeux/quel-age` top-names seeds; floor 3 ratings, bypassed by a fresh trending score ≥ 50 or a seed. « Switch 2 » added to `CONSOLE_PLATFORMS` the same day (Switch 2-only games were missing from every console-only list). |
| Cinema French ranking | `src/lib/cinema-policy.ts` (`frenchCinemaScore`, `rankCinemaForFrance`, `isFrenchCinemaEligible` — formula in the comment) used by `getCinemaMovies` (`src/lib/cinema.ts`) |
| Family fit API (scoring) | `src/app/api/media/[id]/family-fit/route.ts` |
| Family fit card (UI) | `src/components/media/FamilyFitCard.tsx` |
| Recherche magique (NL search) | `src/lib/nl-search/` + `src/app/decouverte/` — one Haiku call returns BOTH whitelisted filter params (`vocab.ts` + `validate.ts`) and a page PLAN: which sections the board is built from, in what order, with French headings. `blocks.ts` is the block registry + the director that whitelists/caps/repairs the plan and falls back to a static one. `resolve-blocks.ts` fills each section from `runSmartFilter` / `matchMediaIdsBy*` / cinema / news / blog. No LLM at render time, and nothing generated can be an age or a fact. **Curation:** an X on every card/hero adds the id to `intent.excludedIds` (`retire` URL param, cap 40, ids validated against `ID_PATTERN`) — resolvers over-fetch by the removal count so the next candidate refills the spot; the model NEVER sees these ids. **Follow-up:** the search field flips to « Affiner cette sélection » on a rendered board → `POST /api/decouverte/affiner` refines the interpretation once (same rate limits + daily caps as a search, REFINE addendum + `<filtres_actuels>` as data) and answers with a materialized param URL; « q · suite » becomes the new cached question, exclusions carried by construction, and a refusal (hors-sujet / unusable) keeps the board untouched with a 422. |
| Composed board sections | `src/app/decouverte/blocks/` — `HeroMatch` (the magazine « une » + « grande séance » spread: dark cover when wide art exists, light poster-led otherwise — **`backdropUrl` is always null for games** — with verdict card, totem meters, pull-quote from `whatParentsNeedToKnow`), `BoardSections` (grid/rail/editorial, masthead section heads with rubric numerals) + `BoardIndex` (the back-page dense index of the full selection), `EditorialSources` (blog/upcoming — the news block was removed from the registry: it read as filler on a selection board), `DeferredBlock` (the sections that reach TMDB or Sanity, streamed in their own Suspense boundary so a slow third party never delays the answer). |
| Shared / saved boards | `src/lib/nl-search/boards.ts` + `src/app/tableau/[id]/` + `POST/GET/DELETE /api/decouverte/board`. Stores the PLAN, never rendered HTML — a board re-composes against live data on every view, so its composition is stable but its ages stay current. **A non-owner viewer never receives family data** (resolved as signed-out): a forwarded link must not disclose who lives in the house. **Nor the parent's words** (12 Dec 2026, privacy policy § 3.8): the question and the private title reach the owner only (`boardHeaderFor`), model-written section headings that repeat a name-like word of the question are dropped for others (`redactPlanForRecipient`, prompt rule 12 is the first line), and the page `<title>`, Open Graph title and preview image are neutral for everyone (`NEUTRAL_BOARD_HEADING`, no age, no theme) — `src/lib/nl-search/board-privacy.ts`. Share links expire after 30 days; saved boards do not. Migration `012_decouverte_boards.sql`. |
| Board ballot (badge votes) | `src/lib/nl-search/board-votes.ts` + `POST /api/decouverte/board/vote` + `src/app/tableau/[id]/BoardBallot.tsx`. A shared board ends with « Alors, on regarde quoi ? »: every voter spends up to **3 badges** across the board's titles, tally live, leader crowned. **No account needed** — identity is the `totem_votant` HttpOnly cookie + a typed first name (2–24 chars, brackets stripped). Guardrails: budget re-checked in a transaction, 80 voters/board cap, 60 votes/h/IP, same `NL_SEARCH_PUBLIC` gate as the page, votes cascade with board/media deletion. Migration `013_board_votes.sql`. |
| Minors/EU guardrails (boards) | Mirrors the Totem Assistant standard on the surfaces a child can reach: hero/full-bleed art withheld server-side for 15+ titles that trip the blur rule (`shouldBlurMedia` semantics; hero poster also blurs per user setting), self-harm queries get the 3114/119 care banner WITH results, never instead (`src/lib/nl-search/care.ts` — deliberately narrower than the chatbot's escalation list: deuil/harcèlement/cauchemar stay searchable), AI-composition transparency line on both board footers, ballot names carry a visibility/erasure notice, and `nl_search_queries` rows self-prune after 90 days (query text can contain minors' names). |
| Totem chat pipeline | `src/lib/totem/pipeline.ts` — page context, family block, prompt, tools, model routing and streamText settings, shared by `/api/totem/chat` and the bench. The model's history is rebuilt server-side from `totem_messages` (`history.ts`, `model_messages` column); the browser only sends its new message + action-card outcomes, validated by `chat-request.ts` (32 KB cap, no client roles/tool outputs). `turn-record.ts` logs every step, aborted turns included. **Retention (privacy policy § 7, 12 Dec 2026):** an account-less conversation is deleted 12 months after its last message (`pruneAnonymousConversations` in `persistence.ts`, fire-and-forget on ~1 conversation creation in 50; messages and feedback cascade); an account's conversations leave with the account. Change the policy text and `ANON_CONVERSATION_RETENTION_MONTHS` together. Enforced nightly by `retention-sweep` (below); the clock moves on the parent's message too, and an expired account-less thread is never reopened. |
| Totem evaluation bench | `src/lib/totem/eval/` + `POST /api/cron/totem-eval` (`model`, `suite`, `only`, `dryRun=1`, `judge=1`) — ~50 scripted conversations of a FICTIONAL household through the real pipeline, deterministic checks against the catalogue read at run time (never a hard-coded age). One run at a time, ≤ 3 per 24 h; one `cron_logs` row, never `totem_messages`. |
| Profile page | `src/app/profil/page.tsx` |
| Family recommendations | `src/components/chez-vous/FamilyRecommendationsSection.tsx` |
| Family movie night | `src/components/chez-vous/FamilyMovieNightSection.tsx` |
| User lists preview | `src/components/chez-vous/UserListsPreview.tsx` |
| Member corner page | `src/app/profil/membres/[memberId]/page.tsx` |
| Member corner component | `src/components/profile/MemberCorner.tsx` |
| Preference quiz page | `src/app/profil/quiz/[memberId]/page.tsx` |
| Preference quiz component | `src/components/profile/PreferenceQuiz.tsx` |
| Completion meter | `src/components/profile/CompletionMeter.tsx` |
| Media search add | `src/components/profile/MediaSearchAdd.tsx` |
| Interests editor | `src/components/profile/InterestsEditor.tsx` |
| Family member API | `src/app/api/user/family/[id]/route.ts` |
| Member preferences API | `src/app/api/user/family/[id]/preferences/route.ts` |
| Reaction API | `src/app/api/user/reaction/route.ts` |
| Age vote API | `src/app/api/media/[id]/age-vote/route.ts` |
| Click tracking API | `src/app/api/track/click/route.ts` |
| Recommendations API | `src/app/api/recommendations/route.ts` |
| Family recommendations API | `src/app/api/recommendations/family/route.ts` |
| Similarity compute | `src/app/api/admin/similarity/compute/route.ts` |
| CNC ratings import | `src/app/api/admin/import-cnc-ratings/route.ts` |
| AI enrichment | `src/app/api/admin/enrich/route.ts` (prompt + parser + status rule in `src/lib/enrichment-analysis.ts`). The prompt carries the **house age scale** (`buildAgeCalibrationBlock`: bands + catalogue reference titles with their stored age and scores, films / series / games; MANGA keeps its old wording) — a reference must never be a calibration test-set title (`CALIBRATION_HELD_OUT_TITLES`, test-enforced); results in `docs/agents/age-keeper.md`. **Parents' notes talk about the work only** (5 Dec 2026, after gpt-6.1-terra wrote « L'âge et les scores sont provisoires… » on 6 of its first 14 fiches): the prompt forbids notes about the analysis itself, and `isSelfReferentialNote` drops any that slip through in `parseEnrichmentResponse` — uncertainty lives in `confidence` only |
| OpenAI text model (single source) | `src/lib/openai-text-model.ts` — `openaiTextModel()`, `buildTextCompletionParams`, `createTextCompletion` (retries once without `reasoning_effort` on a 400 about it), `modelFailureStatus`. Compare models on the enrichment prompt, read-only: `scripts/compare-text-models.ts` |
| Age vote button | `src/components/media/AgeVoteButton.tsx` |
| Media route helper | `src/lib/media-route.ts` |
| Title search (/recherche, header autocomplete, Totem lookups) | `src/lib/search-normalize.ts` (`searchMediaIdsByTitle`: tiers exact → prefix → word start → inside a word, the last only from 5 letters — « gta » used to hit « Terrifyin**g Ta**les ») + **nickname table `src/lib/search-aliases.ts`** (`SEARCH_ALIASES`, ≤ 15 entries: gta → grand theft auto, cod, fifa → ea sports fc, Pat' Patrouille misspellings…; an alias is a search string, never an id; « lol » deliberately absent) + typo retry `src/lib/search-fuzzy.ts` (no pg_trgm: 3-letter word-start candidates from SQL, edit distance in TS, only when nothing matched, `fuzzy: true` on /api/db/media + /api/autocomplete only, flagged `match: "approx"`; never for Totem grounding). The MCP `searchCatalog` keeps its own query. |
| SQL migrations | `sql/*.sql` |
| SEO robots | `src/app/robots.ts` |
| SEO sitemap (split, ISR) | `src/app/sitemap.ts` (`generateSitemaps` → `/sitemap/{pages,films,series,jeux}.xml`) + index `src/app/sitemap-index.xml/route.ts`, served at `/sitemap.xml` by a rewrite in `next.config.ts` — content in `src/lib/sitemap.ts`. **Never serve a prerendered route AT `/sitemap.xml`**: Next 16 exports it as a static file and drops `revalidate` (prod sat on the 10 Oct 2026 build for four weeks). |
| Data freshness (`content_updated_at`) | `sql/add_data_freshness_columns.sql` — DB triggers move it only when `expertAgeRec`, `synopsisFr` or the content analysis changes. Sitemap `<lastmod>`, JSON-LD `dateModified`, « Fiche mise à jour le » and the md/MCP layer read it — **never `updatedAt`**, which any write moves. |
| Quality score (pure) | `src/lib/quality-score.ts` — the nightly job writes only rows whose score/`isEnriched` changed, never `lastVerifiedAt` |
| TMDB post-import refresh | `src/lib/tmdb-refresh.ts` — re-reads `releaseStatus` + vote counters (`tmdbCheckedAt` cursor) |
| Similarity rotation | `src/lib/similarity-rotation.ts` — least recently computed first (`similarityComputedAt` cursor) |
| AI discovery (llms.txt) | `src/app/llms.txt/route.ts` |
| Markdown layer for AI agents | `src/app/md/` + `src/lib/markdown/` (media-md, media-md-data, selection-md — single-source builders shared with fiche JSON-LD and MCP) |
| MCP server (public, read-only) | `src/app/api/mcp/[transport]/route.ts` + `src/lib/mcp/totem-tools.ts` — streamable HTTP at `/api/mcp/mcp`; anonymous tools describe media only, per-child fit stays behind accounts. **Connector-directory rules (pinned by `transport.test.ts`):** tool descriptions and server instructions never promote a product (the free family account lives in tool OUTPUTS) nor set the answer language; a search with no match is a successful answer (`isError: false`), an unknown identifier is an error; every useful answer ends with « Source : Totem Avisé — <lien> » (`withAttribution` in `src/lib/mcp/result.ts`). **Usage counter:** `src/lib/mcp/usage.ts` writes to `ai_bot_hits` (`kind: "mcp"`, `bot` = assistant token, `surface` = `mcp-<tool>` or `mcp-fiche:<id>`), after the response, never the query text or IP; read it with `scripts/check-ai-bots.ts`. Listing packet: `docs/agents/connector-listing.md`. **Own rate limit (12 Dec 2026)**, in the middleware before the generic bucket (`src/lib/mcp/rate-limit.ts`): per IP 240/min for a known assistant connector User-Agent (shared egress), 60/min for anything else, plus a global 600/min per instance; expired IP entries are cleared at the first request after a window (policy § 3.6 says so); refusals are JSON-RPC errors in French with `Retry-After`. Kill switch `MCP_SERVER="off"` → 503 for every request — **ON since 29 Dec 2026: the connector is paused (and `/assistants-ia` hidden) until TMDB answers in writing about AI use; don't reopen it without Xavier.** **ChatGPT plugin package (17 Dec 2026):** `integrations/chatgpt/` (`plugin.json` + `mcp.json` + icon, pinned by `chatgpt-plugin-package.test.ts` against OpenAI's limits and the live tool names), ZIP via `bash scripts/build-chatgpt-plugin.sh` → `dist/`; domain verification at `/.well-known/openai-apps-challenge` (env `OPENAI_APPS_CHALLENGE`); every tool sets `readOnlyHint`/`destructiveHint`/`openWorldHint` explicitly. Steps left: `docs/agents/connector-listing.md` § 7. |
| AI-assistant connector page | `src/app/assistants-ia/` (content in `assistants-ia.data.ts`, pinned against the live server contract by tests). Names Claude / Le Chat / ChatGPT as places to use Totem — the one exception to the naming rule (approved by Xavier, 7 Nov 2026; see « AI Assistant Role »). Still **admin-only (404) until `AI_CONNECTORS_PAGE_PUBLIC=true`** (`src/lib/ai-connectors-flag.ts`), so Xavier chooses when it goes live; out of the sitemap until then. Never says which AI Totem uses internally. |
| AI bot/referrer telemetry | `src/lib/ai-bots.ts` + `src/app/api/track/ai-bot/route.ts` (fed by middleware; `scripts/check-ai-bots.ts` to inspect) |
| IndexNow (Bing & co.) | `src/lib/indexnow.ts` (pure: key, window, batches, statuses) + `src/lib/indexnow-run.ts` (I/O) + `GET /api/cron/indexnow` — key file `public/<INDEXNOW_KEY>.txt` (public by design; a test pins file = constant). Sends only changed pages: public fiches whose `contentUpdatedAt` moved (same rows and URLs as the sitemap) + blog articles published or republished, since the end of the last window sent (`details.windowEnd` of the last success; ≤ 7 days back, ≤ 10,000 URLs per run, a bulk update's shared timestamp is never split). Production only, kill switch `INDEXNOW="off"`, `?dryRun=1` (no send, no `cron_logs` row), `?sinceHours=N` (≤ 720) for a one-off catch-up. Google ignores IndexNow; the sitemap stays its source. |
| Search Console by country (francophone yardstick) | `src/lib/gsc-countries.ts` (pure) — « Par pays (francophonie) » section of the weekly `seo-striking-distance` email: impressions, clicks, CTR, average position for France, Belgique, Suisse, Canada (GSC can't separate Québec), Luxembourg, then Monaco / Maghreb / francophone Africa when present, overseas France and « Autres pays », with last week's figures read back from `cron_logs.details.countries`. Its own GSC query (country dimension only, complete totals); a failure prints « indisponible » and never fails the run. |
| Regional official ratings (Québec) | Table `media_regional_ratings` (migration `sql/017_media_regional_ratings.sql`, applied 19 Dec 2026 with Xavier's OK: 3,288 films imported, 3,287 since Tendres Cousines was deleted the same day, 805 Québec titles): one row per (film, region), the official rating of another francophone region as its body publishes it — **never an age of ours, and it never moves `expertAgeRec`** (Québec much stricter than our age → Age Keeper review, `docs/agents/age-keeper.md`). Pure helpers `src/lib/regional-ratings.ts` (labels, `buildQuebecRatingView`, `quebecSourceUrl` — https on the répertoire host only, `ficheAlternateNames`, md line), loader `src/lib/regional-ratings-data.ts` (`loadQuebecRating`, films only, a failed read returns null). Fiche line `src/components/media/QuebecRatingLine.tsx` in both layouts (classic hero `regionalNote`, V3 under the meta line): « Au Québec : <titre québécois> · Général (déconseillé aux jeunes enfants) · classement officiel », linking the film's page in the répertoire; the ministry is not named (renamed in 2026, the link is the source), and the French chip then reads « classif. officielle en France ». The Québec title also feeds the JSON-LD `alternateName`, the site title search (`QUEBEC_TITLE_JOIN` / `NAME_EXPRS_WITH_QUEBEC` in `search-normalize.ts`; on a tie our own title wins, so « origine » lists the French film « Origine » before Inception), the MCP `searchCatalog` and exact verdict lookup, and the md layer. Source: CC0 open dataset, decisions up to 17 Feb 2025; refresh with `scripts/quebec/README.md`. |
| Parents' Guide data + pages | `src/lib/game-guides.ts` + `src/app/jeux/guide/[key]/page.tsx` (admin-gated via `src/lib/game-guide-flag.ts`). No guide for GTA (withdrawn 27 Nov 2026, the blog article covers it). An adult-rated game's guide is framed « votre enfant y joue déjà : quoi savoir et régler » and sets `playTogether.heading` (« Poser un cadre ensemble » on Call of Duty) so the block never invites the parent to play it with the child. |
| Guide freshness audit | `src/lib/game-guide-freshness.ts` |
| Guide freshness admin panel | `src/components/admin/panels/GameGuidesPanel.tsx` (`/admin/operations#guides`) |
| Espace pilotage (Steph) — pages | `src/app/steph/` (`page.tsx` tableau de bord, `projet/` deck, `carte/` mindmap) |
| Espace pilotage — données | `src/lib/steph/dashboard-data.ts` (`fetchStephDashboard`, `classifyTask`, `computeWeather`) |
| Espace pilotage — glossaire des crons | `src/lib/steph/pipeline-glossary.ts` (`PIPELINE_TASKS`, `describeTask`) |
| Espace pilotage — contenu éditorial | `src/lib/steph/knowledge.ts` (`DECK`, `MINDMAP`) |
| Espace pilotage — composants | `src/components/steph/` |
| Marketing playbook | `docs/marketing/claude_mkt.md` |
| Launch checklist | `docs/marketing/launch-checklist.md` |
| Market analysis | `docs/marketing/market-analysis.md` |
| Blog .docx drop folder | `blog/` |
| Sanity config | `sanity.config.ts` |
| Sanity CLI config | `sanity.cli.ts` |
| Sanity env constants | `src/sanity/env.ts` |
| Sanity client | `src/sanity/client.ts` |
| Sanity image helper | `src/sanity/image.ts` |
| Blog post schema | `src/sanity/schemas/post.ts` |
| Sanity Studio page | `src/app/studio/[[...tool]]/page.tsx` |
| Blog listing page | `src/app/blog/page.tsx` |
| Blog post page | `src/app/blog/[slug]/page.tsx` |
| Blog card component | `src/components/blog/BlogCard.tsx` |
| Portable Text renderers | `src/components/blog/PortableTextComponents.tsx` |

---

## Blog (Sanity CMS)

The blog lives at `totemavise.com/blog` and covers family digital wellness topics (screen time, movies, games, parenting). Content is managed via **Sanity CMS**.

**Sanity project:** `9cylu9mu` (dataset: `production`)

### Content workflow
1. Writer drops `.docx` files in the `blog/` folder at project root
2. Claude reads the `.docx`, extracts content (headings, text, images, formatting)
3. Claude publishes to Sanity via API using `SANITY_API_WRITE_TOKEN`
4. Blog pages auto-update via ISR (5-min revalidate)

Alternative: write directly in Sanity Studio at `totemavise.com/studio`

### Importing / publishing the `blog/NN-*.md` drafts
- **One importer: `scripts/publish-blog.ts`** (pure logic + tests in `src/lib/blog-import.ts`). Ids: `drafts.post-<slug>` (default) / `post-<slug>` (`--publish`, which also deletes the draft like Studio's « Publier »). The old `import-blog-drafts.mjs` (`drafts.blog-<slug>`, `SANITY_API_TOKEN`) is gone; its leftovers are reported, `--delete-legacy` removes them.
- **Dates are explicit, never computed, never in the past by default**: frontmatter `publishedAt: "2026-11-17"` (= 08:00 Paris) or `--date`; a past day is refused unless `--allow-past`; a post already live keeps its date on re-publish. `--publish` requires `--only` (never the whole folder), and refuses a post linking to a `/blog/<slug>` that isn't live or published in the same run (12 ↔ 09). Always `--dry-run` first.
- **Scheduling works**: every public query gates on `publishedAt <= now()` (`PUBLIC_POST`), so a live doc dated in the future stays invisible until then.
- **Images**: `heroImage` + `heroAlt` (+ `heroCredit`) in the frontmatter → uploaded as `mainImage` (see `blog/images/README.md`; the image request for the generator, no faces / no text, is `blog/images/demande-images-gpt.md`). Without one, every surface (cards, article cover, OG, JSON-LD) uses the branded placeholder `/api/blog/card/<slug>` (`next/og`, title read from the PUBLISHED post only — never from the URL, never a draft's title).
- **Launch gates (no deploy needed)**: `/blog` is indexable from `BLOG_INDEX_MIN_POSTS` (2) visible posts and noindex on a Sanity outage (reported to Sentry, « momentanément indisponibles » state, never the empty state); « Conseils » appears in header/footer once ≥ 1 post is live (`getLiveBlogSlugs`, cached 5 min, 2.5 s timeout, never throws); film fiches link « Comment lire cet âge ? » to `AGE_GUIDE_POST_SLUG` once it is live.
- **Blog links from the catalogue (approved by Xavier, Nov 2026 — the fiches get ~10× the blog's search traffic):** every fiche (classic and V3) carries at most ONE « À lire aussi » article card, server-rendered under the age / analysis block (in `<Suspense>`, never in the hero), picked by the pure `blogLinkForFiche` (`src/lib/blog-links.ts`, tests in `src/lib/__tests__/blog-links.test.ts`) and rendered by `src/components/blog/FicheBlogLink.tsx`. Films/series: a frightening title → `films-qui-font-peur-enfant-pret`, a family film (age ≤ 10 + Animation/Familial/Comédie) → `soiree-film-en-famille`, otherwise `bon-age-film-enfant` — **never an article the page already links** (the age-guide link usually is `bon-age-film-enfant`, so most other films get nothing). « Frightening » has no numeric metric behind it: it is the fear axis = fear warnings (« Scènes effrayantes ou angoissantes », « Images dérangeantes », « Suspense ou tension intense », « Clowns effrayants », counted only above `WARNINGS_MIN_CONFIDENCE`) + 2 for the tone tag « Effrayant et angoissant »; a Horreur/Épouvante/Fantastique title needs an axis ≥ 2, any other title needs the fear tone (one « scènes effrayantes » flag keeps Le Grinch on the family article). Games: GTA titles → `gta-6-phenomene-comment-en-parler` **all year** (it replaced the GTA VI parents' guide, withdrawn by Xavier on 27 Nov 2026: for an 18+ game the guide format — gold button, « Jouer ensemble », console steps — read as « how to let your kid play »), games on the gift page (`isNoelGiftGame`) → `jeux-video-noel-selon-age` in `isChristmasSeason` only, others nothing. Only live slugs (`getLiveBlogSlugs`), so a scheduled article appears on its publication day by itself. `BLOG_ARTICLES` holds slug → real title (pinned against the `blog/NN-*.md` frontmatter by a test) + a one-line teaser: **add a new article there** to make it linkable. `/films` and `/jeux` end with a « Conseils pour les parents » strip (`src/components/blog/ParentTipsStrip.tsx`): live film articles on `/films`, live game articles on `/jeux` (the gift article in season only, the GTA article all year).

### Blog post schema (Sanity)
- `title`, `slug`, `author`, `publishedAt`, `category`, `excerpt`, `mainImage`, `body` (Portable Text), `seoTitle`, `seoDescription`
- Categories: "Temps d'écran", "Films & séries", "Jeux vidéo", "Parentalité numérique", "Guides pratiques", "Actualités"

### Blog SEO
- Each post has JSON-LD `Article` structured data
- `generateMetadata()` for dynamic title/description/OG image
- Blog posts included in sitemap (published only, no drafts)
- ISR with `revalidate = 300` (5 min)

### Required env vars (Sanity)
```
NEXT_PUBLIC_SANITY_PROJECT_ID=9cylu9mu
NEXT_PUBLIC_SANITY_DATASET=production
NEXT_PUBLIC_SANITY_API_VERSION=2024-01-01
SANITY_API_WRITE_TOKEN=xxx          # For publishing via API (not needed for public reads)
```

---

## Automation & Cron Jobs

### Vercel Cron (1 free job) — `vercel.json`
- **Daily 8:00 AM UTC — Heartbeat** (`/api/cron/heartbeat`). Watchdog for the GitHub-Actions pipeline below, on Vercel's own infra so it survives a total GH-Actions outage (the daily supervisor can't — it *is* a GH-Actions job). Since 27 Nov 2026 (after GitHub delayed or dropped scheduled runs by 6–9 h on 22–23 Nov while the old « no canary in 30 h » rule said « success »), it checks **every** scheduled job of `HEARTBEAT_JOBS` (`src/lib/heartbeat-schedule.ts` — exact cron string + dispatch task per job, pinned to `cron.yml` by a test, `activatedAt` read from `EXPECTED_TASKS`): a job is **missed** when it has no `cron_logs` row since its most recent scheduled fire (+ 60 min grace, so the 07:47 supervisor is checked on yesterday's fire). The summary names each missed job (« Pas encore passés aujourd'hui : import (prévu 03:07), enrich (04:11) »), `details.missing` = the task list. **Status** (`heartbeatStatus`; « late » vs « overdue » since 21 Dec 2026, Xavier's choice instead of the token, after 23 failure emails in 24 mornings): `error` (failure email) when the pipeline is down (nothing at all in 30 h → the old « Pipeline GitHub Actions HORS SERVICE » wording), a dispatch failed, or a daily job is **overdue** — no `cron_logs` row in the 24 h before its most recent fire (`LATE_TOLERANCE_HOURS`), a whole cycle without it (« SANS PASSAGE DEPUIS PLUS D'UN JOUR : import (dernier passage 19/12 09:03) ») — and this run did not re-dispatch it (no token, kill switch, cap, or already re-dispatched < 20 h ago); `partial` (no email) when the missed daily jobs are only **late** — they ran in their previous cycle, GitHub just hasn't started today's run (« en retard seulement (passés au cycle précédent) ») — or were re-dispatched (« Relancés sur GitHub : … »), or only weekly / every-2-days / monthly jobs were missed. A job never run whose previous cycle predates its `activatedAt` is only late. `details.overdue` = the overdue tasks; `details.missed[]` carries `lastRunAt` + `overdue`. **Then it re-dispatches the missed jobs** through GitHub's `workflow_dispatch` on `cron.yml` (`src/lib/heartbeat-dispatch.ts`): explicit allow-list (import, release-status, enrich, news-discover, supervisor, homepage-watch, games-top-names, family-content-agent; seo-striking-distance and debt-digest only on their day — each one's double-run note is in the file; **never** totem-eval or game-facts), ≤ 6 per run, never the same task twice in 20 h (read from the previous heartbeats' `details.dispatched`), production only, kill switch `HEARTBEAT_AUTODISPATCH="false"`, needs `GITHUB_DISPATCH_TOKEN` (setup: `docs/agents/heartbeat-token.md`). Results in `details.dispatched` `[{task, ok, status}]`; a failed dispatch never fails the heartbeat. **Late scheduled run guard** (GitHub has been starting scheduled runs 6–20 h late every day since 10 Nov 2026, so the re-dispatched job would otherwise run twice): `cron.yml`'s `late-guard` job runs on `schedule` events only, calls the read-only `GET /api/cron/already-ran?schedule=<cron>` (`src/lib/late-run-guard.ts`: a task that logged a `success`/`partial` row since the most recent slot of that schedule is listed) and each allow-listed job's `if:` drops its schedule branch when its task is listed (`needs: late-guard` + `!cancelled()`, pinned by `late-run-guard.test.ts`). Manual dispatches (heartbeat's included, and `all`) never consult it; it fails open (no answer = run). **A skipped run writes nothing to `cron_logs`** — the guard's GitHub log is the trace — so the supervisor and the heartbeat never count a skip as a run. This is the only free Vercel cron slot — don't add a second.

### GitHub Actions (`.github/workflows/cron.yml`)
Automated maintenance, all jobs use `CRON_SECRET` Bearer auth.

| When (UTC) | Tasks |
|---|---|
| Daily 3:07 AM | Import new movies/TV from TMDB (`weekly-import`) + new games from IGDB (`weekly-games-import`, popularity-floored) + CNC ratings import. TMDB dedup keeps actual new items per run to ~10-20. **Release-status refresh** (`release-status`, own job): re-reads on TMDB the pre-release status (« Post Production »…) of titles whose date has passed (daily) or that have no date (weekly) — the enrichment gate excludes those statuses, and imports wrote them once, so released films stayed provisional forever. |
| Daily 4:11 AM | Enrichment (10 movies + 10 TV + 10 games) + Deep enrichment (3 items) + Quality score recompute (scores all items, **writes only the rows that changed** — it used to rewrite all ~12k and bump `updated_at` nightly) |
| 4×/day (:17 past 00/06/12/18) | News discovery (`news-discover`) — synthesized news briefs |
| Saturday 5:19 AM | TMDB ratings backfill (loops until drained; also re-reads released films and series **whatever their vote count** until 500 votes — weekly for the first 90 days, then every four weeks up to day 365 (`recentReleaseVotesWhere` in `src/lib/tmdb-refresh.ts`) — plus a one-time catch-up of zero-vote rows never re-read) + Streaming platform updates + Similarity scores (full mode, 50/batch ×20, **rotation**: least recently computed first, never-computed first — no offset) + **Age-floor sweep** (`age-floor`) — deterministic, idempotent, re-floors any title whose age drifted below its content-justified minimum since last write (zero LLM cost). Manual dry-run review via the standalone `age-floor` dispatch task. |
| Tue + Fri 5:27 AM | Weekly dossier (`weekly-dossier`) — long-read synthesis |
| Monday 6:37 AM | Family content editorial agent (`family-content-agent`) — priorities email |
| Monday 6:53 AM | **Games top names (`games-top-names`)** — makes sure every seed of the `/jeux/quel-age` pillar (`topGames.data.ts`) exists in the catalogue. Searches IGDB on each seed's **preferred editions first** (`catalogueTitles`, in order, exact name only — so Mario Kart World is imported rather than another hit on Mario Kart 8 Deluxe; `seedLookups` in `src/lib/game-seed-match.ts`), then on its **aliases** (never the display name), mobile platforms included, and picks strictly (`src/lib/game-seed-match.ts`: the alias itself or alias + subtitle/edition, most-rated first) — a seed with no real match is reported « introuvable », never replaced by IGDB's first fuzzy hit. A seed whose remake or successor carries the original's exact name sets `releasedFrom` (Ocarina of Time remake; Overwatch since 23 Nov 2026, after the 2016 « Overwatch » made the run report the seed « déjà présent » and Overwatch 2 was never imported): only entries released from that day can be picked, and the pillar uses the same window only to settle a tie between two rows with the same title (`matchCuratedGame`). Pinned seeds (`forcedId`) are only checked for existence. New fiches then wait for the daily enrichment before the pillar shows them. |
| **Wed 6:13 AM** | **Debt digest (`debt-digest`)** — weekly tech/data-debt email: cron health, catalog gaps (unenriched / no poster / no age rec / low quality / no topics, manga excluded), editorial queue. Read-only. |
| **Thu 6:23 AM** | **SEO striking distance (`seo-striking-distance`)** — pulls GSC pos. 8–20 queries + emails them. **Write-side ON by default** (since 2026-07-10; kill-switch `SEO_AGENT_AUTOFIX="false"`, per-run `?dryRun=1`): per target fiche, creates internal-link maillage (`source:"EXPERT"` `MediaSimilarity` edges — fills thin pages AND guarantees top-of-rail EXPERT presence on popular pages; protected from the Saturday recompute), rewrites `synopsisFr` when the query keyword is absent (enriched fiches only), and sets the `seoTitle` `<title>` override (also on provisional fiches with an age — shown only once the analysis keeps that age, `storedSeoTitleUsable`). Display name (H1/cards) never auto-edited. `src/lib/seo-autofix.ts`, the shared text model (`src/lib/openai-text-model.ts`) for synopses only, max 12 synopses + 12 titles/run. **Second pool « déjà bien placées, peu cliquées » (6 Dec 2026):** pages at average position < 8 with ≥ 1,000 impressions and CTR < 2 % in the window (aggregated per page from the same rows, off-topic queries dropped first; `selectTopPositionPages`, constants `TOP_POSITION_*`, ≤ 30 pages) get the canonical `seoTitle` ONLY — no maillage, no synopsis, no model call (`runTopPositionTitles`). Same `decideSeoTitle` rules (never overwrites a canonical title, provisional fiches with an age allowed, display title answering the query is no reason to skip); it runs first and draws from the same 12-titles cap, so striking titles past it wait a week. Email section « Déjà bien placées, peu cliquées : titres posés », `cron_logs.details.outcomes.topPositions` + `details.topPositionTitles`. **A dead model is not green (27 Nov 2026):** when ≥ 50 % of the attempted synopsis rewrites come back `ai-failed`, the run logs `partial`, the email opens with « Réécritures de synopsis en échec : N/M — modèle indisponible ? » (sent even with no striking query) and `outcomes.synopsisModel` = `{attempted, failed, degraded}`. **Guards (21 Nov 2026, widened 27 Nov):** a rewritten synopsis that quotes the query in « » / "", uses meta-SEO wording (`META_SEO_PATTERNS`: contenu, suggestions, requête, les familles qui cherchent, « familles cherchant / à la recherche » with or without an article, « trouveront ici »…) or pastes an age query verbatim is refused (old synopsis kept, `refused` + reason in the email and `outcomes.refusals`). Piracy wording in the model's text is checked by `hasNavigationalWording` (whole words: streaming, télécharger, torrent, vostfr, vf, ddl, uptobox, voir/regarder en ligne, voir/regarder gratuitement — plain « en ligne » / « complet » pass; 4 Dec 2026, after « en local ou en ligne » refused Mario Kart 8 Deluxe), never by the query list `isJunkQuery`; a bare year in the query (« pilya 2004 ») is not a missing synopsis keyword (`synopsisQuery`). **`seoTitle` is deterministic since 27 Nov 2026 (no model call):** « <Titre> — âge conseillé : dès N ans » (`buildCanonicalSeoTitle`, « tous publics » for 0), falling back for long names to « — âge : dès N ans » then « — âge dès N ans » (first ≤ 52 chars, 4 Dec 2026; the default `<title>` tries the same two before « — Dès N ans »), with the release year when a same-type homonym exists (« Scrooge (1970) — … », `hasHomonym` in `src/lib/homonyms.ts`); no keyword requirement; a stored title in any of the three forms for the current age is never overwritten (`isCanonicalSeoTitle`), the legacy « <T> — dès N ans » is upgraded; only when even the shortest form exceeds 52 chars is it left alone (`too-long`, default `<title>` applies) — `decideSeoTitle`. **Off-topic queries** (`OFF_TOPIC_QUERIES`, exact normalized: « xxx », « xxx.com », « empire waist » — 3,307 of the 7,376 « impressions en jeu » on 4 Dec 2026) leave every pool and `totalImpressionsAtStake`, and are listed « hors sujet (exclues) » in the email and `details.offTopicExcluded`. An empty or failed model answer is `ai-failed`, never a refusal. `cron_logs.details.refusalsDetail` keeps up to 30 refusals `{title, query, lever, reason, draft ≤ 300 chars}` so the guards can be judged from the row. **The email reports the top 25 queries, but the write-side works from a deeper pool** (`MAX_ACTIONABLE` = 150 queries → `MAX_TARGETS` = 60 fiches/run): the top ~20 fiches saturate after a few weeks (maillage at ceiling, keyword covered in synopsis + `seoTitle`) and the agent must reach past them to keep finding work. A run with 0 writes is normal once the target set is saturated — the email and `cron_logs.details.outcomes` now report `targetsExamined` / `saturated` / per-lever tallies so "rien à faire" is distinguishable from "toutes les écritures refusées". |
| **1st of month, 6:33 AM** | **Guides parents freshness (`game-guides-check`)** — monthly review reminder for the `/jeux/guide/[key]` "état du jeu" blocks. Reports how old each human `verifiedOn` is and whether the publishers' official links still resolve (HEAD, retried as ranged GET), then emails one re-read list. **It does not re-verify facts** — deliberately no LLM "is this still true?" pass, which fails silently and confidently. `status:"partial"` is the expected state when a block is due or a link 404s (both are human to-dos), hence `allowRepeatedPartial`. `?dryRun=1` reports without emailing **and skips the `cron_logs` write**, so an on-demand check never refreshes "last run" and hides a skipped month. Same endpoint backs the **"Vérifier les guides"** button at `/admin/operations#guides` (auth via `isCronOrAdminAuthorized`) — one implementation, so the button cannot drift from what runs on the 1st. `src/lib/game-guide-freshness.ts`. |
| Daily 4:11 AM | **Retention sweep (`retention-sweep`, own job, 12 Dec 2026)** — `src/lib/retention-sweep.ts`: deletes account-less Totem conversations 12 months after the last message, « Recherche magique » rows after 90 days, unsaved shared boards whose 30-day link expired (cascades: messages → feedback, board → votes). What privacy policy § 7 promises; before, only opportunistic 1-in-50 sweeps ran. Counts only in `cron_logs`; any failed category → `error` (failure email); idempotent, so no late-guard; also runs on `task=enrich` (what the heartbeat re-dispatches). |
| Daily 7:47 AM | Cron supervisor (`supervisor`) — health check + limited safe auto-remediation + digest email when anomalies |
| Daily 7:47 AM | **IndexNow (`indexnow`, own job, 17 Dec 2026)** — sends the fiches and blog articles changed since the last send to the IndexNow engines (Bing, whose index also feeds DuckDuckGo and Copilot; Yandex, Seznam, Naver, Yep). Same slot as the supervisor, after the night's import and enrichment; also runs on `task=supervisor` (what the heartbeat re-dispatches); no late-guard (the cursor only moves on a success). Any refused batch → `partial`, all refused (e.g. 403 key) → `error` (failure email). See « IndexNow » in Key File Paths. |
| **Every 2 days (odd days) 5:41 AM** | **Homepage watch (`homepage-watch`)** — compares the V2 homepage with the week's releases and buzz: French now_playing + releases ≤ 7 days, TMDB trending films/series relevant in France (new seasons spotted from the last-episode date, but dated by the SEASON premiere — a weekly show always has an episode « this week » and used to look like a launch out today, `newSeasonTiming`), IGDB fresh releases + trending launches, primary titles of the last 7 days' news. Reads what the page shows through the page's own functions (spotlight band, cinema rail at the default cap 14, games row with the page's own uncapped query `GAMES_RAIL_FILTERS`) and classifies each title: on the homepage (section, position) · missing from the catalogue · not analysed / no age · **excluded by the default age cap** (never a game since 27 Nov 2026: the games row has no cap) · analysed but absent. **Writes ON by default in production only** (kill switch `HOMEPAGE_WATCH_AUTOFIX="false"`, `?dryRun=1` = no write, no email, no `cron_logs` row): imports up to 8 missing titles through the existing import functions (`createMovieFromTmdb` / `createTvFromTmdb` / `createGameFromIgdb` — the agent never writes an age) and replaces its own band pins (**≤ 6** so the band's fallback keeps 2 slots, ≤ 3 per type, 14-day expiry; admin pins untouched), ranked by signal × recency (`watchPinPriority`: a launch out ≤ 14 days ×1.5, ≤ 30 days ×1.25, 31–45 days ×0.8), with **at most 2 titles rated 16+ counting the live admin pins** — the strongest 16+ launches **that the interleave actually reaches** get the slots (fixed 27 Nov 2026: the slots used to be handed out before the interleave, so a third series that could never be pinned held one and GTA VI was skipped while only MobLand was pinned), the others are skipped for the next candidate and listed in the report (« Non épinglés : plafond de 2 titres 16 ans et plus », `titles[].matureCapSkipped` in `cron_logs`), not counted as work left. `cron_logs.details.titles[]` also records `releasedDaysAgo`, `signal`, `isNew` and the pin `priority` (`watchTitleLog`) — before 27 Nov they were never logged, so every title read back `releasedDaysAgo: null`. The IGDB « jeux sortis récemment » source is ranked by `gameLaunchScore` (rating count × recency), not by lifetime rating count: on 23 Nov 2026 the count-only order put Enshrouded (15 Oct, early access since 2024) above the Ocarina of Time remake (5 Nov). Email + `cron_logs.details.outcomes`; the first line says « RIEN À FAIRE », « vérification incomplète » or « ÉCHEC » (sources / writes). |
| **Sunday 5:51 AM** | **Totem bench (`totem-eval`)** — evaluates the chat assistant on the live router (paid model calls, ~$1–2/run). Not part of `all`; manual dispatch picks the model (`eval_model`) and `dry_run` lists the scenarios + cost estimate for free. `status:"partial"` = some checks failed (a measurement, not a job failure). |

**Total enrichment:** ~210 items/week via the OpenAI text model `gpt-6.1-terra` (`OPENAI_TEXT_MODEL`, effort `OPENAI_TEXT_REASONING_EFFORT` = « none » by default; cost to be re-measured with `scripts/compare-text-models.ts --price`). **A dead model is not green (27 Nov 2026):** `/api/admin/enrich` logs `error` (failure email) when every item that reached the model failed at the model call (API error, timeout, empty or invalid JSON) and `partial` from 50 % (`enrichRunStatus`, `details.modelAttempts` / `modelFailures`); before, a dead model only ever logged `partial`. A DB error alone stays `partial`. The synopsis audit follows the same rule on rows left without a verdict (`auditRunStatus`). With a dead model the nightly loop therefore sends several failure emails (one per enrich / audit call).

**Manual trigger:** Actions tab > "Scheduled Maintenance" > Run workflow (select specific task — includes `debt-digest`)

**Activity monitoring & feedback loop:** Every cron logs to the `cron_logs` table (`logCronRun`), visible in the admin dashboard at `/admin/operations` ("Jobs automatiques"). On `status:"error"` an immediate failure email is sent (`sendCronFailureAlert`, suppressible via `CRON_ALERT_MODE=digest`). The daily **supervisor** (`src/lib/cron-supervisor.ts`) detects missing/stale/error/repeated-partial tasks against `EXPECTED_TASKS`, attempts up to 3 safe remediations (`CRON_SUPERVISOR_REMEDIATE=false` to disable), and emails one digest. The weekly **debt digest** (`src/lib/debt-digest.ts`) covers the slower-moving data/content debt the supervisor doesn't. `scripts/check-cron-health.ts` dumps recent `cron_logs` from the CLI (`npx tsx scripts/check-cron-health.ts [task]`). When adding a new cron: register it in `cron.yml`, its route in `CRON_JOB_ROUTES` (`src/lib/cron-credential.ts` — otherwise the call gets 401; a test checks the list against `cron.yml` and `vercel.json`), in `EXPECTED_TASKS` (cron-supervisor.ts) **with `activatedAt: "YYYY-MM-DD"` (registration date — without it, a task whose first scheduled fire is still ahead alarms « missing » on every daily supervisor run until it first fires)**, in `KNOWN_CRON_TASKS` (admin-kpis.ts), in `HEARTBEAT_JOBS` (`src/lib/heartbeat-schedule.ts`, exact cron string + dispatch task — a test fails on any unwatched `schedule:` line; add it to `DISPATCH_ALLOW_LIST` only if a double run is harmless — and then give its job the `late-guard` wiring, a test checks both), and — if it has a weekly+ cadence worth surfacing — in `CRON_STALE_HOURS` (debt-digest.ts).

### Required GitHub Secrets (environment: Production)
- `SITE_URL` — Vercel production URL (e.g. `https://your-app.vercel.app`)
- `CRON_SECRET` — Same value as Vercel env var

**Important:** Secrets are scoped to the `Production` environment. Each job in `cron.yml` must declare `environment: Production` to access them. All `curl` commands use `-L` flag to follow Vercel HTTP→HTTPS redirects.

---

## Homepage Content Rotation

Homepage sections (ExpertPicks, FeaturedMovies, StreamingSection) use **week-seeded deterministic shuffling** so content rotates every Monday without manual intervention.

- `src/lib/seeded-shuffle.ts` — Mulberry32 PRNG + Fisher-Yates + ISO week seed
- `shuffle=weekly` query param on `/api/db/movies` and `/api/db/streaming`
- **NewArrivals** stays recency-sorted (no shuffle)

---

## "En ce moment au cinéma" (Now Playing)

The homepage cinema section and `/films?sort=cinema` use the **TMDB `now_playing` API** (`region=FR`) as the source of truth for French theater listings.

- **API route:** `/api/cinema` — Calls TMDB live (1-hour cache), cross-references with DB for age recommendations
- **Component:** `src/components/home/NowInCinema.tsx` — Shows 7 items (1 row)
- **Important:** Do NOT use `releaseDate` filtering as a proxy for "now playing". TMDB's `now_playing` endpoint with `region=FR` is the only accurate source.
- Movies in TMDB now_playing but not yet in the DB still show (with TMDB poster) and now carry a **provisional age** estimated from TMDB `genre_ids` (so the cinema age filter isn't empty), badged "à confirmer" until imported/enriched. See "Provisional age ratings".
- **Order = French relevance, not global popularity** (since 21 Nov 2026): `ln(1+popularity)` × 1.6 for a French production × freshness (released ≤ 14 days 1.35, avant-première 1.15, ≤ 56 days 1, older 0.8, no date 0.7) + `0.3·log10(1+votes)` — `rankCinemaForFrance` in `src/lib/cinema-policy.ts`. Raw TMDB popularity is worldwide and buried French releases (« Astérix : Le Royaume de Nubie » sat last). Six now_playing pages (a failing page is skipped). Besides European languages, anime features (ja/ko/zh animation) and non-European hits with ≥ 1000 votes are kept.

---

## "Voir tout" Link Pattern

All homepage "Voir tout" links must pass the relevant filters to the target page so the user sees consistent content. Pattern:

| Section | Target | Key Params |
|---|---|---|
| Derniers Ajouts | `/films?sort=newest` | `sort` read by films page |
| En ce moment au cinéma | `/films?sort=cinema` | Uses `/api/cinema` (TMDB now_playing) |
| Films pour les enfants | `/films?maxAge=7` | `maxAge` read by films page, passed to FilterSidebar |
| Streaming section | `/films/recherche?platforms=...&maxAge=10` | Params read by recherche page |
| Expert Picks | `/recherche` | General browse (no specific filter) |

When creating new homepage sections with "Voir tout", always ensure the target page reads and applies the URL params.

---

## Quality & Featured Content

- **`dataQualityScore`** — Measures data completeness (poster, synopsis, genres, age rating, content metrics). Used for filtering, NOT for ranking.
- **`tmdbRating` / `tmdbVoteCount`** — TMDB audience ratings stored internally. Used for quality sorting and featured selection. Never displayed to users (not the site's purpose) — and never published as structured data either: the fiche JSON-LD `AggregateRating` comes only from first-party reviews, from 5 reviews up (`src/lib/aggregate-rating.ts`), because Google's review-snippet guidelines forbid ratings aggregated from other sites.
- **Featured criteria:** `tmdbRating >= 6.5`, `tmdbVoteCount >= 200`, has poster, has age rating, French/English language, `dataQualityScore >= 50`
- **Tag thresholds:** Educatif requires `positiveMessages >= 5`, Modeles+ requires `roleModels >= 5` (raised from 4 to avoid false positives)

### Provisional ("WIP") age ratings

Imported films get an estimated `expertAgeRec` immediately (French CSA → foreign cert → genre heuristic — `src/lib/import-helpers.ts` `estimateProvisionalAge`), so recent/theatrical titles are visible without waiting for AI enrichment. A film is **provisional** when `!isEnriched && expertAgeRec != null` (surfaced as `isProvisional` on `TransformedMediaItem`/`MockMediaItem`, badged "Âge provisoire · à confirmer" via `ProvisionalBadge`).

- **Curated surfaces stay expert-only.** `fetchMovies`/`fetchSeries` keep the `isEnriched: true` gate by default; pass `includeProvisional: true` (API: `?includeProvisional=1`) to also surface provisional films. Enabled only on **search** (`/films/recherche`), **`/films?sort=newest`**, and the **cinema** view (off-DB now_playing films get an age estimated from TMDB `genre_ids` in `src/lib/cinema.ts`). Homepage rails, recommendations, and family-fit remain expert-only.
- **Smart filter (`/api/filter/smart`) is expert-only** (`isEnriched: true` in `buildSmartFilterWhere`): provisional films have no `ContentMetrics`, so per-member sensitivity scoring can't include them safely.
- **Imports populate platforms day-one** (`createMovieFromTmdb` calls watch-providers) so a freshly-imported Netflix film is filterable before the Saturday streaming cron. Provider strings are normalized via the shared `src/lib/streaming-providers.ts` (`"Netflix"`, not `"Netflix France"` — filter UIs must match).
- **Backfill** old null-age films via `POST /api/admin/backfill-provisional-age` (admin "Backfill âges provisoires" preset), estimating from stored `officialRating`/`genres` only. The same call also re-floors false "Tous publics" rows (`expertAgeRec: 0` + a mature genre → genre heuristic, see `floorTousPublicsByGenre`). Theatrical top-ups: admin "Cinéma (sorties en salle)" preset (`source=now_playing`).
- **`expertAgeRec: 0` is a rating, not a gap.** It means "Tous publics" and must render as `TP` / « Tous publics » (`src/lib/age-label.ts`), never as a blank badge — a blank badge reads as "not rated yet".
- **A TP certification may never end up more permissive than no certification at all.** An uncertified title falls through to `ageFromGenreNames`, which floors at 10; so if TP mapped straight to 0, holding a lenient CNC rating would make *our* recommendation looser than holding none. `floorTousPublicsByGenre` therefore floors any TP title whose genre heuristic lands at **10 or above** (`ALL_AGES_CEILING`), and only that: a title the heuristic already places under 10 is genuinely family-leaning and keeps its TP, so all-ages animation stays visible to the 2-4 filters. This supersedes the earlier mature-genre-only list (thriller / mystère / crime / guerre / horreur all score 13+, so they still clear the ceiling) — that list missed « Seppuku : l'honneur d'un samouraï » (Drame / Histoire) and « Klara et le Soleil » (Science-Fiction / Drame), both of which sat at TP while the heuristic put them at 12. Pinned by tests in `src/lib/__tests__/import-helpers.test.ts`.
- **The homepage family picks rail never leads with a provisional title.** `TopPicksRail` filters `isProvisional` out of its cinema pool — a film whose age is still a genre guess can't be a family recommendation. Provisional films stay in the factual "À l'affiche au cinéma" rail, badged "à confirmer".

---

## Family Profiles & Personalization System

Each user can have up to 10 **FamilyMember** profiles. Members accumulate data through multiple channels that feed into the recommendation engine.

### Data Model (`FamilyMember`)
- **Identity:** name, birthYear, avatarEmoji, interests[]
- **Genre prefs:** favoriteGenres[], dislikedGenres[]
- **Sensitivity (0-3):** violence, scary, sexual, language, substances
- **Positive content prefs (0-3):** positiveMessages, roleModels, educational
- **Avoid:** avoidTopics[]
- **Flag:** useCustomSettings (true = member-specific, false = inherit family defaults)

### Data Entry Points
1. **Preference Quiz** (`/profil/quiz/[memberId]`) — 7-step interactive wizard covering genres, sensitivity, positive content, and topics to avoid. Saves via `PUT /api/user/family/[id]/preferences`.
2. **Member Corner** (`/profil/membres/[memberId]`) — Tabbed page (Overview / Favorites / Preferences) where parents can edit identity, add interests, search & add media as LOVED reactions, and view reaction history.
3. **Preferences Modal** — Quick access from profile page (3-tab modal: Sensitivity, Genres, Topics).
4. **Reactions** — On every media detail page, parents record per-member reactions (WATCHED, LOVED, LIKED, OK, SCARED, BORED, TOO_YOUNG, TOO_OLD) via `FamilyReactions` component. WATCHED items are excluded from recommendations.
5. **Age Votes** — Thumbs up/down on expert age recommendations via `AgeVoteButton`. Shows community consensus badge at >5 votes and >70% agreement.

### Family Fit Scoring (`/api/media/[id]/family-fit`)
Computes a 0-100 fit score per family member for any media item. The weights are the **Phase-2 set** (canonical source: `FIT_WEIGHTS` in `src/lib/family-fit-score.ts` — sum = 1.0, pinned by a test):
```
finalScore =
    (ageScore         × 0.28)
  + (sensitivityScore × 0.22)
  + (genreScore       × 0.10)
  + (interestsScore   × 0.08)
  + (affinityScore    × 0.08)
  + (toneScore        × 0.05)
  + (positiveScore    × 0.04)
  + (avoidScore       × 0.05)
  + (personalizedScore× 0.10)
```
- **Age:** compares expertAgeRec vs member's age (dominant signal; mature gates live here)
- **Sensitivity:** compares media content metrics vs member tolerance
- **Genre:** overlap between media genres and member favorites
- **Interests:** overlap between media topics/themes and member interests
- **Affinity:** uses `MediaReaction` + `MediaSimilarity` table to find personal connections (e.g., "loved Paw Patrol TV → will love the movie")
- **Tone / Positive:** tone-tag fit and positive-content (messages, role models, educational) match
- **Avoid:** checks media topics against avoidTopics
- **Personalized:** cosine similarity vs the member's behavioral vector (reactions). Starts at 10% — enough to differentiate similar quiz answers, not enough to rescue a disliked-genre title (the hard gate runs first).

> **Hard gates run before the weighted sum:** a disliked genre or avoided topic floors the score (`genreScore === 0 || avoidScore === 0` ⇒ score clamps to ~10), and a mature-content penalty multiplier is applied for minors. The weights only rank candidates that already cleared the gates.

### Profile Completion Meter
Displayed on the Member Corner overview tab. Tracks 8 criteria totaling 100%: birth year (10%), custom avatar (5%), quiz completed (25%), sensitivity customized (15%), avoid topics (5%), 3+ reactions (15%), 5+ reactions (10%), interests (15%).

### Key Patterns
- Adding a media favorite = creating a LOVED reaction (reuses existing `POST /api/user/reaction`)
- Removing a favorite = deleting the reaction (`DELETE /api/user/reaction`)
- Interests are stored as `String[]` on FamilyMember (max 20, saved via `PATCH /api/user/family/[id]`)
- Quiz completion is detected by `useCustomSettings === true && favoriteGenres.length > 0`

---

## Profile Page (`/profil`)

The unified authenticated user hub. `/chez-vous` redirects here (kept for bookmarks). All auth callbacks and nav links point to `/profil`.

**Page sections (in order):**
1. Profile header — avatar, name, email, "Modifier le profil" dialog
2. Stats grid — reviews, favorites, watchlist, reactions
3. `FamilyRecommendationsSection` — per-member personalized recommendations (tabbed)
4. `FamilyMembers` — family member CRUD, links to member corners and quiz
5. `FamilyMovieNightSection` — multi-member movie night finder with match %
6. `UserListsPreview` — poster grid previews of favorites + watchlist (6 each)
7. Account settings — blur 18+ toggle, cookie prefs, delete account

**Note:** Recommendation components live in `src/components/chez-vous/` (historical, imported from Profile page).

---

## Espace de pilotage `/steph` (lecture seule)

A second, deliberately non-technical console living beside `/admin`. `/admin` is the
operator's cockpit (queues, re-run buttons, raw task ids); `/steph` is a **reading**
surface for a non-developer co-owner: plain French, no jargon, and **nothing on it
mutates data**.

| Route | What it is |
|---|---|
| `/steph` | Dashboard: a plain-language health verdict ("météo"), the four headline numbers, every cron task grouped into six families with a "what it does / why it matters" explainer, catalogue split, family funnel, engagement, and the human-decision queues (which link into `/admin`). |
| `/steph/projet` | 12-chapter written brief on what Totem Avisé is — identity, method, catalogue, audience, family account, the pipeline, acquisition, what's left to do, business model, and a house glossary. |
| `/steph/carte` | Interactive mindmap: 7 branches (identity, catalogue, audience, family account, pipes, acquisition, what's next), each node carrying an "En place / En cours / À faire" pill. SVG radial diagram on desktop, branch list on mobile, plus a "tout déplier" printable view. |

**Access.** `staffRoutes` in `src/middleware.ts` gates `/steph` for **ADMIN or MODERATOR**
(unlike `adminRoutes`, which stays ADMIN-only), each page re-checks the role server-side,
and `/steph` is in `PRIVATE_PATHS` (robots) with `robots: { index: false }` metadata. The
header shows a "Pilotage" entry for staff. Giving a collaborator a MODERATOR account is
the intended way to open `/steph` without handing over `/admin`.

**Three rules when editing this space**

1. **Numbers are never hardcoded in prose.** The deck marks live figures as
   `{ live: "catalogueTotal" }` in `knowledge.ts` and the page fills them from the DB —
   a briefing document whose numbers rot is worse than no document.
2. **The dashboard is built on `fetchAdminKpis()`**, not on parallel queries, so `/admin`
   and `/steph` can never disagree about the same figure.
3. **Staleness thresholds mirror `EXPECTED_TASKS`** (`src/lib/cron-supervisor.ts`).
   When you add a cron, add it to `PIPELINE_TASKS` too — a test
   (`src/lib/__tests__/steph-dashboard.test.ts`) fails if `/steph` would show a raw task id.

## Admin Dashboard

Located at `/admin`. Key sections:
- **Action items** — Pending corrections, content requests, low quality items, reports
- **Quick actions** — Search & add media, import presets
- **Stats** — Media counts, quality scores, language distribution
- **Jobs automatiques** — Cron job history with per-task stats, error rates, durations
- **Activity feed** — Recent admin actions
- **User analytics** — Top contributors, recent reviews
- **Advanced actions** — DB sync, backfill, quality recompute, streaming, similarity, screenshots

### Admin Operations (Operations Center)
| Operation | Endpoint | Notes |
|---|---|---|
| CNC Ratings Import | `POST /api/admin/import-cnc-ratings` | Case-sensitive API, filters European-lang films 6+ months old |
| AI Enrichment | `POST /api/admin/enrich` | `gpt-6.1-terra` (shared text model), ~60 topic tags, `force=true` to re-enrich |
| Similarity Compute | `POST /api/admin/similarity/compute` | `mode=full` recommended, batch=5 for 60s limit |
| Quality Recompute | `POST /api/admin/quality/recompute` | Recalculates dataQualityScore |
| Fix faux TP | `POST /api/admin/fix-default-tp` | Cleans false "Tous Publics" ratings |

### Known Gotchas
- **SimilaritySource enum**: Must be PascalCase `"SimilaritySource"` in PostgreSQL (Prisma expects this). Fix: `sql/fix_similarity_source_type.sql`
- **media_items uniqueness is `(tmdb_id, type)`**, never bare `tmdb_id` — TMDB film/série id namespaces overlap. The legacy single-column unique index was dropped 2026-08-28 (`sql/drop_legacy_tmdb_id_unique.sql`) after it silently blocked colliding TV imports for weeks (P2002 swallowed by a bare catch). Never re-add a bare-tmdb_id unique; numeric-id fallback lookups must stay `findFirst` + prefer a type filter.
- **Similarity timeout**: Full mode limited to batch=5 items to stay under Vercel 60s serverless limit
- **Tendres Cousines (1980, TMDB 73134) was deleted on 19 Dec 2026: never re-import it.** A Dutch court ruled in July 2026 that an excerpt is child sexual abuse material (Xavier's decision, details in `docs/agents/age-keeper.md`). No automatic import can bring it back (they read popular / now-playing / upcoming / family lists); only a manual import from `/admin/import` could.
- **Bookkeeping writes stay out of `updated_at`**: cursors (`streaming_checked_at`, `tmdb_checked_at`, `similarity_computed_at`) are stamped with raw `$executeRaw` UPDATEs (see `src/lib/streaming-sync.ts`), because Prisma's `@updatedAt` is applied client-side. Public freshness dates come from the trigger-kept `content_updated_at`.
- **Dashboard safeQuery**: `MediaCorrection`, `ReviewReport`, `ContentRequest`, `AdminActivity` tables may not exist — all wrapped in `safeQuery` fallbacks

---

## Environment Variables

Required for development:
```
DATABASE_URL, DIRECT_URL          # Supabase PostgreSQL (pooler mode)
AUTH_SECRET                       # NextAuth (was NEXTAUTH_SECRET)
NEXTAUTH_URL                      # Auth callback URL
GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET  # OAuth
TMDB_API_KEY                      # Movies & TV
IGDB_CLIENT_ID, IGDB_CLIENT_SECRET     # Games
GOOGLE_BOOKS_API_KEY              # Books
OPENAI_API_KEY                    # AI enrichment
OPENAI_TEXT_MODEL                 # Optional. Text model of enrichment / synopsis audit / TW backfill / SEO synopsis rewrites
                                  # (src/lib/openai-text-model.ts). Default "gpt-6.1-terra" (the GPT-5 family is shut down 11 Dec 2026).
                                  # Set it to roll back or try another id without a code change.
OPENAI_TEXT_REASONING_EFFORT      # Optional. reasoning_effort sent with that model. Default "none" (gpt-6.1-terra accepts
                                  # none/low/medium/high/xhigh and REJECTS the old "minimal"). "omit" = field not sent. A 400 on
                                  # the field is retried once without it (console.warn) and remembered for the process.
CRON_SECRET                       # Automated job auth
RESEND_API_KEY                    # Email (optional)
RESEND_NEWSLETTER_AUDIENCE_ID     # Resend audience ID for the /apercudecouverte-v5 newsletter signup (optional)
NEWSLETTER_PUBLIC                 # Set to "true" to open newsletter signup to all authenticated users. Default: admin-only beta.
TOTEM_PUBLIC                      # Totem Assistant rollout: unset = admin-only alpha (dock + /api/totem/* gated by ADMIN role) · "auth" = all logged-in users · "true"/"1" = fully public · "off"/"0" = KILL SWITCH (disabled for everyone, admins included — the cost emergency brake). "false" keeps meaning admin-only (historical). Mirrors NEWSLETTER_PUBLIC.
TOTEM_DAILY_USER_CAP              # Totem chat: max messages/day per authenticated user (default 50). Counted from persisted totem_messages rows → accurate across Vercel instances. The hourly limits (5/h anon, 30/h auth) are separate, in-memory.
TOTEM_GLOBAL_DAILY_CAP            # Totem chat: max messages/day across ALL users (default 1000) — global circuit breaker; when hit the chat answers 503 « Totem se repose » until UTC midnight. Cost telemetry: per-message token usage in totem_messages (sql/add_totem_message_token_usage.sql) + « Coût estimé » tile in /admin/totem.
HOMEPAGE_V2_PUBLIC                # Set to "true" to flip the V2 visual system (home-redesign homepage + catalogue layouts, site-wide V2 typography via [data-v2-type] in globals.css, and the monogram avatars) ON for everyone. Default: admin-only. Single switch with instant rollback — gate lives in src/lib/v2-flag.ts (v2Enabled). Mirrors TOTEM_PUBLIC. `?v=classic` still forces the classic page per-request.
GAME_GUIDES_PUBLIC                # Parents' Guide rollout (/jeux/guide/[key] + the gold button on game fiches).
                                  # Unset/anything else = ADMIN-ONLY (pages 404 for everyone else, button hidden).
                                  # "true" = the global switch only: a guide is public (and indexable, in the
                                  # sitemap) when the switch is on AND its key is in GUIDE_HUMAN_REVIEWS
                                  # (src/lib/game-guide-reviews.ts — a human read its docs/guides-verification.md
                                  # checklist; same date as its stateOfPlay.verifiedOn, test-enforced). Unreviewed
                                  # guides stay a real 404 (middleware) for non-admins. Default is closed on purpose:
                                  # a guide asserting a parental control that no longer exists does real harm.
                                  # Gate: src/lib/game-guide-flag.ts (isGuideReleased / guideVisible).
NL_SEARCH_PUBLIC                  # « Recherche magique » rollout — the natural-language search field in the V2 hero
                                  # + the /decouverte results page. EXACT TOTEM_PUBLIC semantics: unset = admin-only
                                  # (launch default) · "auth" = logged-in users · "true"/"1" = public · "off"/"0" =
                                  # KILL SWITCH (field hidden, /decouverte redirects to /recherche, admins included).
                                  # Layered UNDER the V2 gate at the entry point (the field lives in the V2 hero), but
                                  # /decouverte itself only checks this flag, so a shared link keeps working.
                                  # Gate: src/lib/nl-search/access.ts.
NL_SEARCH_DAILY_USER_CAP          # Recherche magique: max INTERPRETED queries/day per authenticated user (default 20).
                                  # Boards (/tableau/[id]) follow the SAME NL_SEARCH_PUBLIC gate: while the feature is
                                  # admin-only, a shared board link is admin-only too. Board creation has its own hourly
                                  # limiter (5/h anon, 20/h auth) so a burst of share clicks can't spend the search budget.
NL_SEARCH_GLOBAL_DAILY_CAP        # Recherche magique: max interpreted queries/day across everyone (default 200) —
                                  # the cost circuit breaker. Counted from persisted nl_search_queries rows with
                                  # status:"llm", so accurate across Vercel instances. Cache hits, chip edits and
                                  # keyword fallbacks are free and never consume cap; hitting the cap DEGRADES to
                                  # keyword search rather than erroring. Hourly limits (10/h anon by IP, 30/h auth)
                                  # are separate and in-memory. Fails CLOSED if the count query errors.
INDEXNOW                          # KILL-SWITCH: "off" = the daily IndexNow job still lists the changed pages but sends nothing (logged as
                                  # « Envoi désactivé »). Unset = sends, in production only. src/lib/indexnow-run.ts.
MCP_SERVER                        # KILL-SWITCH for the public MCP connector (/api/mcp/*): "off"/"0" = every request answers 503 with a
                                  # JSON-RPC error. Unset = on. Limits: src/lib/mcp/rate-limit.ts.
OPENAI_APPS_CHALLENGE             # ChatGPT plugin domain verification token, shown by the OpenAI portal when the MCP server is
                                  # connected. Served as plain text at /.well-known/openai-apps-challenge; unset = 404. Not a secret.
AI_CONNECTORS_PAGE_PUBLIC         # "true" = /assistants-ia (connector documentation) is public + in the sitemap. Unset = admin-only
                                  # (404 for others). The naming exception for that page is approved (Xavier, 7 Nov 2026); the flag
                                  # only decides when it goes live. Gate: src/lib/ai-connectors-flag.ts.
GITHUB_DISPATCH_TOKEN             # Fine-grained GitHub PAT (this repo only, Actions: Read and write) used by the Vercel heartbeat to re-run
                                  # missed « Scheduled Maintenance » jobs via workflow_dispatch. Production only. Absent = no re-dispatch
                                  # (the heartbeat says « relance automatique désactivée (GITHUB_DISPATCH_TOKEN absent) »). Never logged.
                                  # Not set (Xavier's choice, 21 Dec 2026): late jobs then stay late — a warning, no email; with it they
                                  # would run ~08:30 UTC. Setup steps for Xavier: docs/agents/heartbeat-token.md.
HEARTBEAT_AUTODISPATCH            # KILL-SWITCH: "false" = the heartbeat still names missed jobs but never re-dispatches them.
                                  # Default ON when GITHUB_DISPATCH_TOKEN is set (production only). src/lib/heartbeat-dispatch.ts.
HOMEPAGE_WATCH_AUTOFIX            # KILL-SWITCH: the homepage-watch cron (every 2 days) imports missing titles and refreshes the
                                  # « À ne pas manquer » pins by default IN PRODUCTION ONLY (VERCEL_ENV guard, like the SEO agent).
                                  # "false" = report only (still logged + emailed). ?dryRun=1 = report only for one call, no email/log.
SEO_AGENT_AUTOFIX                 # KILL-SWITCH (inverted since 2026-07-10): the weekly seo-striking-distance cron WRITES by default IN PRODUCTION ONLY (maillage + synopsis rewrites + seoTitle overrides; fail-closed on previews/local via VERCEL_ENV guard). Set to "false" to fall back to report-only. ?dryRun=1 forces report-only for one run. See Automation notes.
PEXELS_API_KEY                    # DEPRECATED (May 2026). Stock-photo fallback removed from news-image.ts in the news-pipeline simplification. Safe to remove from Vercel env. Stock-image cache table left in place for now.
UNSPLASH_ACCESS_KEY               # DEPRECATED (May 2026). Same as PEXELS_API_KEY — stock-photo tier removed.
```

### Deprecated env vars (kept for reference, no longer read by code)

After the May 2026 news-pipeline simplification, the following env vars
are no longer used by the active code paths:

- `PEXELS_API_KEY`, `UNSPLASH_ACCESS_KEY` — stock-photo tier removed from `src/lib/news-image.ts`. Image tiers are now: AGENCY → PUBLISHER_RSS → FALLBACK. **FALLBACK** = a branded "zen card" rendered on the fly by `/api/news/fallback-card?cat=<NewsCategory>` (`next/og`, 1200×630 PNG, warm site-palette gradient + section label). The news pipeline assigns it instead of *dropping* an article when the article has no usable photo (or only a sub-`MIN_IMAGE` thumbnail) — that's what stopped the "0 stories produced" runs. Fallback cards are not Supabase-mirrored (the route is permanent) and are exempt from the cross-story image-dedup. `news-discover` stats now include `itemsFellBackToCard` / `storiesUsingFallbackCard`. Low-quality-image publishers (Geek Junior) are still dropped, not card-substituted.
- `DEEPSEEK_API_KEY`, `NEWS_PROVIDER` — DeepSeek removed from synthesis, moderation, research, quality-judge, and catalog-verify paths. All news LLM calls now go through Claude Sonnet 4.6 (synthesis) / Haiku 4.5 (everything else). The `src/lib/deepseek.ts` client file is left in the repo as dormant code.
- `OPENAI_API_KEY` for vision moderation — `gpt-5-mini` is no longer called from `news-moderate.ts`. The key may still be used by other features (catalog enrichment).
