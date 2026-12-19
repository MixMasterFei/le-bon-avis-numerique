# 🧒 Age Keeper

**Mission.** Everything a parent reads about a title: the age verdict, how it is shown, and
how well it fits each child in the family.

## Owns
- Age display: `src/lib/age-label.ts` (0 = « TP »), badges on every card and rail,
  provisional ages (`ProvisionalBadge`)
- Blur rules: `src/lib/should-blur-media.ts`
- Family fit: `src/lib/family-fit-score.ts`, `src/app/api/media/[id]/family-fit/`,
  `src/components/media/FamilyFitCard.tsx`
- Fiches: `src/app/media/[id]/`, `src/components/media/`, `src/components/media-v3/`
- Families: profiles, quiz, member corner, reactions, age votes, recommendations UI
  (`src/components/profile/`, `src/components/chez-vous/`)

## Not yours
- How ages are *computed* at import (`import-helpers.ts`, age-floor sweep) → Librarian;
  coordinate on any change to what « TP » means.

## Rules
- `expertAgeRec: 0` is a rating (« Tous publics »), never a blank badge.
- A TP certification may never be more permissive than no certification (see `CLAUDE.md`).
- Curated surfaces stay expert-only; provisional titles never lead a family rail.

## Open work (2026-12-19) — Québec ratings stricter than our age: 32 films reviewed, closed the same day
- **Outcome (applied 19 Dec 2026 with Xavier's OK, « Apply and retry delete »; old age in brackets):**
  - **Removed: Tendres cousines (1980, TMDB 73134).** Its English Wikipedia page reports a
    15-year-old boy in sexual scenes with adult women, and a Dutch court ruling (July 2026) that an
    excerpt is child sexual abuse material; the film is treated as illegal in the Netherlands. The
    row was deleted with everything that cascades (analysis, similarity edges, streaming row, Québec
    rating); no user data was attached. No automatic import can bring it back (they read popular /
    now-playing / upcoming / family lists): **never re-import it by hand** from `/admin/import`.
  - **Ages raised (26).** 16: Les Nerfs à vif (14) · Une flamme dans mon cœur (12) · La Femme
    publique (14) · Casanova & Co. (10) · Novo (12) · Gloria Mundi (14) · Collections privées (14) ·
    Le désir et la volupté (14) · Vous intéressez-vous à la chose? (10). 14: Le party (12) · Le
    Libertin (10) · Bof (10). 13: Mémoires d'un escargot (10) · Les démons (10). 12: Croc blanc,
    1973 (8) · Mes chers amis (10) · Le Retour de Roscoe Jenkins (10) · Babysitting (10) ·
    Babysitting 2 (10, kept level with the first film) · On est venu là pour s'éclater (8) · Pour le
    meilleur et pour le pire (10) · Rosalie (10). 10: Les Marmottes (8). 8: Le Drôle de Noël de
    Scrooge, 2009 (6) · Pinocchio, 2019 (6). 7: La Famille Addams, 2019 (6).
  - **Scores moved with them**, so « Pourquoi cet âge ? » matches: sex/nudity 4 on the seven erotic
    films · Le party sex 3, language 3 · Le Libertin sex 3 · Bof sex 2 · Mémoires d'un escargot
    violence 2, sex 2, substances 2 · Croc blanc violence 3 · sex 2 on Mes chers amis, Roscoe Jenkins,
    On est venu là, Pour le meilleur. Missing warnings added from the closed list (« Nudité »,
    « Références ou contenu sexuel », « Maltraitance ou harcèlement », « Automutilation ou
    suicide », « Mort d'un animal »). Babysitting's stored `seoTitle` now says 12.
  - **Kept (6):** La vie, l'amour, la mort (14, the murders are already covered) · Le Roi Singe (6,
    level with Kung Fu Panda) · La Mandarine · La bouteille · Escalier C · Marie-poupée (nothing our
    analysis missed; Marie-poupée's plot unchecked).
  - **Sources:** English Wikipedia, Québec's decisions and our own analysis. French Wikipedia was out
    of reach that session, so the 1970s comedies rest on genre, era, Québec's rating and catalogue
    comparables (Emmanuelle 16, Les Valseuses 16, La Boum 12, Les Bronzés 12).
  - **Notes and synopses, fixed the same day (Xavier: « Apply all corrections »):** parents' notes
    rewritten on 18 films whose wording contradicted the new age (« Comédie légère », « Humour bon
    enfant », « allusions sexuelles légères », « sans scènes explicites »…). 11 were checked against
    English Wikipedia or Québec's rating. On the other 7 (Le désir et la volupté, Vous
    intéressez-vous à la chose?, Bof, On est venu là pour s'éclater, Pour le meilleur et pour le pire,
    Rosalie, Les Marmottes), only the contradicting wording was replaced, with no new plot facts.
    6 synopses corrected:
    - Les démons: no divorce; the child abductions drive it.
    - Mes chers amis: the friend's death comes at the end.
    - Pour le meilleur et pour le pire: set in Québec.
    - Collections privées: an erotic anthology by Jaeckin, Borowczyk and Terayama, not a love story.
    - Babysitting and Wild Child: their « Dès N ans, » opening contradicted the age.

    No synopsis now states an age other than its film's own. 136 synopses still contain an age
    phrase that matches today's age (« Dès 6 ans, … », « Conseillé dès 12 ans : … »); stripping
    them is optional and not done.
- Context: 3,288 films now carry their official Québec rating (`media_regional_ratings`, migration
  `sql/017`, shown as « Au Québec : … » on the fiche — `src/lib/regional-ratings.ts`). Québec's
  scale is its own (Général / 13 / 16 / 18 ans et plus): it is **never** copied into
  `expertAgeRec` and no age was changed. Xavier's OK is needed before any age moves.
- Gaps worth a look, Québec much stricter than us (query re-run on 19 Dec 2026; « ours » =
  `expert_age_rec`, all enriched):
  - **Québec 18+, ours ≤ 14 (11):** La vie, l'amour, la mort (1969, 14) · Bof… Anatomie d'un
    livreur (1971, 10) · Le désir et la volupté (1973, 14) · Vous intéressez-vous à la chose?
    (1975, 10) · Gloria Mundi (1976, 14) · Casanova & Co. (1977, 10) · Collections privées (1979,
    14) · Tendres cousines (1980, 14) · La Femme publique (1984, 14) · Une flamme dans mon cœur
    (1987, 12) · Les Nerfs à vif (1991, 14).
  - **Québec 16+, ours ≤ 12 (2):** Le party (1990, 12; violence, érotisme) · Novo (2002, 12).
  - **Québec 13+, ours ≤ 10 (15):** La Mandarine (1972, 10) · Croc blanc (1973, 8) · Pour le
    meilleur et pour le pire (1975, 10) · Mes chers amis (1975, 10) · Marie-poupée (1976, 10) ·
    On est venu là pour s'éclater (1979, 8) · Escalier C (1985, 10) · Les Marmottes (1993, 8) ·
    Le Libertin (2000, 10; érotisme) · La bouteille (2000, 10) · Le Retour de Roscoe Jenkins (2008,
    10; langage vulgaire) · Babysitting (2014, 10) · Les démons (2015, 10) · Mémoires d'un
    escargot (2024, 10) · Rosalie (2024, 10).
  - **Québec Général + « déconseillé aux jeunes enfants », ours ≤ 6 (4):** Le Drôle de Noël de
    Scrooge (2009, 6) · La Famille Addams (2019, 6) · Pinocchio (2019, 6) · Le Roi Singe (2023, 6).
- Read first: the 1970s French sex comedies at 10 are the likeliest real misses (an analysis
  that saw only a synopsis). Québec rated several of these decades ago; its « motifs de
  classement » on each film's registry page (link on the fiche) say why.
- The other way round is expected and not a gap: Québec « Général » vs ours ≥ 14 on 295 films
  (its Général is broad, like the CNC's « Tous publics »).
- Query: `media_regional_ratings` joined to `media_items`, conditions `rating = '18' and age <= 14`,
  `'16' and <= 12`, `'13' and <= 10`, `'G' and 'DEC' = any(indications) and <= 6`.

## Open work (2026-12-15) — gpt-6.1-terra in production: two-week review closed
- Three read-only checks (5, 9 and 15 Dec 2026) of the nightly enrichment after the switch from
  gpt-5-mini, on the fiches whose analysis changed since 5 Dec 14:00 UTC (≈ 60 fiches).
- Model health: every `enrich` and `synopsis-audit` run on `gpt-6.1-terra`, **0 model failures**
  (26 attempts 5–9 Dec, 48 attempts 9–15 Dec). The `enrich-deep` « partial » runs (2 of 3 items,
  a refusal) are the separate GPT-4o deep pass, not this switch.
- Ages against a verified official rating (CNC / Arcom codes on films and series, PEGI on games):
  **none below it**; one 2+ bands above — Opération Kaboul, 16 vs CSA_12, violence 4/5 (the Kabul
  evacuation), kept as defensible and put on Steph's review list. No « Tous publics » title rated
  10 or more.
- Parents' notes about the analysis itself (« provisoire », « estimé à partir du synopsis »,
  « non vérifié »…): **0** in the whole window (140 notes 9–15 Dec), so the 5 Dec prompt rule +
  `isSelfReferentialNote` guard hold.
- Nothing to change. The calibration gaps measured offline (live-action adventure 12s rated 14,
  sets A–E above) remain the open item; any further check needs a fresh set F.

## Open work (2026-11-28) — enrichment age calibration for gpt-6.1-terra
- Why: gpt-6.1-terra (replacement of gpt-5-mini, shut down 11 Dec 2026) rated stricter than the
  catalogue (12/20 ages identical to stored on the 27 Nov comparison, 6 titles +2 years or more,
  always upward). Root cause: the enrichment prompt never defined what an age means on Totem (no
  bands, no anchor titles), only « relève l'âge si un axe atteint 3 » and « classification =
  indice FAIBLE »; terra filled the gap with its own stricter standard (series judged on their
  worst season, 18 for adult series, PEGI 3 karting at 5, every axis a notch higher).
- Change (`src/lib/enrichment-analysis.ts`, `buildAgeCalibrationBlock`, films / series / games;
  MANGA unchanged): house age bands, catalogue reference titles with their stored age and scores
  (`AGE_REFERENCE_SCREEN`, `AGE_REFERENCE_GAMES`), series judged on their usual level, official
  rating = neither floor nor ceiling, PEGI rules, anchored 0-5 axis scales. Safety floors untouched.
  Tests: `src/lib/__tests__/enrichment-calibration.test.ts` (no reference may be a test-set title).
- Measured with `scripts/compare-text-models.ts` (ages after the floors, vs stored; inputs and
  outputs in the session scratchpad, not in the repo):

  | Set (20 titles) | Model | Identical | ±1 | ±2+ | JSON failures | Mean drift V / S / L / Sub |
  |---|---|---|---|---|---|---|
  | A (tuning) — old prompt | terra | 12 | 2 | 6 | 0 | +0.45 / +0.65 / +0.35 / +0.45 |
  | A — final prompt | terra | 18 | 0 | 2 | 0 | +0.25 / +0.25 / +0.05 / −0.05 |
  | A — final prompt | gpt-5-mini | 19 | 0 | 1 | 0 | +0.05 / −0.05 / −0.15 / −0.05 |
  | B (held out, 2 iterations) | terra | 17 | 2 | 1 | 0 | +0.20 / +0.55 / +0.25 / +0.30 |
  | C (fresh) — old prompt | terra | 8 | 5 | 7 | 0 | +0.25 / +0.85 / +0.10 / +0.65 |
  | C (fresh) — final prompt | terra | 12 | 3 | 5 | 0 | +0.25 / +0.40 / −0.10 / +0.05 |

  Target (≥ 17/20 identical, 0 at ±2+) met on A apart from Harry Potter 2 (8 → 12, the live-action
  violence-3 floor, which also fires with gpt-5-mini — kept on purpose), met on B except Seul sur
  Mars (10 → 12), **not met on C**: terra still puts live-action epics / historical violence one
  band higher (Titanic and La Communauté de l'anneau 12 → 14, Gladiator and Vikings 14 → 16) and
  La Pat' Patrouille : Le Film at 6 (stored 4). gpt-5-mini behaviour is not degraded.
- terra has no temperature control here, so single runs move ±1 on borderline titles (Les
  Simpson, One Piece, Inception went 10/12, 10/12, 12/13).
- **Round 2 (approved by Xavier, 28 Nov):** added preschool references (Masha et Michka, Le
  Gruffalo, Les Aventures de Tigrou, Spidey et ses amis extraordinaires), live-action 12 references
  (Le Hobbit : Un voyage inattendu, Pirates des Caraïbes 1, Les Aventuriers de l'arche perdue,
  Merlin), 14 (Braveheart, Troie, Il faut sauver le soldat Ryan, The Last Kingdom), 16 (Spartacus)
  and a « violence de guerre, historique ou d'épopée » rule (adventure battles without blood = 12,
  realistic bloody war / history even at violence 5 = 14, 16 only with sex, crude language, drugs or
  sadism). 1 iteration on A/B (terra A 18/20, B 18/20), then fresh set D measured once:

  | Set (20 titles) | Model | Identical | ±1 | ±2+ | Mean drift V / S / L / Sub |
  |---|---|---|---|---|---|
  | C (re-run) | terra | 12 | 4 | 4 | +0.20 / +0.30 / −0.10 / +0.05 |
  | D (fresh) | gpt-5-mini | 16 | 1 | 3 | +0.00 / +0.00 / +0.00 / +0.05 |
  | D (fresh) | terra | 14 | 0 | 6 | +0.35 / +0.35 / +0.10 / +0.40 |

  Target (terra within 1 of gpt-5-mini on D, ≤ 2 at ±2+) **not met**. What worked: war /
  historical 14s (Gladiator, Kingdom of Heaven, Le Dernier Samouraï, Dunkerque all exact) and
  preschool (terra exact on all three D preschool titles; gpt-5-mini put 2 of them at 6). What did
  not: terra scores sword fights / adventure battles without blood at violence 4 instead of 3
  (Le Masque de Zorro, La Momie, Les Anneaux de pouvoir, La Communauté de l'anneau), so the
  live-action floor and its own band rule give 14 instead of 12. New regressions to fix: Overcooked! 2
  at 3 (stored 7: the round-1 « PEGI 3 family game stays at PEGI » rule is too broad for
  co-op / party games), Riverdale at 14 (stored 16, more permissive). Sets A–D are burnt; a next
  round needs set E and should target the violence 3 / 4 boundary for live action, not the bands.
- **Round 3 (28 Nov) — BLOCKED, not frozen, set E not built.** Changes on the branch (commit
  « calibration, 3e tour — non validé »): PEGI 3 / 7 rule rewritten (« le PEGI est un plancher,
  jamais la cible », family couch game = 3, timed co-op / online party / competition / platformer
  with combat = 6-8); the « brief nudity » exception limited to an isolated scene in a FILM, and
  « usual level » of a series ≠ its mildest season; violence 3 / 4 anchored on saga pairs (Le
  Hobbit 1 = 3 → La Bataille des cinq armées = 4, Les Aventuriers de l'arche perdue 3 → Indiana
  Jones et le Temple maudit 4; 5 = Kill Bill, Il faut sauver le soldat Ryan); the war / epic rule
  moved to films and series only. The deterministic « a game never ends below its PEGI » floor
  already existed (`floorExpertAgeBySignals`, tested in `age-floor.test.ts`); now also pinned in
  `enrichment-calibration.test.ts`.
  Iteration 1 on A–D stopped after 16 of 20 titles per set: **OpenAI answered 429 « You have no
  credits remaining »** for both models from the games onward (the 4 games of each set are missing).
  On the 64 measured titles: Riverdale fixed (16); the violence anchors did NOT move Le Masque de
  Zorro, La Momie, Les Anneaux de pouvoir, La Communauté de l'anneau (still 14, violence 4); new
  strict miss Yoshi's Crafted World 3 → 6 (the new game rule); Overcooked! 2 not measured.
  Below the stored age, all rounds, terra: Fall Guys 8 → 7 (rounds 1–3), Riverdale 16 → 14 and
  Overcooked! 2 7 → 3 (round 2, both addressed by round 3 but only Riverdale verified).
  To resume: credits on the OpenAI organisation (production enrichment uses the same key), then
  re-run iteration 1 on the games, set E with both models, and the below-stored list.
- **Round 3 resumed (1 Dec, credits back).** Games of A–D re-run on their own (22 titles):
  iteration 1 = 18/22 identical (Yoshi's Crafted World 6, Fall Guys 7, Minecraft and Splatoon +1);
  iteration 2 (PEGI 3 / 7 rule split into 3 = gentle couch game, 7 = timed co-op / sport / real
  combat, 8 = online elimination with strangers) = **20/22, none below stored** (Overcooked! 2 = 7,
  Fall Guys = 8; left: Yoshi's Crafted World 3 → 7, Splatoon 3 7 → 8). Films / series of A–D:
  the round-3 iteration-1 runs stand (the film prompt did not change after them): none below stored.
  Fresh set E (measured once, round-3 prompt):

  | Set E (20) | Identical | ±1 | ±2+ | JSON failures | Mean drift V / S / L / Sub |
  |---|---|---|---|---|---|
  | gpt-5-mini | 13 | 2 | 4 | 1 | −0.11 / 0.00 / −0.05 / +0.11 |
  | terra | 12 | 3 | 5 | 0 | +0.10 / +0.60 / +0.05 / +0.40 |

  Below stored on E: Le Seigneur des anneaux : Les Deux Tours 14 → 12 and Captain America : Le
  Soldat de l'hiver 14 → 12 — **gpt-5-mini gives the same 12 on both**, so the calibrated prompt
  (« batailles d'aventure sans sang = 12 », « super-héros = 12 »), not terra, pulls them down. Two
  post-hoc runs on E (E no longer clean for them): removing the round-3 violence anchors changed
  nothing (still both at 12); adding a tie-break « en cas d'hésitation, choisis le plus élevé »
  brought Les Deux Tours back to 14 with the same identical count (12/20). **The committed prompt
  includes that tie-break**, measured post-hoc only.
  Below stored across A–E with the committed prompt: Captain America : Le Soldat de l'hiver 14 → 12
  (E). Nothing else (A–D films and series, the 22 games).
  Strict misses that remain (upward): Les Animaux Fantastiques 8 → 12, Adventure Time 7 → 10, Shrek
  6 → 8, 300 14 → 16, the live-action adventure 12s of C / D at 14, Yoshi's Crafted World 3 → 7.
  Sets A–E are burnt: any further check needs a set F.

## Open work (2026-11-07)
- Released: #107 (TP verdict on the classic fiche, Parents / Enfants bubbles, « TP » on similar
  titles) and #108 (every badge, chip and admin view goes through `src/lib/age-label.ts`).
- Ready, no PR yet — branch `claude/age-keeper-f04-f02`:
  - **F04, one known-age contract** (`isKnownAge`): 0 = « Tous publics » in the quick answer,
    « Pourquoi tous publics ? », `/md`, MCP (`age: 0`, never null), age selections (TP
    eligible again), SERP title, meta description, OG card, `typicalAgeRange` and the Totem
    page context. Unknown age → no content claim; estimate → « à confirmer ». End-to-end
    test: `src/lib/__tests__/age-contract.test.ts`.
  - **F02, « Ce qui peut marquer »**: three states (`aiWarningsState`) — « Pas encore de
    données », « Rien de relevé par l'analyse automatique · ce n'est pas une garantie »,
    flags. Root cause and reference set: `docs/reports/eval/warning-recall-baseline.md`.
- Waiting for Xavier: apply `sql/correct_amelie_metaphysique_des_tubes_warnings.sql` (prepared,
  tested on PGlite, NOT applied; re-read the BBFC page verbatim first). Amélie's 8+ is
  unchanged — his call.
- Hand-offs: **Librarian** — the basic enrichment pass stores a confident empty warnings list
  for titles the model can't know (Amélie, 2025, synopsis only); see the recommendations in
  the baseline report. **Agentic Master** — expected one-line conflict in
  `src/lib/mcp/totem-tools.ts` (`searchRowLine`): keep their « · fiche : … », use
  `${ageText(m)}`; one sentence added to `src/lib/totem/site-brief.md` (0 = tous publics).
- Not touched: `seo-autofix` (cron) still skips TP when it writes « Âge conseillé ».
- Dead code: `src/components/home/FamilyRecommendations.tsx` and
  `src/components/media/SimilarMedia.tsx` (no importer).
