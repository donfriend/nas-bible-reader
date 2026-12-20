"""Build bible/data/history.json.gz from the notes in this folder.

Usage: python scripts/history/build.py [KJV_SQLITE]
With a KJV database it also checks that every chapter exists.
"""
import gzip
import json
import os
import sqlite3
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, HERE)

from books import BOOKS  # noqa: E402
from finds import FINDS  # noqa: E402
from sources import SOURCES, wp  # noqa: E402
import chapters_ot1  # noqa: E402,F401
import chapters_ot2  # noqa: E402,F401
import chapters_nt  # noqa: E402,F401
import chapters_extra  # noqa: E402,F401
from chapters_ot1 import CHAPTERS  # noqa: E402

CREDIT = ("Background notes prepared by Claude (Anthropic) from published sources; "
          "a study aid, check the sources.")


def resolve(ref, errors, where):
    if ref.startswith("wp:"):
        return wp(ref[3:])
    if ref not in SOURCES:
        errors.append(f"{where}: unknown source {ref}")
        return None
    return SOURCES[ref]


def main():
    errors, used = [], {}
    chapters_in = {}
    if len(sys.argv) > 1:
        con = sqlite3.connect(sys.argv[1])
        chapters_in = dict(con.execute("SELECT book_id, max(chapter) FROM verses GROUP BY book_id"))
    if sorted(BOOKS) != list(range(1, 67)):
        errors.append("BOOKS must cover books 1-66")
    out = {"version": 1, "credit": CREDIT, "sources": {}, "finds": {}, "books": {}, "chapters": {}}
    for b, (text, srcs) in sorted(BOOKS.items()):
        for s in srcs:
            used[s] = resolve(s, errors, f"book {b}")
        out["books"][str(b)] = {"text": text, "sources": srcs}
    words, find_uses = [], 0
    for (b, c), n in sorted(CHAPTERS.items()):
        where = f"{b}:{c}"
        if chapters_in and not 1 <= c <= chapters_in.get(b, 0):
            errors.append(f"{where}: no such chapter")
        if not n["title"] or not n["text"]:
            errors.append(f"{where}: empty note")
        wc = len(n["text"].split())
        words.append(wc)
        if not 80 <= wc <= 200:
            errors.append(f"{where}: {wc} words")
        for fid, why in n["finds"]:
            if fid not in FINDS:
                errors.append(f"{where}: unknown find {fid}")
            out["finds"][fid] = None
            find_uses += 1
        for s in n["sources"]:
            used[s] = resolve(s, errors, where)
        out["chapters"][where] = {"title": n["title"], "text": n["text"],
                                  "finds": [{"id": f, "why": w} for f, w in n["finds"]],
                                  "sources": n["sources"]}
    for fid in list(out["finds"]):
        name, what, place = FINDS[fid]
        out["finds"][fid] = {"name": name, "what": what, "where": place}
    out["sources"] = {k: {"title": v[0], "url": v[1]} for k, v in sorted(used.items()) if v}
    if errors:
        print("\n".join(errors))
        sys.exit(1)
    dest = os.path.join(ROOT, "bible", "data", "history.json.gz")
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    with gzip.GzipFile(dest, "wb", mtime=0) as f:
        f.write(json.dumps(out, ensure_ascii=False, separators=(",", ":")).encode("utf-8"))
    print(f"books {len(out['books'])}, chapter notes {len(out['chapters'])}, "
          f"finds {len(out['finds'])} (used {find_uses} times), sources {len(out['sources'])}, "
          f"words per note {min(words)}-{max(words)} (avg {sum(words)//len(words)})")


if __name__ == "__main__":
    main()
