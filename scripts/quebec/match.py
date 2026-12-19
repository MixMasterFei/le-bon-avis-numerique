"""Match every catalogue film to the MCC (Québec) classification file. Read-only, no database access.

usage: python3 -I match.py <mcc.csv> <catalogue.txt> <out_dir>

<mcc.csv>       the MCC open dataset (semicolon-separated, UTF-8 with BOM)
<catalogue.txt> one film per line, fields separated by « § » (catalogue.sql)
<out_dir>       receives matches.json (one record per catalogue film, with its
                status) and claimed_twice.json (MCC rows two of our films wanted)

Statuses kept automatically: confirmed (same title, year ± 1, same director),
confirmed_partial_title (same director, year ± 1, overlapping title). Statuses
to check by hand: review_director_differs, review_no_director,
review_non_latin_title. See README.md.
"""
import csv, sys, re, unicodedata, collections, json

qc_path, cat_path, out_dir = sys.argv[1], sys.argv[2], sys.argv[3]

TRANS = str.maketrans({"ø": "o", "Ø": "O", "æ": "ae", "Æ": "AE", "œ": "oe", "Œ": "OE", "ß": "ss", "ł": "l", "Ł": "L",
                       "đ": "d", "Đ": "D", "þ": "th", "Þ": "TH", "ð": "d", "Ð": "D", "ı": "i", "’": "'", "‘": "'"})
def fold(s):
    s = unicodedata.normalize("NFKD", s.translate(TRANS))
    return "".join(c for c in s if unicodedata.category(c) != "Mn")

POST = re.compile(r"^(.*),\s*(THE|A|AN|LA|LE|LES|L'|UN|UNE|DES|DER|DIE|DAS|EL|LOS|LAS|IL|LO|GLI)\s*$")
VF = re.compile(r"\(\s*V\.?\s*[FO]\.?[A-Z.]*\s*\)")
ARTS = {"THE", "A", "AN", "LA", "LE", "LES", "L", "UN", "UNE", "DES", "DER", "DIE", "DAS", "EL", "LOS", "LAS", "IL", "LO", "GLI"}
STOP = ARTS | {"DE", "DU", "D", "ET", "AND", "OF", "IN", "ON", "TO", "AT", "FOR", "PART", "PARTIE", "CHAPITRE", "CHAPTER",
               "VOLUME", "VOL", "EPISODE", "FILM", "MOVIE", "LE", "AU", "AUX", "EN"}
NUM = {"ONE": "1", "TWO": "2", "THREE": "3", "FOUR": "4", "FIVE": "5", "SIX": "6", "SEVEN": "7", "EIGHT": "8", "NINE": "9",
       "TEN": "10", "ELEVEN": "11", "TWELVE": "12", "THIRTEEN": "13", "FOURTEEN": "14", "FIFTEEN": "15", "TWENTY": "20",
       "DEUX": "2", "TROIS": "3", "QUATRE": "4", "CINQ": "5", "SEPT": "7", "HUIT": "8", "NEUF": "9", "DIX": "10",
       "ONZE": "11", "DOUZE": "12", "TREIZE": "13", "VINGT": "20", "II": "2", "III": "3", "IV": "4", "VI": "6",
       "VII": "7", "VIII": "8", "IX": "9"}
MARK = re.compile(r"\b(3D|IMAX|VERSION|EDITION|DIRECTOR'?S CUT|COUPE|INTEGRALE|REMASTERISEE?|RESTAUREE?|SING-?ALONG|EXTENDED|UNRATED)\b")

def unpostpose(t):
    t = t.strip()
    m = POST.match(t)
    if m:
        art = m.group(2)
        return (art + ("" if art.endswith("'") else " ") + m.group(1)).strip()
    return t

LANG = re.compile(r"\s*\((?:[A-Z' -]+)\)\s*$")
def clean_qc(t):
    t = VF.sub("", t).strip()
    return LANG.sub("", t).strip()

def norm(t):
    if not t: return ""
    t = fold(t).upper()
    t = clean_qc(t)
    t = unpostpose(t)
    t = t.replace("&", " AND ")
    t = re.sub(r"[^A-Z0-9]+", " ", t)
    t = re.sub(r"(?<=[A-Z]{3})(?=\d)", " ", t)
    return " ".join(NUM.get(w, w) for w in t.split())

def no_article(k):
    p = k.split(" ")
    return " ".join(p[1:]) if len(p) > 1 and p[0] in ARTS else k

def toks(s):
    return set(norm(s).split())

def similar(a, b):
    """Token similarity between two normalized keys; returns a score (0 = no match)."""
    A, B = set(a.split()), set(b.split())
    if not A or not B: return 0.0
    small = A if len(A) <= len(B) else B
    if (A <= B or B <= A) and any(len(w) >= 3 and w not in STOP and not w.isdigit() for w in small):
        return 0.5 + len(A & B) / len(A | B) / 2
    j = len(A & B) / len(A | B)
    return j if j >= 0.5 else 0.0

qc = list(csv.DictReader(open(qc_path, encoding="utf-8-sig", newline=""), delimiter=";"))
prim, sec, bydir, nosp = collections.defaultdict(list), collections.defaultdict(list), collections.defaultdict(list), collections.defaultdict(list)
for r in qc:
    r["_year"] = int(r["ANNEE"]) if r["ANNEE"].strip().isdigit() else None
    r["_dirs"] = [toks(r[f].split(",")[0]) for f in ("REALISATEUR1", "REALISATEUR2", "REALISATEUR3") if r[f].strip()]
    r["_rawdirs"] = [r[f] for f in ("REALISATEUR1", "REALISATEUR2", "REALISATEUR3") if r[f].strip()]
    r["_mark"] = bool(MARK.search(fold(r["TITRE"] + " " + r["TITRE_FRANCAIS"]).upper()))
    r["_keys"] = {norm(r[f]) for f in ("TITRE", "TITRE_FRANCAIS", "TITRE_ANGLAIS")} - {""}
    for k in r["_keys"]:
        prim[k].append(r)
        sec[no_article(k)].append(r)
        nosp[no_article(k).replace(" ", "")].append(r)
    for d in r["_dirs"]:
        for w in d:
            if len(w) >= 3: bydir[w].append(r)

# Display only: an article the source still puts last after unpostpose(), behind a
# period (« COMMANDO DES BATARDS. LE »), a comma and a dash (« REVEIL DES GARDIENS,
# LE - ») or a number (« BAGNOLES 3 LES »). Never after a plain word: « OOH LA LA ».
LATE_ARTICLE = re.compile(r"^(.*?)(?:[.,]\s*|(?<=\d)\s+)(LE|LA|LES|L')\s*-?\s*$")


def front_article(t):
    m = LATE_ARTICLE.match(t)
    if m:
        return (m.group(2) + ("" if m.group(2).endswith("'") else " ") + m.group(1)).strip()
    return t


def qc_title(r):
    tf = r["TITRE_FRANCAIS"].strip()
    if tf and not VF.search(tf):
        return front_article(unpostpose(clean_qc(tf))), "fr"
    if tf:
        return front_article(unpostpose(clean_qc(tf))), "vf_same_as_original"
    return front_article(unpostpose(clean_qc(r["TITRE"].strip()))), "original_only"

def lev(a, b):
    if abs(len(a) - len(b)) > 2: return 9
    prev = list(range(len(b) + 1))
    for i, ca in enumerate(a, 1):
        cur = [i]
        for j, cb in enumerate(b, 1):
            cur.append(min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (ca != cb)))
        prev = cur
    return prev[-1]

def given_initial(raw):
    if "," not in raw: return ""
    g = re.sub(r"\([^)]*\)", " ", raw.split(",", 1)[1])
    g = norm(g)
    return g[:1]

def surname_hit(sur_tokens, w, given_tokens):
    """MCC surname tokens must sit at the end of our name (Western order), or at the start (East Asian
    order) with the given name matching in full."""
    n = len(sur_tokens)
    if not n or n > len(w): return None
    if w[-n:] == sur_tokens: return w[:-n]
    if w[:n] == sur_tokens and (not given_tokens or set(w[n:]) == set(given_tokens)): return w[n:]
    return None

def dir_ok(our_dir, r, director=None):
    if not our_dir or not director: return False
    w = norm(director).split()
    for raw in r["_rawdirs"]:
        sur = norm(raw.split(",")[0]).split()
        sur = [t for t in sur if t]
        has_comma = "," in raw
        if not has_comma:
            full = norm(re.sub(r"\([^)]*\)", " ", raw)).split()
            if full and (set(full) == set(w) or (set(w) <= set(full) and len(w) >= 2)): return True
        given_tokens = norm(re.sub(r"\([^)]*\)", " ", raw.split(",", 1)[1])).split() if has_comma else []
        rest = surname_hit(sur, w, given_tokens)
        if rest is None:
            # typo-tolerant surname (MACGRATH/McGrath, TARKOVSKY/Tarkovski), same positions only
            cand = "".join(sur)
            tol = 0 if len(cand) < 4 else 1 if len(cand) < 8 else 2
            for n in (1, 2, 3):
                if len(w) >= n and cand:
                    if lev(cand, "".join(w[-n:])) <= tol: rest = w[:-n]; break
                    if lev(cand, "".join(w[:n])) <= tol and (not given_tokens or set(w[n:]) == set(given_tokens)): rest = w[n:]; break
        if rest is None:
            alias = [norm(a).split() for a in re.findall(r"\(([^)]*)\)", fold(raw).upper())]
            if any(a and (a == w or a == w[-len(a):]) for a in alias): return True
            continue
        gi = given_initial(raw)
        if gi and rest and rest[0][:1] != gi:
            continue
        return True
    return False

def pick_best(group):
    # group items: (row, dy, score); prefer: best title score, no version marker, closest year, latest decision
    group.sort(key=lambda e: (-e[2], e[0]["_mark"], e[1] if e[1] is not None else 9,
                              "".join(chr(255 - ord(c)) for c in e[0]["DATE_DECISION"])))
    return group[0][0]

cat = [l.rstrip("\n").split("§") for l in open(cat_path, encoding="utf-8")]
our_by_dir = collections.defaultdict(list)
for f in cat:
    if f[6] and f[4]: our_by_dir[norm(f[6])].append(int(f[4]))
results, claimed = [], collections.defaultdict(list)
for f in cat:
    rn, mid, title, orig, year, date, director, votes, age, offr, enr, tmdb, lang = f
    rn = int(rn); year = int(year) if year else None
    our_dir = toks(director) if director else set()
    keys = {norm(title), norm(orig)} - {""}
    def dy_of(r):
        return abs(r["_year"] - year) if (r["_year"] is not None and year is not None) else None
    status, group, via = None, [], ""
    # Tier 1/2: same title (full, then without leading article)
    for via, index, kf in (("title", prim, lambda k: k), ("title_no_article", sec, no_article),
                           ("title_no_space", nosp, lambda k: no_article(k).replace(" ", ""))):
        cands = {r["NO_FILM"]: r for k in keys for r in index.get(kf(k), [])}
        if cands: break
    if cands:
        elig = []
        for r in cands.values():
            dy, dok = dy_of(r), dir_ok(our_dir, r, director)
            if (dy is not None and dy <= 1) or (dok and (dy is None or dy <= 2)):
                elig.append((r, dy, dok, bool(our_dir) and bool(r["_dirs"])))
        conf = [(e[0], e[1], 1.0) for e in elig if e[2]]
        unknown = [(e[0], e[1], 1.0) for e in elig if not e[3]]
        mism = [(e[0], e[1], 1.0) for e in elig if e[3] and not e[2]]
        if conf: status, group = "confirmed", conf
        elif unknown:
            exact = [e for e in unknown if e[1] == 0 and via == "title"]
            status, group = ("review_no_director", unknown) if exact else ("title_year_unconfirmed", [])
        elif mism:
            exact = [e for e in mism if e[1] == 0]
            status, group = ("review_director_differs", exact) if (len(exact) == 1 and via == "title") else ("director_mismatch", mism)
    # Tier 3: same director + year ±1 + overlapping title (subset or Jaccard ≥ 0.5)
    if status in (None, "director_mismatch", "title_year_unconfirmed") and our_dir and year is not None:
        pool = {r["NO_FILM"]: r for w in our_dir if len(w) >= 3 for r in bydir.get(w, [])}
        part = []
        for r in pool.values():
            dy = dy_of(r)
            if dy is None or dy > 1 or not dir_ok(our_dir, r, director): continue
            ours_n = set(n for k in keys for n in re.findall(r"\d+", re.sub(r"\b[34] ?D\b", " ", k)))
            qc_n = set(n for k in r["_keys"] for n in re.findall(r"\d+", re.sub(r"\b[34] ?D\b", " ", k)))
            if ours_n and not (ours_n & qc_n): continue
            s = max((similar(a, b) for a in keys for b in r["_keys"]), default=0)
            if s > 0: part.append((r, dy, s))
        if part:
            status, group, via = "confirmed_partial_title", part, "director_year"
    if status in (None, "director_mismatch", "title_year_unconfirmed") and our_dir and year is not None:
        pool = {r["NO_FILM"]: r for w in our_dir if len(w) >= 3 for r in bydir.get(w, [])}
        near = [r for r in pool.values() if r["_year"] is not None and abs(r["_year"] - year) <= 1 and dir_ok(our_dir, r, director)]
        ours_near = our_by_dir.get(norm(director), [])
        ours_near = [y for y in ours_near if abs(y - year) <= 1]
        non_latin = bool(orig) and not re.search(r"[A-Za-z]", fold(orig))
        if non_latin and len(near) == 1 and near[0]["_year"] == year and len(ours_near) == 1:
            status, group, via = "review_non_latin_title", [(near[0], 0, 0.1)], "director_year_unique"
    if status is None:
        status = "title_other_year" if cands else "none"
    if status == "title_year_unconfirmed":
        group = []
    pick = None
    if group and status != "director_mismatch":
        pick = pick_best(group)
        claimed[pick["NO_FILM"]].append(mid)
    rec = dict(rn=rn, id=mid, title=title, original_title=orig, year=year, director=director, votes=int(votes) if votes else 0,
               age=int(age) if age else None, official_rating=offr, lang=lang, status=status, via=via, n_group=len(group))
    if pick:
        qt, qsrc = qc_title(pick)
        ratings = sorted({e[0]["CLASSEMENT"] for e in group})
        rec.update(no_film=pick["NO_FILM"], qc_titre=pick["TITRE"], qc_titre_fr=pick["TITRE_FRANCAIS"], qc_year=pick["_year"],
                   qc_dirs="; ".join(pick[x] for x in ("REALISATEUR1", "REALISATEUR2", "REALISATEUR3") if pick[x].strip()),
                   rating=pick["CLASSEMENT"], ind=[x for x in (pick["INDICATION_1"], pick["INDICATION_2"]) if x],
                   decision=pick["DATE_DECISION"], url=pick["URL"], qc_title=qt, qc_title_src=qsrc,
                   qc_title_differs=norm(qt) != norm(title), qc_title_new=norm(qt) not in keys,
                   conflict=len(ratings) > 1, group_ratings=ratings)
    elif group:
        rec.update(sample=[(e[0]["NO_FILM"], e[0]["TITRE"], e[0]["_year"], e[0]["REALISATEUR1"], e[0]["CLASSEMENT"]) for e in group[:3]])
    results.append(rec)

# An MCC row claimed by two of our films: keep the claim only on the better-matched film
RANK = {"confirmed": 0, "confirmed_partial_title": 1, "review_director_differs": 2, "review_no_director": 3, "review_non_latin_title": 4}
by_id = {r["id"]: r for r in results}
multi = {k: v for k, v in claimed.items() if len(v) > 1}
for no, ids in multi.items():
    ids.sort(key=lambda i: (RANK.get(by_id[i]["status"], 9), by_id[i]["rn"]))
    best = by_id[ids[0]]
    for i in ids[1:]:
        loser = by_id[i]
        if RANK.get(loser["status"], 9) > RANK.get(best["status"], 9):
            loser["lost_to"] = best["id"]; loser["status_before"] = loser["status"]; loser["status"] = "row_taken_by_better_match"
        else:
            loser["shared_with"] = best["id"]
json.dump(results, open(f"{out_dir}/matches.json", "w", encoding="utf-8"), ensure_ascii=False)
json.dump(multi, open(f"{out_dir}/claimed_twice.json", "w"), ensure_ascii=False)
st = collections.Counter(r["status"] for r in results)
print("status", st.most_common())
print("MCC rows claimed by >1 of our films:", len(multi))
