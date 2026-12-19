"""Download Bible texts and (optionally) build Strong's word-study data.

Used by scripts/fetch_data.py, the installers, and the in-app
"Download Strong's" button. Standard library only (plus certifi if present).
"""
import hashlib
import json
import os
import re
import shutil
import sqlite3
import ssl
import subprocess
import tempfile
import urllib.request

MIDVASH = ("https://raw.githubusercontent.com/midvash/bible-data/"
           "9586bd8228a747962df1ee8692730422fb7eb2ec/versions/en")
BIBLES = {
    "kjv": "e595b86c6e2a4f1d8b8ec141ff5a4cef049e2e39a126e48e868342dd4a313849",
    "asv": "3d936e7f844bccc48522ec134190b1de2d9d2d2fdf0301a3a95b9df57c46a11c",
    "web": "7a5baa57a4ddcac1baa5dfcf50d1c7f765254208f5b414ba6c72b27ac540a076",
}
TAGGED = "https://raw.githubusercontent.com/kaiserlik/kjv/323f79bc6f4c2749e77a23a71b7ca7772fad81a7"
LEXICON = "https://raw.githubusercontent.com/openscriptures/strongs/0acd2f251c2d35ff8db2dece4e0593979d3ac223"
TAGGED_FILES = """1Ch 1Co 1Jo 1Ki 1Pe 1Sa 1Th 1Ti 2Ch 2Co 2Jo 2Ki 2Pe 2Sa 2Th 2Ti 3Jo Act Amo Col Dan
Deu Ecc Eph Est Exo Eze Ezr Gal Gen Hab Hag Heb Hos Isa Jas Jde Jdg Jer Jhn Job Joe Jon Jos Lam Lev
Luk Mal Mar Mat Mic Nah Neh Num Oba Phl Phm Pro Psa Rev Rom Rth Sng Tit Zec Zep""".split()


def _ssl_context():
    try:
        import certifi
        return ssl.create_default_context(cafile=certifi.where())
    except ImportError:
        return ssl.create_default_context()


def download(url, path):
    tmp = path + ".part"
    try:
        with urllib.request.urlopen(url, timeout=120, context=_ssl_context()) as r, open(tmp, "wb") as f:
            shutil.copyfileobj(r, f)
    except Exception as e:  # e.g. missing certificates on python.org builds for macOS
        if not shutil.which("curl"):
            raise
        print(f"  (urllib failed: {e}; trying curl)")
        subprocess.run(["curl", "-fsSL", "--retry", "3", "-o", tmp, url], check=True)
    os.replace(tmp, path)


def sha256(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def fetch_bibles(dest, log=print):
    for code, digest in BIBLES.items():
        path = os.path.join(dest, code + ".sqlite")
        if os.path.exists(path):
            continue
        log(f"Downloading {code.upper()}…")
        download(f"{MIDVASH}/{code}/{code}.sqlite", path)
        if sha256(path) != digest:
            os.remove(path)
            raise RuntimeError(f"{code}.sqlite failed its checksum and was removed. Try again later.")
        log(f"  verified {code}.sqlite")


# ---------------------------------------------------------------- Strong's

_VERSE = re.compile(r'"([1-3]?[A-Za-z]+)\|(\d+)\|(\d+)"\s*:\s*\{\s*"en"\s*:\s*"((?:[^"\\]|\\.)*)"')


def _load_js(path):
    s = open(path, encoding="utf-8").read()
    return json.loads(s[s.index("{", s.index("=")): s.rindex("}") + 1])


def build_strongs_db(tagged_dir, lexicon_dir, out):
    """Build strongs.sqlite from downloaded source files. Returns verse count."""
    with open(os.path.join(tagged_dir, "books.json"), encoding="utf-8") as f:
        books = [list(b.items())[0] for b in json.load(f)["books"]]
    if len(books) != 66:
        raise RuntimeError("Unexpected book list in Strong's source data.")
    abmap = {ab: bid for bid, (_name, ab) in enumerate(books, 1)}
    tmp = out + ".part"
    if os.path.exists(tmp):
        os.remove(tmp)
    db = sqlite3.connect(tmp)
    db.executescript("""
      CREATE TABLE tagged (book_id INT, chapter INT, number INT, text TEXT,
                           PRIMARY KEY (book_id, chapter, number));
      CREATE TABLE lexicon (id TEXT PRIMARY KEY, lemma TEXT, translit TEXT, pron TEXT,
                            derivation TEXT, strongs_def TEXT, kjv_def TEXT);
    """)
    seen = {}
    for fn in sorted(os.listdir(tagged_dir)):
        if not fn.endswith(".json") or fn == "books.json":
            continue
        with open(os.path.join(tagged_dir, fn), encoding="utf-8") as f:
            for m in _VERSE.finditer(f.read()):
                ab = m.group(1)
                if ab in abmap:
                    seen[(abmap[ab], int(m.group(2)), int(m.group(3)))] = json.loads('"' + m.group(4) + '"')
    db.executemany("INSERT INTO tagged VALUES (?,?,?,?)", [(*k, t) for k, t in sorted(seen.items())])
    for p in ("greek/strongs-greek-dictionary.js", "hebrew/strongs-hebrew-dictionary.js"):
        for k, e in _load_js(os.path.join(lexicon_dir, p)).items():
            db.execute("INSERT OR REPLACE INTO lexicon VALUES (?,?,?,?,?,?,?)",
                       (k, e.get("lemma"), e.get("translit") or e.get("xlit"), e.get("pron"),
                        e.get("derivation"), e.get("strongs_def"), e.get("kjv_def")))
    db.commit()
    db.execute("VACUUM")
    db.close()
    os.replace(tmp, out)
    return len(seen)


def build_strongs(dest, log=print, progress=None):
    """Download sources and build dest/strongs.sqlite (about 110 MB download)."""
    out = os.path.join(dest, "strongs.sqlite")
    if os.path.exists(out):
        return out
    log("Building Strong's word study data (downloads about 110 MB once)…")
    with tempfile.TemporaryDirectory() as tmp:
        src, lex = os.path.join(tmp, "tagged"), os.path.join(tmp, "lex")
        for d in (src, os.path.join(lex, "greek"), os.path.join(lex, "hebrew")):
            os.makedirs(d)
        jobs = [(f"{TAGGED}/books.json", os.path.join(src, "books.json"))]
        jobs += [(f"{TAGGED}/{n}.json", os.path.join(src, n + ".json")) for n in TAGGED_FILES]
        jobs += [(f"{LEXICON}/{p}", os.path.join(lex, p)) for p in
                 ("greek/strongs-greek-dictionary.js", "hebrew/strongs-hebrew-dictionary.js")]
        for i, (url, path) in enumerate(jobs, 1):
            download(url, path)
            if progress:
                progress(i, len(jobs) + 1)
        n = build_strongs_db(src, lex, out)
        if progress:
            progress(len(jobs) + 1, len(jobs) + 1)
    log(f"Strong's data ready ({n:,} tagged verses).")
    return out
