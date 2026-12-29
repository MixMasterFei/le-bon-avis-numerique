# Francophone plan — Belgium, Switzerland, Québec, Luxembourg

Started 17 Dec 2026 after Xavier's brief: « I want to be the best in francophone
countries ». Owner: 🎬 Director. Research behind it: market check of 17 Dec 2026
(official ratings, streaming services, data sources and their terms), summarised
below; every source was read that day.

## Where we stand

- The site is written for France: France's official ratings (CNC, Arcom, PEGI),
  French titles, French streaming services. Search Console already shows Belgian
  and Swiss impressions, with a much lower click rate than France (market study of
  July 2026: France 3.37 %, Switzerland 1.72 %, Belgium 0.81 %).
- Nobody covers the francophone markets with a per-title content analysis: the
  official databases (BienVu in Belgium, filmrating.ch in Switzerland, the MCC
  répertoire in Québec, ALIA in Luxembourg) give a rating, not an analysis, and
  only for their own country. That is the opening.

## The yardstick

The weekly SEO report has a « Par pays (francophonie) » section since 17 Dec 2026
(`src/lib/gsc-countries.ts`): impressions, clicks, CTR and average position for
France, Belgium, Switzerland, Canada (Search Console cannot separate Québec),
Luxembourg, Monaco, the Maghreb and francophone Africa, overseas France and the
rest of the world, with last week's figures. Logged in
`cron_logs.details.countries` for the Monday scorecard. It needs no cookie
consent, unlike the audience tools, so the totals are complete.

## Done

| Date | What |
|---|---|
| 17 Dec 2026 | Positioning « familles francophones » in the Organization / WebSite JSON-LD (WebSite `inLanguage: "fr"`), the about page, the MCP server instructions, the `/assistants-ia` reviewer text and the ChatGPT plugin (listed in Canada too; the limitation now says « the official ratings of your country »). |
| 17 Dec 2026 | « Par pays » section in the weekly SEO report (above). |
| 17 Dec 2026 | IndexNow (Bing, and through it DuckDuckGo and Copilot): changed fiches reach those engines the next morning. |
| 19 Dec 2026 | Québec layer (approved by Xavier): table `media_regional_ratings` with the official Québec rating of 3,288 films (494 of our 500 most-voted) and 805 Québec titles. On the fiche « Au Québec : Origine · Général (déconseillé aux jeunes enfants) · classement officiel », linked to the film's page in the répertoire; the French chip then reads « classif. officielle en France ». The Québec title is searchable on the site and in the connector, and listed in the JSON-LD `alternateName`. 32 films where Québec is much stricter than our age went to the Age Keeper: the same day, with Xavier's OK, 26 ages were raised, 6 kept, and Tendres Cousines was deleted from the catalogue, so the table now holds 3,287 films (details in `docs/agents/age-keeper.md`). Refresh tools: `scripts/quebec/`. |

## Next, ranked by impact for the effort

1. **Settle the TMDB terms (decision: Xavier).** TMDB's API terms (last updated
   20 Oct 2023) require a written commercial agreement for a « destination »
   website, a chatbot, or « driving traffic » to a website; they forbid using TMDB
   content « in connection with » an AI application, require the TMDB logo and the
   notice « This website uses TMDB and the TMDB APIs but is not endorsed,
   certified, or otherwise approved by TMDB. », and limit caching to 6 months.
   Streaming availability from TMDB must be credited to JustWatch. The repo
   records no agreement with TMDB. This is not francophone-specific, but every
   item below that leans on TMDB (Québec titles, per-country streaming) deepens
   the dependency, so it comes first.
   - **Attribution: done (17 Dec 2026, approved by Xavier).** Logo and notice in
     the « Crédits » section of `/a-propos`, French notice in the footer of every
     page (`src/lib/tmdb-credit.ts`).
   - **JustWatch: credited since 29 Dec 2026 (approved by Xavier).** Next to
     every list of platforms, in the footer and in the credits.
   - **MCP connector paused on 29 Dec 2026** (`MCP_SERVER=off`, `/assistants-ia`
     hidden) until TMDB answers in writing about AI use.
   - **Commercial agreement: not asked yet.** Xavier isn't ready to pay; asking
     commits to nothing, so write when he decides to.
2. **Québec layer: done on 19 Dec 2026 (see « Done »); what is left.**
   - **Films classified after 17 Feb 2025 are missing** (the open dataset stops
     there, so 2025–2026 releases have no Québec line). Ask the MCC
     (cinema@mcc.gouv.qc.ca) for a refresh of the open dataset or permission to
     use the répertoire, which is updated daily but states no reuse terms
     (draft email: Director, for Xavier to send). Then re-run
     `scripts/quebec/` (README) on the new file.
   - **The 32 films where Québec is much stricter than our age** wait for the
     Age Keeper's review (`docs/agents/age-keeper.md`, 19 Dec 2026); an age
     changes only with Xavier's OK.
   - Source and method, for the record: the MCC's open dataset « Classement des
     long-métrages diffusés sur le territoire québécois » on Données Québec,
     **CC0** (public domain), 29,348 films; a film matches on title or original
     title, year ± 1 and the director's surname, and the 110 uncertain matches
     were checked by hand (6 rejected).
3. **Official ratings across the francophonie (decision: Xavier on naming the
   Belgian CSA).** One block « Classifications officielles » per fiche: France
   (CNC / Arcom), Belgium (BienVu — one national system since 1 Jan 2026: Tous,
   6, 10, 12, 16, 18, advisory; on TV too since 1 Jul 2026), Switzerland (JIF:
   legal age and suggested age, 0–18), Québec (above), Luxembourg (ALIA: EA, 6,
   12, 16, 18, binding). Data: filmrating.ch publishes a TSV (~6,600 films, no
   licence stated), ALIA an Excel file 2009–2026 (no licence stated), BienVu a
   search page only — each needs a permission request. Each stored rating must
   record country, body, source and date, which also closes the known gap where a
   stored rating doesn't say who issued it. The Belgian regulator is still called
   the CSA (Conseil supérieur de l'audiovisuel): the « never credit the CSA » rule
   is about France and needs an explicit exception for « CSA (Belgique) ».
4. **Where to watch, per country (after item 1).** The same streaming source
   covers BE, CH, CA, LU and MC. Gaps it does not fill: ICI Tou.tv and illico+
   (11 % and 18 % of Québécois subscribe), Swisscom blue, Proximus Pickx, RTS.
5. **ESRB for Canadian visitors.** Québec and Canada use ESRB for games (voluntary
   retail code), not PEGI. The games source already returns ESRB next to PEGI.
6. **Switzerland's LPMFJ.** The youth-protection law for films and games is
   partly in force since 1 Jan 2025; industry rules were due by the end of 2026,
   and the Federal Council imposes fallback rules two years after entry into force
   if none is binding. Watch it: once binding, its labels become the legal
   reference in Switzerland for cinema, streaming and games.
7. **Francophone Africa: wait.** No public rating database; the streaming source
   misses Canal+, the dominant pay-TV group there, so a local « où regarder »
   would mislead. French-language guidance already serves these families.

## Not verified

Swiss industry rules' status; any Swiss TV signage scale; reuse terms of BienVu,
filmrating.ch, ALIA and the MCC répertoire; streaming usage in Belgium,
Switzerland and Luxembourg; the games source's own terms of use; whether Totem
already has any agreement with TMDB.
