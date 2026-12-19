# Québec official ratings: matching and import

One-off tools that loaded the Québec official film ratings into
`media_regional_ratings` (migration `sql/017_media_regional_ratings.sql`) on
19 Dec 2026. Keep them for the next refresh of the source. Python 3 standard
library only (`restore_titles.py` also needs the two word lists below). Nothing
here writes to the database: the scripts produce SQL files that you run
yourself, one statement at a time, and check.

## Source

The open dataset « Classement des long-métrages diffusés sur le territoire
québécois » published by Québec's culture ministry on Données Québec
(CC0, public domain): one row per classification decision, semicolon-separated,
UTF-8 with BOM. The 19 Dec 2026 import used the file
`classement-des-long-metrage_2025-02-17.csv` (29,348 films, decisions up to
17 Feb 2025). Columns used: `NO_FILM`, `TITRE`, `TITRE_FRANCAIS`,
`TITRE_ANGLAIS`, `ANNEE`, `REALISATEUR1..3`, `CLASSEMENT`, `INDICATION_1..2`,
`DATE_DECISION`, `URL`.

Films classified after that date are not in the file. The répertoire
(repertoire.cinema.mcc.gouv.qc.ca) is updated daily but states no reuse terms:
ask the ministry before using it (docs/roadmap/francophonie.md, item 2).

## Steps

Work in an empty folder outside the repo (`$W` below); `$S` is `scripts/quebec`.

1. **Catalogue extract** (read-only):

   ```bash
   psql "$DIRECT_URL" -At -f "$S/catalogue.sql" > "$W/catalogue.txt"
   ```

2. **Match** every film of the catalogue to the source (read-only):

   ```bash
   python3 -I "$S/match.py" "$W/mcc.csv" "$W/catalogue.txt" "$W"
   ```

   A film matches on its title or original title, release year ± 1, and the
   director's surname. The statuses:

   | Status | Meaning | Imported |
   |---|---|---|
   | `confirmed` | same title, year ± 1, same director | yes (`title_year_director`) |
   | `confirmed_partial_title` | same director, year ± 1, overlapping title | yes (`partial_title_director`) |
   | `review_director_differs`, `review_no_director`, `review_non_latin_title` | uncertain | after a check by hand (`reviewed`) |
   | anything else | no match | no |

   When two of our films claim the same source row, the better match keeps it.

3. **Check the uncertain matches by hand** and list the wrong ones in
   `review_verdicts.json` (`reject_by_id`, keyed by `media_items.id`, with the
   reason). On 19 Dec 2026, 110 were checked and 6 rejected.

4. **Select and write the import SQL**:

   ```bash
   python3 -I "$S/select_rows.py" "$W/matches.json" "$S/review_verdicts.json" "$W/catalogue.txt" mcc-classement-long-metrages-AAAA-MM-JJ "$W"
   ```

   Run each `import_batch<N>.sql`; `parsed` and `written` must be equal. A
   re-run updates the existing rows (upsert on film + region).

5. **Québec titles.** Only a French title clearly different from both of ours
   is stored (a near variant shows nothing):

   ```bash
   python3 -I "$S/select_titles.py" "$W/matches.json" "$W/final_ids.json" "$W/titles.json"
   python3 -I "$S/restore_titles.py" "$W/titles.json" fr.json.gz fr.dic "$S/title_overrides.json" "$W/restored.json"
   python3 -I "$S/build_title_sql.py" "$W/restored.json" "$W/catalogue.txt" "$W"
   ```

   The source titles are upper case without accents; `restore_titles.py`
   restores them with Québec capitalisation (capital on the first word, the
   first word of a subtitle and proper nouns) from two word lists:

   - `fr.json.gz`: French word frequencies from the `pyspellchecker` package,
     version 0.9.1 (`spellchecker/resources/fr.json.gz`);
   - `fr.dic`: the French Hunspell dictionary of `wooorm/dictionaries`
     (`dictionaries/fr/index.dic`).

   It must report `0 letter mismatches`: every restored title spells the
   source's letters, accents, case and spacing aside. Read the flagged titles
   (`flags` in `restored.json`) and put corrections in `title_overrides.json`
   (keyed by `media_items.id`; `null` shows no Québec title). Then run each
   `titles_batch<N>.sql`; `parsed` and `updated` must be equal.

## 19 Dec 2026 run (reproduced by these scripts)

- 9,009 films in the catalogue; 3,288 imported (3,184 automatic, 104 checked by
  hand); 494 of the 500 most-voted films matched.
- 808 films with a clearly different Québec title; 69 hand corrections, 3 of
  them set to `null`, so 805 titles stored.
- Checks against the database after the import: 3,288 rows, all with a source
  URL on the répertoire, none on a series or game; the stored titles' md5
  (`build_title_sql.py`) was `272b7160c749cb7b5381a9cb746eb091`.
- Later the same day, Tendres Cousines (TMDB 73134) was deleted from the
  catalogue (Xavier's decision); its Québec row went with it, so the table
  holds 3,287 rows (805 titles, unchanged). A fresh catalogue export no longer
  contains the film, so a re-run won't bring its row back.

These are official ratings, shown as such on the fiche; they never change our
own age. Films where Québec is much stricter than our age are listed for the
Age Keeper in `docs/agents/age-keeper.md`.
