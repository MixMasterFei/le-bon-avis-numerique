"""Write the SQL that stores the restored Québec titles on media_regional_ratings.

usage: python3 -I build_title_sql.py <restored.json> <catalogue.txt> <out_dir> [batches]

Writes titles_batch<N>.sql (default 2). Each statement sets local_title and
source_title on the film's QC row and returns parsed / updated counts, which
must be equal. Titles with no restored form (null) are left NULL.
"""
import hashlib, json, sys

restored_path, cat_path, out = sys.argv[1:4]
batches = int(sys.argv[4]) if len(sys.argv) > 4 else 2
R = json.load(open(restored_path, encoding="utf-8"))
tmdb = {}
for line in open(cat_path, encoding="utf-8"):
    f = line.rstrip("\n").split("§")
    tmdb[f[1]] = int(f[11])
rows = sorted(((tmdb[x["id"]], x["source_title"], x["local_title"]) for x in R if x["local_title"]), key=lambda r: r[0])
assert all("|" not in a + b and "\t" not in a + b and "\n" not in a + b and "$q$" not in a + b for _, a, b in rows)
assert len({r[0] for r in rows}) == len(rows)


def md5(rs):
    return hashlib.md5("\n".join(f"{t}|{s}|{l}" for t, s, l in rs).encode()).hexdigest()


print(len(rows), "titles, md5", md5(rows))
size = -(-len(rows) // batches)
for n in range(batches):
    chunk = rows[n * size:(n + 1) * size]
    if not chunk:
        continue
    body = "\n".join(f"{t}|{s}|{l}" for t, s, l in chunk)
    sql = ("with src as (select $q$" + body + "$q$::text t), rows as (select split_part(l, '|', 1)::int tmdb, "
           "split_part(l, '|', 2) src, split_part(l, '|', 3) loc from src, regexp_split_to_table(src.t, E'\\n') l where l <> ''), "
           "upd as (update media_regional_ratings r set local_title = rows.loc, source_title = rows.src, updated_at = now() "
           "from rows join media_items m on m.tmdb_id = rows.tmdb and m.type = 'MOVIE' where r.media_id = m.id and r.region = 'QC' returning 1) "
           "select (select count(*) from rows) parsed, (select count(*) from upd) updated")
    open(f"{out}/titles_batch{n + 1}.sql", "w", encoding="utf-8").write(sql)
    print(f"titles_batch{n + 1}.sql: {len(chunk)} rows, md5 {md5(chunk)}")
