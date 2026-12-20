"""Bible topics: Torrey's New Topical Textbook and Nave's Topical Bible, plus
short doctrine overviews written for this app.

Data: bible/data/topics.json.gz, built by scripts/topics/build.py.
"""
import gzip
import json
import os
import threading

from .refs import BOOKS, format_ref

FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "data", "topics.json.gz")
CREDIT = ("Topics from Torrey's New Topical Textbook (1897) and Nave's Topical Bible (1896), public domain, "
          "digitised by the NEUU Bible Topics Dataset (CC BY 4.0). Doctrine overviews prepared by Claude "
          "(Anthropic) as a study aid: where Christians differ, they say so; check them against Scripture.")
CREDIT_URL = "https://github.com/neuu-org/bible-topics-dataset"
RANGE_CAP = 40      # index at most this many verses of one long range

_lock = threading.Lock()
_data = {}


def available():
    return os.path.exists(FILE)


def _load():
    with _lock:
        if _data:
            return _data
        with gzip.open(FILE, "rt", encoding="utf-8") as f:
            raw = json.load(f)
        topics = raw["topics"]
        by_id = {t["id"]: t for t in topics}
        by_verse = {}
        for t in topics:
            for si, s in enumerate(t["subs"]):
                for b, c, v, v2 in s["refs"]:
                    if not v:
                        continue
                    for n in range(v, min(v2 or v, v + RANGE_CAP) + 1):
                        by_verse.setdefault((b, c, n), []).append((t["id"], si))
        doctrines = raw["doctrines"]
        doc_by_topic = {}
        for d in doctrines:
            for tid in d["topics"]:
                doc_by_topic.setdefault(tid, []).append(d["id"])
        _data.update(topics=topics, by_id=by_id, by_verse=by_verse, doctrines=doctrines,
                     doc_by_id={d["id"]: d for d in doctrines}, doc_by_topic=doc_by_topic)
        return _data


def ref_label(r):
    b, c, v, v2 = r
    return format_ref(b, c, v or None, v2 or None)


def count():
    return len(_load()["topics"])


def doctrines():
    return _load()["doctrines"]


def doctrine(did):
    return _load()["doc_by_id"].get(did)


def get(tid):
    return _load()["by_id"].get(tid)


def doctrines_for(tid):
    d = _load()
    return [d["doc_by_id"][x] for x in d["doc_by_topic"].get(tid, [])]


def browse(letter=None, q=None, source=None, limit=400):
    """Topics by first letter, or matching a search (names first, then sub-topic labels)."""
    d = _load()
    items = d["topics"]
    if source in ("Torrey", "Nave"):
        items = [t for t in items if t["source"] == source]
    if q:
        ql = q.strip().lower()
        if not ql:
            return []
        exact = [t for t in items if t["name"].lower() == ql]
        starts = [t for t in items if t["name"].lower().startswith(ql) and t not in exact]
        names = [t for t in items if ql in t["name"].lower() and t not in exact and t not in starts]
        found = set(id(t) for t in exact + starts + names)
        subs = [t for t in items if id(t) not in found and any(ql in s["label"].lower() for s in t["subs"])]
        out = exact + sorted(starts, key=lambda t: t["name"]) + sorted(names, key=lambda t: t["name"]) + subs
        return out[:limit]
    letter = (letter or "A").upper()[:1]
    return sorted((t for t in items if t["name"][:1].upper() == letter), key=lambda t: (t["name"], t["source"]))


def for_verse(book, chapter, verse):
    """Topics that list this verse: [(topic, [sub-topic labels])], doctrine-linked and Torrey topics first."""
    d = _load()
    hits = {}
    for tid, si in d["by_verse"].get((book, chapter, verse), []):
        hits.setdefault(tid, []).append(si)
    out = []
    for tid, sis in hits.items():
        t = d["by_id"][tid]
        labels = []
        for si in sis:
            lab = t["subs"][si]["label"]
            if lab and lab not in labels:
                labels.append(lab)
        out.append((t, labels))
    out.sort(key=lambda x: (tid_rank(x[0], d), x[0]["name"]))
    return out


def tid_rank(t, d):
    if t["id"] in d["doc_by_topic"]:
        return 0
    return 1 if t["source"] == "Torrey" else 2


def book_name(b):
    return BOOKS[b - 1]
