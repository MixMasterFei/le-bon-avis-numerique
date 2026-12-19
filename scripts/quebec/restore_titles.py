"""Restore accents and capitals on the Québec titles (source: upper case, no accents).

Québec usage: capital on the first word, on the first word of a subtitle
(after « : » or « - »), and on proper nouns; everything else lower case.
Accents come from (1) letters the source already accents, (2) the French
spelling dictionary's proper nouns, (3) a French frequency list, (4) our own
titles for the same film. Every output must spell the source's letters, accents,
case and spacing aside (checked at the end). Ambiguous words are flagged.

usage: python3 -I restore_titles.py <titles.json> <fr.json.gz> <fr.dic> <title_overrides.json> <restored.json>

<titles.json>          select_titles.py output
<fr.json.gz>           French word frequencies (pyspellchecker 0.9.1, spellchecker/resources/fr.json.gz)
<fr.dic>               French Hunspell dictionary (wooorm/dictionaries, dictionaries/fr/index.dic)
<title_overrides.json> hand corrections, keyed by media id; null = show no Québec title
"""
import collections, gzip, json, re, sys, unicodedata

titles = json.load(open(sys.argv[1], encoding="utf-8"))
freq = json.load(gzip.open(sys.argv[2]))
dic_lines = open(sys.argv[3], encoding="utf-8").read().split("\n")[1:]
overrides = json.load(open(sys.argv[4], encoding="utf-8")) if len(sys.argv) > 5 else {}
overrides = {k: v for k, v in overrides.items() if not k.startswith("_")}
out_path = sys.argv[-1]

LIG = {"œ": "oe", "Œ": "OE", "æ": "ae", "Æ": "AE"}


def fold(s):
    s = "".join(LIG.get(c, c) for c in s)
    return "".join(c for c in unicodedata.normalize("NFKD", s) if unicodedata.category(c) != "Mn")


def key(w):
    return fold(w).upper()


# Frequency list: KEY -> [(freq, form)] best first
by_key = collections.defaultdict(list)
for w, f in freq.items():
    if re.fullmatch(r"[a-zà-ÿœæ'\-]+", w):
        by_key[key(w)].append((f, w))
for k in by_key:
    by_key[k].sort(reverse=True)

# Spelling dictionary: capitalised (proper noun) and lower-case base forms
dic_cap, dic_low = {}, {}
for line in dic_lines:
    w = line.split("/")[0].strip()
    if not w or not re.fullmatch(r"[A-Za-zÀ-ÿŒœÆæ'\-]+", w):
        continue
    (dic_cap if w[0].isupper() else dic_low).setdefault(key(w), w)

ROMAN = {"II", "III", "IV", "VI", "VII", "VIII", "IX", "XI", "XII", "XIII"}
ELIDED = {"L", "D", "J", "M", "N", "S", "T", "C", "QU", "JUSQU", "LORSQU", "PUISQU", "QUOIQU"}
SUBJECT = {"IL", "ELLE", "ON", "QUI", "Y", "CA", "ÇA", "CELA", "TOUT", "PERSONNE", "RIEN"}
VERBISH = {"EST", "SONT", "ES", "ETES", "ETAIS", "ETAIT", "VA", "VAS", "VONT", "ALLONS", "ALLEZ", "VIT",
           "VIVENT", "SE", "ON", "IL", "ELLE", "ILS", "ELLES", "JE", "J", "TU", "NOUS", "VOUS", "SOMMES"}
ALWAYS_PROPER = {"INC"}
FIXED = {"NOEL": "Noël", "PAQUES": "Pâques", "COEUR": "cœur", "COEURS": "cœurs", "SOEUR": "sœur", "SOEURS": "sœurs",
         "OEUVRE": "œuvre", "OEUVRES": "œuvres", "OEIL": "œil", "OEUF": "œuf", "OEUFS": "œufs", "VOEU": "vœu",
         "VOEUX": "vœux", "NOEUD": "nœud", "NOEUDS": "nœuds", "MOEURS": "mœurs", "MANOEUVRE": "manœuvre",
         "MANOEUVRES": "manœuvres", "CHOEUR": "chœur", "CHOEURS": "chœurs", "RANCOEUR": "rancœur",
         "OEDIPE": "Œdipe", "MME": "Mme", "MMES": "Mmes", "MLLE": "Mlle", "DR": "Dr", "ST": "St",
         "STE": "Ste", "JR": "Jr", "M": "M", "OEILLET": "œillet", "ECOEURANT": "écœurant", "SOEURETTE": "sœurette"}
ABBREV = {"M", "MM", "MME", "MMES", "MLLE", "DR", "ST", "STE", "JR", "INC", "CIE", "VOL", "NO"}
# Lower-case form wins over the frequency list for these (titles rarely use the rival form)
PLAIN = {"DES": "des", "DU": "du", "SUR": "sur", "MUR": "mur", "MURS": "murs", "JEUNE": "jeune",
         "JEUNES": "jeunes", "LA": "la", "OU": "ou", "A": "à", "MAIS": "mais", "DUE": "due"}
COMPOUNDS = {"AUJOURD'HUI": "aujourd'hui", "QUELQU'UN": "quelqu'un", "QUELQU'UNE": "quelqu'une",
             "PRESQU'ILE": "presqu'île", "LA-BAS": "là-bas", "LA-HAUT": "là-haut", "LA OU": "là où",
             "D'OU": "d'où", "PAR OU": "par où", "PEUT-ETRE": "peut-être", "C'EST-A-DIRE": "c'est-à-dire"}

TOKEN = re.compile(r"[A-Za-zÀ-ÖØ-öø-ÿŒœÆæ0-9]+|[^A-Za-zÀ-ÖØ-öø-ÿŒœÆæ0-9]+")


def our_words(r):
    """Words of our own titles: KEY -> (form, capitalised mid-title?)."""
    res = {}
    for t in (r["title"], r["original_title"]):
        toks = re.findall(r"[A-Za-zÀ-ÖØ-öø-ÿŒœÆæ0-9]+|[:\-–?!.]", t)
        start = True
        for tok in toks:
            if not re.match(r"[A-Za-zÀ-ÿŒœÆæ0-9]", tok):
                start = tok in ":–?!." or tok == "-"
                continue
            k = key(tok)
            mid_cap = (not start) and tok[0].isupper()
            old = res.get(k)
            res[k] = (old[0] if old and not fold(old[0]) == old[0] else tok, (old[1] if old else False) or mid_cap)
            start = False
    return res


def restore(r):
    src = r["qc_title"]
    flags = []
    ours = our_words(r)
    toks = TOKEN.findall(src)
    words = [i for i, t in enumerate(toks) if re.match(r"[A-Za-zÀ-ÿŒœÆæ0-9]", t)]
    out = list(toks)
    # sentence / subtitle starts
    starts = set()
    prev_sep = ""
    first = True
    last_word = ""
    for i, t in enumerate(toks):
        if i in words:
            dot_after_abbrev = (prev_sep.strip().startswith(".") and last_word in ABBREV) or prev_sep.strip().startswith("...")
            dot_after_abbrev = dot_after_abbrev or (prev_sep.strip() == "." and len(last_word) == 1)
            if first or (re.search(r"[:?!.]\s*$", prev_sep) and not dot_after_abbrev) or re.search(r"\s[-–]\s", prev_sep):
                starts.add(i)
            first = False
            prev_sep = ""
            last_word = key(t)
        else:
            prev_sep += t
    for n, i in enumerate(words):
        t = toks[i]
        k = key(t)
        prevk = key(toks[words[n - 1]]) if n else ""
        nextk = key(toks[words[n + 1]]) if n + 1 < len(words) else ""
        sep_after = toks[i + 1] if i + 1 < len(toks) else ""
        sep_before = toks[i - 1] if i else ""
        form, proper = None, False
        if re.fullmatch(r"[0-9]+", t):
            out[i] = t
            continue
        initial_dot = sep_after.startswith(".") and not sep_after.startswith("..")
        if (len(t) == 1 and (k not in {"A", "Y"} or initial_dot) and not (k in ELIDED and sep_after.startswith("'"))
                and not sep_before.endswith("'")):
            out[i] = t.upper()
            continue
        if t in ROMAN and n > 0:
            out[i] = t
            continue
        if k in ELIDED and sep_after.startswith("'"):
            form = k.lower()
        elif k in FIXED:
            form = FIXED[k]
            proper = form[0].isupper()
        elif k in ALWAYS_PROPER:
            form, proper = k.capitalize(), True
        elif k == "A":
            form = "a" if prevk in SUBJECT else "à"
            if form == "a" or i in starts:
                flags.append("a/à")
        elif k == "OU":
            if i in starts or prevk in {"LA", "D", "PAR"} or nextk in VERBISH:
                form = "où"
            else:
                form = "ou"
            flags.append("ou/où")
        elif k == "LA" and (sep_after.startswith("-") and nextk in {"BAS", "HAUT", "DEDANS", "DESSUS", "DESSOUS"} or nextk == "OU"):
            form = "là"
        elif k in dic_cap and k not in dic_low and k not in by_key:
            form, proper = dic_cap[k], True
        elif k in dic_cap and k not in dic_low and by_key.get(k) and by_key[k][0][0] < 5000:
            form, proper = dic_cap[k], True
        elif k in PLAIN:
            form = PLAIN[k]
        elif k in by_key:
            cands = by_key[k]
            form = cands[0][1]
            if len(cands) > 1 and cands[1][0] >= 0.15 * cands[0][0] and cands[1][1] != form:
                flags.append(f"{form}/{cands[1][1]}")
            if k in dic_cap and (k in ours and ours[k][1]):
                form, proper = dic_cap[k], True
        elif k in dic_low:
            form = dic_low[k]
        elif k in dic_cap:
            form, proper = dic_cap[k], True
        elif k in ours:
            form, proper = ours[k][0], True
        else:
            form, proper = t.capitalize(), True
            flags.append(f"?{t}")
        # source letters already accented (Ç, É…) win
        if any(ord(c) > 127 for c in t) and fold(form).upper() == key(t):
            src_accents = t.lower()
            if fold(src_accents) == fold(form.lower()) and src_accents != form.lower():
                form = src_accents if not proper else src_accents.capitalize()
        if proper or k in ours and ours[k][1] and (k not in by_key or by_key[k][0][0] < 300):
            form = form[0].upper() + form[1:]
            proper = True
        elif not proper:
            form = form.lower()
        if i in starts:
            form = form[0].upper() + form[1:]
        out[i] = form
    s = "".join(out)
    # compounds (case-insensitive on folded text)
    for c, rep in COMPOUNDS.items():
        pat = re.compile(r"(?<![A-Za-zÀ-ÿ])" + re.escape(c).replace("\\ ", "\\s+") + r"(?![A-Za-zÀ-ÿ])", re.I)
        def sub(m):
            got = m.group(0)
            if key(got) != c.replace(" ", " "):
                return got
            return rep[0].upper() + rep[1:] if got[0].isupper() else rep
        s = pat.sub(lambda m: sub(m) if key(m.group(0)) == c else m.group(0), s)
    # hyphenated names spelled as in our own titles (Spider-Man, X-Men, Maison-Blanche)
    for t in (r["title"], r["original_title"]):
        for comp in re.findall(r"[A-Za-zÀ-ÿ0-9]+(?:-[A-Za-zÀ-ÿ0-9]+)+", t):
            pat = re.compile(r"(?<![A-Za-zÀ-ÿ0-9-])[A-Za-zÀ-ÿ0-9]+(?:-[A-Za-zÀ-ÿ0-9]+)+(?![A-Za-zÀ-ÿ0-9-])")
            def fix(m, comp=comp):
                got = m.group(0)
                if key(got) != key(comp) or not any(c.isupper() for c in comp[1:]):
                    return got
                return comp
            s = pat.sub(fix, s)
    for ph in ("Las Vegas", "New York", "Los Angeles", "Hong Kong", "San Francisco", "Beverly Hills", "Notre-Dame",
               "Saint-Valentin", "Moyen-Orient", "Far West"):
        s = re.sub(r"(?<![A-Za-zÀ-ÿ])" + r"[\s-]".join(re.escape(w) for w in re.split(r"[\s-]", ph)) + r"(?![A-Za-zÀ-ÿ])",
                   lambda m, ph=ph: ph if key(m.group(0)).replace("-", " ") == key(ph).replace("-", " ") and len(m.group(0)) == len(ph) else m.group(0),
                   s, flags=re.I)
    # spacing: French colon, ! and ?, single spaces
    s = re.sub(r"\s*:\s*", " : ", s)
    s = re.sub(r"(?<=[^\s!?])([!?]+)", r" \1", s)
    s = re.sub(r"\s+", " ", s).strip()
    return s, flags


def same_letters(a, b):
    return re.sub(r"\s+", "", key(a)) == re.sub(r"\s+", "", key(b))


res = []
bad = []
for r in titles:
    auto, flags = restore(r)
    final = overrides.get(r["id"], auto)
    if final is not None and not same_letters(final, r["qc_title"]):
        bad.append((r["rn"], r["qc_title"], final))
    res.append({"rn": r["rn"], "id": r["id"], "source_title": r["qc_title"], "local_title": final,
                "auto": auto, "flags": flags, "overridden": r["id"] in overrides,
                "title": r["title"], "original_title": r["original_title"]})
json.dump(res, open(out_path, "w", encoding="utf-8"), ensure_ascii=False, indent=0)
print(len(res), "titles,", sum(1 for x in res if x["flags"]), "flagged,", sum(1 for x in res if x["overridden"]), "overridden,", len(bad), "letter mismatches")
for b in bad:
    print("MISMATCH", b)
