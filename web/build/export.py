"""Export the desktop app's data as small static JSON files for the web app.

    python web/build/export.py [TEXT_DIR]

TEXT_DIR holds kjv.sqlite, asv.sqlite and web.sqlite (the desktop app downloads
these on first start). Everything else comes from bible/data in this repository.
Output: web/public/data/ (committed, so Cloudflare Pages needs no Python).
"""
import csv
import gzip
import io
import json
import lzma
import os
import re
import shutil
import sqlite3
import sys
from collections import defaultdict

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, ROOT)
from bible.refs import ALIASES, BOOKS, SHORT, format_ref, parse_reference  # noqa: E402
from bible import wordforms  # noqa: E402

DATA = os.path.join(ROOT, "bible", "data")
OUT = os.path.join(ROOT, "web", "public", "data")
TRANSLATIONS = {"kjv": ("King James Version", "KJV"), "asv": ("American Standard Version", "ASV"),
                "web": ("World English Bible", "WEB")}
LEX_BUCKET = 250      # Strong's numbers per lexicon file
USES_CAP = 400        # verses listed per word in the web app (the total is always given)


def write(rel, obj):
    path = os.path.join(OUT, rel)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False, separators=(",", ":"))


def texts(text_dir):
    chapters = {}
    for code in TRANSLATIONS:
        con = sqlite3.connect(os.path.join(text_dir, f"{code}.sqlite"))
        by_ch = defaultdict(list)
        for b, c, v, t in con.execute("SELECT book_id, chapter, number, text FROM verses ORDER BY book_id, chapter, number"):
            by_ch[(b, c)].append([v, t])
        allc = []
        for (b, c), verses in sorted(by_ch.items()):
            write(f"text/{code}/{b}/{c}.json", verses)
            allc.append([b, c, verses])
        write(f"text/{code}/all.json", allc)   # loaded only by search
        chapters[code] = {b: max(c for (bb, c) in by_ch if bb == b) for b in range(1, 67)}
    return chapters


def xrefs():
    by = defaultdict(lambda: defaultdict(list))
    with gzip.open(os.path.join(DATA, "crossrefs-builtin.csv.gz"), "rt", encoding="utf-8") as f:
        for r in csv.DictReader(f):
            fb, fc, fv, tb, tc, tv = (int(r[k]) for k in ("fb", "fc", "fv", "tb", "tc", "tv"))
            tv2 = int(r["tv2"]) if r["tv2"] else 0
            by[(fb, fc)][fv].append([format_ref(tb, tc, tv, tv2 or None), tb, tc, tv, tv2 or tv, r["note"], int(r["weight"])])
    n = 0
    for (b, c), verses in by.items():
        out = {}
        for v, lst in verses.items():
            lst.sort(key=lambda x: (-x[6], x[1], x[2], x[3]))
            out[v] = lst
            n += len(lst)
        write(f"xrefs/{b}/{c}.json", out)
    return n


def history():
    with gzip.open(os.path.join(DATA, "history.json.gz"), "rt", encoding="utf-8") as f:
        data = json.load(f)
    finds, sources = data.get("finds", {}), data.get("sources", {})

    def src(ref):
        if isinstance(ref, str) and ref in sources:
            return sources[ref]
        if isinstance(ref, str) and ref.startswith("wp:"):
            t = ref[3:]
            return {"title": "Wikipedia: " + t, "url": "https://en.wikipedia.org/wiki/" + t.replace(" ", "_")}
        if isinstance(ref, dict) and ref.get("url"):
            return {"title": ref.get("title") or ref["url"], "url": ref["url"]}
        return None

    def note(n):
        fs = []
        for f in n.get("finds") or []:
            info = finds.get(f.get("id"))
            if info:
                fs.append(dict(info, why=f.get("why", "")))
        ss = [s for s in (src(r) for r in n.get("sources") or []) if s and s["url"].startswith("http")]
        return {"title": n.get("title", ""), "text": n.get("text", ""), "finds": fs, "sources": ss}

    nch = 0
    for b in range(1, 67):
        bk = data["books"].get(str(b))
        chs = {k.split(":")[1]: note(v) for k, v in data["chapters"].items() if k.split(":")[0] == str(b)}
        nch += len(chs)
        write(f"history/{b}.json", {"book": note(bk) if bk else None, "chapters": chs, "credit": data.get("credit", "")})
    return nch


def _xz(name):
    with lzma.open(os.path.join(DATA, name), "rt", encoding="utf-8") as f:
        for line in f:
            line = line.rstrip("\n")
            if line:
                yield line.split("\t")


def words():
    lex = {r[0]: r[1:6] for r in _xz("lexicon.tsv.xz")}
    morph = {r[0]: r[1] for r in _xz("morph.tsv.xz")}
    write("words/morph.json", morph)

    def lexkey(sid):
        for k in (sid, re.sub(r"[A-Za-z]$", "", sid), re.sub(r"[A-Za-z]$", "", sid) + "G"):
            if k in lex:
                return k
        return None

    by_ch = defaultdict(lambda: defaultdict(list))
    uses = defaultdict(lambda: defaultdict(list))   # sid -> (b,c,v) -> glosses
    rend = defaultdict(lambda: defaultdict(int))
    count = defaultdict(int)
    b = c = v = 0
    nwords = 0
    for cols in _xz("words.tsv.xz"):
        cols += [""] * (8 - len(cols))
        if cols[0]:
            b, c, v = (int(x) for x in cols[0].split("."))
        lang, word, tr, gloss, sid, mo, flag = cols[1] or "G", cols[2], cols[3], cols[4], cols[5], cols[6], cols[7]
        by_ch[(b, c)][v].append([word, tr, gloss, sid, mo, flag, lang])
        nwords += 1
        if sid:
            uses[sid][(b, c, v)].append(gloss)
            count[sid] += 1
            if gloss:
                rend[sid][gloss.lower()] += 1
    verses_with_words = 0
    for (b, c), vs in by_ch.items():
        sids = {w[3] for lst in vs.values() for w in lst if w[3]}
        short = {}
        for s in sids:
            k = lexkey(s)
            if k:
                short[s] = [lex[k][0], lex[k][2]]   # lemma, meaning
        verses_with_words += len([x for x in vs if x])
        write(f"words/{b}/{c}.json", {"v": vs, "lex": short})
    # lexicon entries with their uses, bucketed by Strong's number
    buckets = defaultdict(dict)
    ids = set(lex) | set(uses)
    for sid in ids:
        m = re.match(r"^([GH])(\d+)", sid)
        if not m:
            continue
        k = lexkey(sid) if sid not in lex else sid
        row = lex.get(k) if k else None
        vs = sorted(uses.get(sid, {}).items())
        buckets[f"{m.group(1)}{int(m.group(2)) // LEX_BUCKET}"][sid] = {
            "lemma": row[0] if row else "", "translit": row[1] if row else "", "gloss": row[2] if row else "",
            "def": row[4] if row else "", "n": count.get(sid, 0), "nv": len(vs),
            "rend": sorted(([t, n] for t, n in rend.get(sid, {}).items()), key=lambda x: -x[1])[:8],
            "uses": [[b, c, v, ", ".join(g)] for (b, c, v), g in vs[:USES_CAP]]}
    for name, entries in buckets.items():
        write(f"lex/{name}.json", entries)
    return nwords, len(lex), len(buckets), verses_with_words


def topics():
    with gzip.open(os.path.join(DATA, "topics.json.gz"), "rt", encoding="utf-8") as f:
        raw = json.load(f)
    tps, docs = raw["topics"], raw["doctrines"]
    doc_by_topic = defaultdict(list)
    for d in docs:
        for tid in d["topics"]:
            doc_by_topic[tid].append(d["id"])
    index = []
    by_bucket = defaultdict(dict)
    by_book = defaultdict(lambda: defaultdict(list))
    for t in tps:
        letter = (t["name"][:1].upper() if t["name"][:1].isalpha() else "#")
        index.append([t["id"], t["name"], t["source"], len(t["subs"]), letter])
        subs = [{"label": s["label"], "level": s.get("level", 0),
                 "refs": [[b, c, v, v2, format_ref(b, c, v or None, v2 or None)] for b, c, v, v2 in s["refs"]]}
                for s in t["subs"]]
        by_bucket[letter][t["id"]] = {"id": t["id"], "name": t["name"], "source": t["source"], "see": t.get("see") or [],
                                       "subs": subs, "doctrines": doc_by_topic.get(t["id"], [])}
        for si, s in enumerate(t["subs"]):
            for b, c, v, v2 in s["refs"]:
                if not v:
                    continue
                for n in range(v, min(v2 or v, v + 40) + 1):
                    lst = by_book[b][f"{c}:{n}"]
                    if not lst or lst[-1][0] != t["id"]:
                        lst.append([t["id"], []])
                    if si not in lst[-1][1]:
                        lst[-1][1].append(si)
    rank = {t["id"]: (0 if t["id"] in doc_by_topic else 1 if t["source"] == "Torrey" else 2) for t in tps}
    names = {t["id"]: t["name"] for t in tps}
    for b, m in by_book.items():
        for k, lst in m.items():
            lst.sort(key=lambda x: (rank[x[0]], names[x[0]]))
            for x in lst:
                x.insert(1, names[x[0]])
        write(f"topics/verse/{b}.json", m)
    index.sort(key=lambda r: (r[1].lower(), r[2]))
    write("topics/index.json", index)
    for letter, d in by_bucket.items():
        write(f"topics/t/{letter}.json", d)
    write("topics/doctrines.json", [dict(d, verses=[[*r, format_ref(r[0], r[1], r[2] or None, (r[3] if len(r) > 3 else 0) or None)] for r in d["verses"]]) for d in docs])
    return len(tps), len(docs)


def devotional():
    with gzip.open(os.path.join(DATA, "spurgeon-morning-evening.json.gz"), "rt", encoding="utf-8") as f:
        raw = json.load(f)
    months = defaultdict(dict)
    for key, day in raw.items():
        for part in ("morning", "evening"):
            p = parse_reference(day[part].get("link") or day[part]["ref"])
            if p:
                day[part]["at"] = [p["book"], p["chapter"], p["verse"] or 1, p["verse_end"] or p["verse"] or 1]
        months[key[:2]][key] = day
    for m, d in months.items():
        write(f"devo/{m}.json", d)
    return len(raw)


def votd():
    refs = [l.strip() for l in open(os.path.join(DATA, "verse-of-day.txt"), encoding="utf-8")
            if l.strip() and not l.startswith("#")]
    out = []
    for r in refs:
        p = parse_reference(r)
        out.append([format_ref(p["book"], p["chapter"], p["verse"], p["verse_end"]), p["book"], p["chapter"], p["verse"],
                    p["verse_end"] or p["verse"]])
    write("votd.json", out)
    return len(out)


def main(text_dir):
    if os.path.isdir(OUT):
        shutil.rmtree(OUT)
    os.makedirs(OUT)
    chapters = texts(text_dir)
    nx = xrefs()
    nh = history()
    nw, nlex, nbuckets, vww = words()
    nt, nd = topics()
    ndev = devotional()
    nv = votd()
    from bible.plans import PLANS
    write("meta.json", {
        "books": BOOKS, "short": SHORT, "ot_last": 39,
        "chapters": {code: [chapters[code][b] for b in range(1, 67)] for code in TRANSLATIONS},
        "translations": {k: list(v) for k, v in TRANSLATIONS.items()},
        "plans": {k: list(v) for k, v in PLANS.items()},
        "wordforms": {k: v for k, v in wordforms.INDEX.items() if len(v) > 1},
        "aliases": ALIASES,
        "lex_bucket": LEX_BUCKET,
        "credits": {
            "scripture": "Scripture: KJV, ASV and WEB are in the public domain (via midvash/bible-data).",
            "words": "Hebrew, Aramaic and Greek words, glosses, grammar and lexicons from STEP Bible (Tyndale House Cambridge), CC BY 4.0. Changes are listed in scripts/words/build.py.",
            "words_url": "https://www.STEPBible.org",
            "topics": "Topics from Torrey's New Topical Textbook (1897) and Nave's Topical Bible (1896), public domain, via the NEUU Bible Topics Dataset (CC BY 4.0).",
            "topics_url": "https://github.com/neuu-org/bible-topics-dataset",
            "devotional": "Charles H. Spurgeon, Morning and Evening (1865), public domain.",
            "xrefs": "Cross-references prepared for this app by Claude, an AI model made by Anthropic: hand-chosen links with notes, plus links found by comparing the King James wording. A study aid, not an authority.",
        },
    })
    files = sum(len(f) for _, _, f in os.walk(OUT))
    size = sum(os.path.getsize(os.path.join(d, x)) for d, _, f in os.walk(OUT) for x in f)
    biggest = max(((os.path.getsize(os.path.join(d, x)), os.path.relpath(os.path.join(d, x), OUT)) for d, _, f in os.walk(OUT) for x in f))
    print(f"cross-references {nx:,} · history chapter notes {nh} · words {nw:,} in {vww:,} verses · lexicon {nlex:,} "
          f"in {nbuckets} files · topics {nt:,} · doctrines {nd} · devotional days {ndev} · verse of the day {nv}")
    print(f"{files:,} files, {size / 1e6:.1f} MB; largest {biggest[1]} {biggest[0] / 1e6:.1f} MB")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, "..", "nbr"))
