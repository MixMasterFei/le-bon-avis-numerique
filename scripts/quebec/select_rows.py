"""Pick the matches to import and write the upsert SQL for media_regional_ratings.

usage: python3 -I select_rows.py <matches.json> <review_verdicts.json> <catalogue.txt> <dataset> <out_dir> [batches]

Keeps every automatic match (confirmed, confirmed_partial_title) and every
match checked by hand (review_*) that review_verdicts.json does not reject.
Writes final_ids.json, import_rows.txt and import_batch<N>.sql (default 4
batches). Each batch is one statement: it upserts on (media_id, region), so a
re-run updates rows instead of duplicating them, and it never touches an age.
<dataset> names the source file, e.g. mcc-classement-long-metrages-2025-02-17.
"""
import collections, hashlib, json, re, sys

matches_path, verdicts_path, cat_path, dataset, out = sys.argv[1:6]
batches = int(sys.argv[6]) if len(sys.argv) > 6 else 4
assert re.fullmatch(r"[a-z0-9-]{1,80}", dataset), "dataset label: lower case, digits and hyphens"

R = json.load(open(matches_path, encoding="utf-8"))
V = json.load(open(verdicts_path, encoding="utf-8"))
tmdb = {}
for line in open(cat_path, encoding="utf-8"):
    f = line.rstrip("\n").split("§")
    tmdb[f[1]] = f[11]

AUTO = {"confirmed", "confirmed_partial_title"}
REVIEW = {"review_director_differs", "review_non_latin_title", "review_no_director"}
rejected = set(V.get("reject_by_id", {}))
final = [r for r in R if r["status"] in AUTO or (r["status"] in REVIEW and r["id"] not in rejected)]
print("films", len(R), "| automatic", sum(r["status"] in AUTO for r in R),
      "| checked by hand and kept", sum(r["status"] in REVIEW and r["id"] not in rejected for r in R),
      "| rejected", len(rejected), "| to import", len(final))
json.dump(sorted(r["id"] for r in final), open(f"{out}/final_ids.json", "w"))

missing = [r["id"] for r in final if not tmdb.get(r["id"])]
assert not missing, f"films without tmdb_id: {missing[:5]}"
dupes = [k for k, v in collections.Counter(tmdb[r["id"]] for r in final).items() if v > 1]
assert not dupes, f"duplicate tmdb_id: {dupes[:5]}"

METHOD = {"confirmed": "t", "confirmed_partial_title": "p"}
final.sort(key=lambda r: int(tmdb[r["id"]]))
lines = []
for r in final:
    assert re.fullmatch(r"\d+", r["no_film"]) and r["rating"] in {"G", "13", "16", "18"}
    assert all(i in {"ENF", "DEC", "VIO", "HOR", "VUL", "ERO", "SEX"} for i in r["ind"])
    decision = r["decision"].replace("-", "")
    assert re.fullmatch(r"\d{8}", decision)
    lines.append(f'{tmdb[r["id"]]},{r["no_film"]},{r["rating"]},{"+".join(r["ind"])},{decision},{METHOD.get(r["status"], "r")}')
open(f"{out}/import_rows.txt", "w").write("\n".join(lines) + "\n")
print("import_rows.txt md5", hashlib.md5(",".join(l.replace(",", ":") for l in lines).encode()).hexdigest())

TEMPLATE = (
    "with src as (select $q${rows}$q$::text t), "
    "rows as (select split_part(l, ',', 1)::int tmdb, split_part(l, ',', 2) nofilm, split_part(l, ',', 3) rating, "
    "case when split_part(l, ',', 4) = '' then '{{}}'::text[] else string_to_array(split_part(l, ',', 4), '+') end ind, "
    "to_date(split_part(l, ',', 5), 'YYYYMMDD') d, "
    "case split_part(l, ',', 6) when 't' then 'title_year_director' when 'p' then 'partial_title_director' else 'reviewed' end method "
    "from src, regexp_split_to_table(src.t, E'\\n') l where l <> ''), "
    "ins as (insert into media_regional_ratings (media_id, region, body, rating, indications, source_id, source_url, "
    "decision_date, dataset, match_method) "
    "select m.id, 'QC', 'MCC', r.rating, r.ind, r.nofilm, 'https://repertoire.cinema.mcc.gouv.qc.ca/film/' || r.nofilm, "
    "r.d, '{dataset}', r.method from rows r join media_items m on m.tmdb_id = r.tmdb and m.type = 'MOVIE' "
    "on conflict (media_id, region) do update set rating = excluded.rating, indications = excluded.indications, "
    "source_id = excluded.source_id, source_url = excluded.source_url, decision_date = excluded.decision_date, "
    "dataset = excluded.dataset, match_method = excluded.match_method, updated_at = now() returning 1) "
    "select (select count(*) from rows) parsed, (select count(*) from ins) written"
)
size = -(-len(lines) // batches)
for b in range(batches):
    chunk = lines[b * size:(b + 1) * size]
    if not chunk:
        continue
    open(f"{out}/import_batch{b + 1}.sql", "w").write(TEMPLATE.format(rows="\n".join(chunk), dataset=dataset))
    print(f"import_batch{b + 1}.sql: {len(chunk)} rows (parsed and written must both equal it)")
