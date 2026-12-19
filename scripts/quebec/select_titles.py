"""Pick the imported films whose Québec title is clearly different from both of ours.

usage: python3 -I select_titles.py <matches.json> <final_ids.json> <titles.json>

Only a French Québec title (TITRE_FRANCAIS, not marked « V.F. ») counts. A title
whose words are a subset or superset of ours, or share 60 % of them, is a near
variant: the fiche shows no Québec title for it.
"""
import json, re, sys, unicodedata

R = json.load(open(sys.argv[1], encoding="utf-8"))
F = set(json.load(open(sys.argv[2])))
IGNORED = {"LE", "LA", "LES", "L", "THE", "DE", "DES", "DU", "D", "FILM", "PARTIE", "PART"}


def fold(s):
    return "".join(c for c in unicodedata.normalize("NFKD", s) if unicodedata.category(c) != "Mn")


def words(s):
    return set(re.sub(r"[^A-Z0-9]+", " ", fold(s).upper()).split()) - IGNORED


out = []
for r in R:
    if r["id"] not in F or not (r.get("qc_title_new") and r.get("qc_title_src") == "fr"):
        continue
    q = words(r["qc_title"])
    ours = [words(r["title"]), words(r["original_title"])]
    if any(o and (q <= o or o <= q) for o in ours):
        continue
    if any(o and len(q & o) / len(q | o) >= 0.6 for o in ours):
        continue
    out.append({k: r[k] for k in ("rn", "id", "title", "original_title", "year", "qc_titre", "qc_titre_fr", "qc_title")})
out.sort(key=lambda r: int(r["rn"]))
json.dump(out, open(sys.argv[3], "w", encoding="utf-8"), ensure_ascii=False, indent=0)
print(len(out), "films need a Québec title")
