#!/usr/bin/env python3
"""Build strongs.sqlite from a Strong's-tagged KJV and the Open Scriptures dictionaries.

Usage: build_strongs.py TAGGED_DIR LEXICON_DIR KJV_SQLITE OUT_SQLITE
"""
import json, re, sqlite3, sys, os
src, osdir, kjv, out = sys.argv[1:5]
books = [list(b.items())[0] for b in json.load(open(os.path.join(src, "books.json")))["books"]]
assert len(books) == 66, len(books)
if os.path.exists(out): os.remove(out)
db = sqlite3.connect(out)
db.executescript("""
CREATE TABLE tagged (book_id INT, chapter INT, number INT, text TEXT, PRIMARY KEY(book_id,chapter,number));
CREATE TABLE lexicon (id TEXT PRIMARY KEY, lemma TEXT, translit TEXT, pron TEXT, derivation TEXT, strongs_def TEXT, kjv_def TEXT);
""")
ref = sqlite3.connect(kjv)
mism = 0; n = 0
abmap = {ab: (bid, name) for bid, (name, ab) in enumerate(books, 1)}
pat = re.compile(r'"([1-3]?[A-Za-z]+)\|(\d+)\|(\d+)"\s*:\s*\{\s*"en"\s*:\s*"((?:[^"\\]|\\.)*)"')
seen = {}
for fn in sorted(os.listdir(src)):
    if not fn.endswith(".json") or fn in ("books.json", "lexicon.json", "chapter_count.json"): continue
    for m in pat.finditer(open(os.path.join(src, fn), encoding="utf-8").read()):
        ab, c, num, t = m.group(1), int(m.group(2)), int(m.group(3)), json.loads('"' + m.group(4) + '"')
        if ab not in abmap: print("unknown abbrev", ab, fn); continue
        seen[(abmap[ab][0], c, num)] = t
norm = lambda s: re.sub(r"[^a-z]", "", re.sub(r"<[^>]+>|\[[GH]\d+\]", "", s).lower())
for (bid, c, num), t in sorted(seen.items()):
    db.execute("INSERT INTO tagged VALUES (?,?,?,?)", (bid, c, num, t)); n += 1
    r = ref.execute("SELECT text FROM verses WHERE book_id=? AND chapter=? AND number=?", (bid, c, num)).fetchone()
    if not r or norm(r[0]) != norm(t):
        mism += 1
        pass  # tagged text sometimes omits untagged words; KJV text stays the source of truth
missing = ref.execute("SELECT count(*) FROM verses").fetchone()[0] - n
print("kjv verses without tags:", missing)
def load_js(p):
    s = open(p, encoding="utf-8").read()
    return json.loads(s[s.index("{", s.index("=")): s.rindex("}") + 1])
for p in ["greek/strongs-greek-dictionary.js", "hebrew/strongs-hebrew-dictionary.js"]:
    for k, e in load_js(os.path.join(osdir, p)).items():
        db.execute("INSERT OR REPLACE INTO lexicon VALUES (?,?,?,?,?,?,?)",
            (k, e.get("lemma"), e.get("translit") or e.get("xlit"), e.get("pron"), e.get("derivation"), e.get("strongs_def"), e.get("kjv_def")))
db.commit()
print("verses", n, "mismatches", mism, "lexicon", db.execute("select count(*) from lexicon").fetchone())
print(db.execute("select * from lexicon where id in ('G25','H430')").fetchall())
db.execute("VACUUM"); db.close()
