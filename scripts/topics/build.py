"""Build bible/data/topics.json.gz: theological and Bible topics.

Sources (both public domain by age; digitised copies from the NEUU
Bible Topics Dataset, https://github.com/neuu-org/bible-topics-dataset, CC BY 4.0):
  - Nave's Topical Bible (Orville J. Nave, 1896), from the CCEL plain-text
    export in data/00_raw/nave/bible_topics_naves.txt (parsed here directly,
    because the dataset's own cleaned layer cuts some sub-topic labels short)
  - Torrey's New Topical Textbook (R. A. Torrey, 1897), from the dataset's
    cleaned layer data/02_sources/torrey
Plus scripts/topics/doctrines.py: short overviews of major doctrines written
for this app by Claude (Anthropic), each linked to the topics above.

Usage:
    git clone --depth 1 https://github.com/neuu-org/bible-topics-dataset /tmp/topics
    python scripts/topics/build.py /tmp/topics
"""
import glob
import gzip
import json
import os
import re
import sqlite3
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, ROOT)
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from bible.refs import BOOKS, parse_reference  # noqa: E402
from doctrines import DOCTRINES  # noqa: E402

OUT = os.path.join(ROOT, "bible", "data", "topics.json.gz")

NAVE_BOOKS = ("Ge Ex Le Nu De Jos Jud Ru 1Sa 2Sa 1Ki 2Ki 1Ch 2Ch Ezr Ne Es Job Ps Pr Ec So Isa Jer La Eze Da "
              "Ho Joe Am Ob Jon Mic Na Hab Zep Hag Zec Mal Mt Mr Lu Joh Ac Ro 1Co 2Co Ga Eph Php Col 1Th 2Th "
              "1Ti 2Ti Tit Phm Heb Jas 1Pe 2Pe 1Jo 2Jo 3Jo Jude Re").split()
NB = {a: i + 1 for i, a in enumerate(NAVE_BOOKS)}
REF_START = re.compile(r"(?<![A-Za-z])(" + "|".join(sorted(map(re.escape, NAVE_BOOKS), key=len, reverse=True))
                       + r") \d")


def slug(name):
    return re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")


class Verses:
    def __init__(self, kjv):
        con = sqlite3.connect(kjv)
        self.max_v = dict(((b, c), n) for b, c, n in
                          con.execute("SELECT book_id, chapter, max(number) FROM verses GROUP BY book_id, chapter"))
        self.chapters = {}
        for (b, c) in self.max_v:
            self.chapters[b] = max(self.chapters.get(b, 0), c)
        self.dropped = 0

    def ok(self, b, c, v=0, v2=0):
        mv = self.max_v.get((b, c))
        if not mv or v > mv:
            self.dropped += 1
            return None
        if v2 and v2 > mv:
            v2 = mv
        return [b, c, v, v2 if v2 and v2 > v else 0]


def parse_nave_refs(text, verses):
    """'Ex 6:16-20; Jos 21:4,10; 1Ch 6:2,3; 23:13; Nu 17' -> [[b, c, v, v2], ...]."""
    out, book = [], None
    for part in re.split(r";\s*", text):
        part = part.strip().rstrip(".")
        m = re.match(r"^(?:(" + "|".join(sorted(map(re.escape, NAVE_BOOKS), key=len, reverse=True)) + r")\s+)?(.*)$", part)
        if m.group(1):
            book = NB[m.group(1)]
        rest = m.group(2).strip()
        if not book or not rest:
            continue
        cm = re.match(r"^(\d+)(?::(.*))?$", rest)
        if not cm:
            continue
        ch = int(cm.group(1))
        if cm.group(2) is None:
            r = verses.ok(book, ch)
            if r:
                out.append(r)
            continue
        for piece in cm.group(2).split(","):
            piece = piece.strip()
            vm = re.match(r"^(\d+)(?:-(\d+)(?::(\d+))?)?", piece)
            if not vm:
                continue
            v = int(vm.group(1))
            if vm.group(3):          # 37:2-50:26 crosses chapters: keep the start
                v2 = 0
            else:
                v2 = int(vm.group(2)) if vm.group(2) else 0
            r = verses.ok(book, ch, v, v2)
            if r:
                out.append(r)
    return out


def parse_nave(path, verses):
    text = open(path, encoding="utf-8", errors="replace").read()
    end = text.find("\nReferences\n")
    lines = text[:end].split("\n")
    # start after the title block: first topic is AARON
    start = next(i for i, l in enumerate(lines) if l.rstrip() == "   AARON")
    topics, cur, item = [], None, None

    def flush():
        nonlocal item
        if item is not None and cur is not None:
            raw = re.sub(r"\[\d+\]", "", " ".join(item["raw"])).strip()
            level = item["level"]
            see = re.match(r"^See\s+(.*)$", raw, re.I)
            if see:
                for name in re.split(r";\s*|,\s+and\s+|\s+and\s+(?=[A-Z])", see.group(1)):
                    name = name.strip(" .")
                    if name and name.upper() == name:
                        cur["see"].append(name)
            else:
                m = REF_START.search(raw)
                label, refs = (raw[:m.start()].strip(" ,;:"), raw[m.start():]) if m else (raw, "")
                cur["subs"].append({"label": label, "level": level, "refs": parse_nave_refs(refs, verses) if refs else []})
        item = None

    for line in lines[start:]:
        if not line.strip():
            flush()
            continue
        if re.match(r"^   \S", line) and not line.startswith("    "):
            flush()
            name = line.strip()
            cur = {"name": name, "see": [], "subs": []}
            topics.append(cur)
        elif re.match(r"^\s{10}[-.\u2013]", line):
            flush()
            s = line.strip()
            item = {"level": 2 if s.startswith(".") else 1, "raw": [s[1:].strip()]}
        elif item is not None:
            item["raw"].append(line.strip())
    flush()
    return topics


def parse_torrey(folder, verses):
    chapters = {b: verses.chapters[b] for b in verses.chapters}
    topics = []
    for f in sorted(glob.glob(os.path.join(folder, "*", "*.json"))):
        d = json.load(open(f, encoding="utf-8"))
        name = d["topic"].strip()
        if len(name) < 2:
            continue
        subs = []
        for a in d["aspects"]:
            refs = []
            for r in a["references"]:
                cross = re.match(r"^(.* \d+):(\d+)-\d+:\d+$", r)
                if cross:
                    r = f"{cross.group(1)}:{cross.group(2)}"
                m = re.match(r"^(.+? \d+):(.+)$", r)
                pieces = [f"{m.group(1)}:{x.strip()}" for x in m.group(2).split(",")] if m else [r]
                for piece in pieces:
                    p = parse_reference(piece, chapters)
                    if not p:
                        verses.dropped += 1
                        continue
                    ok = verses.ok(p["book"], p["chapter"], p["verse"] or 0, p.get("verse_end") or 0)
                    if ok:
                        refs.append(ok)
            subs.append({"label": a["label"].strip(), "level": 1, "refs": refs})
        topics.append({"name": name, "see": list(d.get("see_also") or []), "subs": subs})
    return topics


def title(name):
    small = {"of", "the", "and", "in", "to", "a", "an", "for", "on", "or", "by", "with", "as", "at", "from"}
    words = re.split(r"(\s+|-)", name.lower())
    out = []
    for i, w in enumerate(words):
        out.append(w if (w in small and i) else (w[:1].upper() + w[1:]))
    s = "".join(out)
    return re.sub(r"\b(Ii|Iii|Iv)\b", lambda m: m.group(1).upper(), s)


def main(src, kjv):
    verses = Verses(kjv)
    nave = parse_nave(os.path.join(src, "data", "00_raw", "nave", "bible_topics_naves.txt"), verses)
    torrey = parse_torrey(os.path.join(src, "data", "02_sources", "torrey"), verses)
    out, ids = [], set()
    for source, code, items in (("Torrey", "torrey", torrey), ("Nave", "nave", nave)):
        for t in items:
            tid = f"{code}-{slug(t['name'])}"
            n = 2
            while tid in ids:
                tid = f"{code}-{slug(t['name'])}-{n}"
                n += 1
            ids.add(tid)
            subs = [s for s in t["subs"] if s["label"] or s["refs"]]
            out.append({"id": tid, "name": title(t["name"]), "source": source, "see": t["see"], "subs": subs})
    # resolve "see" names to ids within the same source when possible
    by_name = {}
    for t in out:
        by_name.setdefault((t["source"], t["name"].upper()), t["id"])
        by_name.setdefault((None, t["name"].upper()), t["id"])
    for t in out:
        t["see"] = [{"name": title(s), "id": by_name.get((t["source"], s.upper())) or by_name.get((None, s.upper()))}
                    for s in t["see"]]
    # doctrines: check every topic link and key verse
    chapters = {b: verses.chapters[b] for b in verses.chapters}
    docs = []
    for d in DOCTRINES:
        for tid in d["topics"]:
            assert tid in ids, f"{d['name']}: unknown topic {tid}"
        keys = []
        for r in d["verses"]:
            p = parse_reference(r, chapters)
            assert p and p["verse"], f"{d['name']}: bad reference {r}"
            assert verses.ok(p["book"], p["chapter"], p["verse"], p.get("verse_end") or 0), r
            keys.append([p["book"], p["chapter"], p["verse"], p.get("verse_end") or 0])
        words = len(" ".join(d["text"]).split())
        assert 80 <= words <= 260, f"{d['name']}: {words} words"
        docs.append({"id": "doctrine-" + slug(d["name"]), "name": d["name"], "text": d["text"],
                     "verses": keys, "topics": d["topics"]})
    data = {"topics": out, "doctrines": docs}
    nrefs = sum(len(s["refs"]) for t in out for s in t["subs"])
    with gzip.GzipFile(OUT, "wb", compresslevel=9, mtime=0) as f:
        f.write(json.dumps(data, ensure_ascii=False, separators=(",", ":")).encode("utf-8"))
    print(f"Nave topics {len(nave):,}, Torrey topics {len(torrey):,}, references {nrefs:,}, "
          f"dropped {verses.dropped} references to verses that don't exist, doctrines {len(docs)}")
    print(f"wrote {OUT} ({os.path.getsize(OUT) / 1e6:.2f} MB)")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "/tmp/topics",
         sys.argv[2] if len(sys.argv) > 2 else "/home/claude/nbr/kjv.sqlite")
