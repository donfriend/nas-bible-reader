"""Original-language words for every verse (Hebrew, Aramaic and Greek).

Data: STEPBible-Data by Tyndale House Cambridge and STEPBible.org (CC BY 4.0),
reduced by scripts/words/build.py into three xz files in bible/data. On first
use they are unpacked into words.sqlite in the app's data folder; the file is
rebuilt whenever the shipped data changes.
"""
import hashlib
import logging
import lzma
import os
import re
import sqlite3
import threading

from . import db

log = logging.getLogger("nas-bible.words")

HERE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "data")
FILES = ("words.tsv.xz", "lexicon.tsv.xz", "morph.tsv.xz")
CREDIT = ("Hebrew, Aramaic and Greek words, glosses, grammar and lexicons from STEP Bible "
          "(Tyndale House Cambridge), CC BY 4.0. Changes are listed in scripts/words/build.py.")
CREDIT_URL = "https://www.STEPBible.org"  # their licence asks for credit to "STEP Bible" linked here
_ID = re.compile(r"^[GH]\d{1,5}[A-Za-z]?$")
_lock = threading.Lock()
_ready = {}

LANG = {"H": "Hebrew", "A": "Aramaic", "": "Greek"}
FLAGS = {"N": "Not in the Greek text the KJV was translated from",
         "K": "Only in the Greek text the KJV was translated from",
         "Q": "Read aloud (Qere) in place of the written text",
         "K_heb": "Written text (Ketiv)"}


def available():
    return all(os.path.exists(os.path.join(HERE, f)) for f in FILES)


def _version():
    h = hashlib.sha256()
    for f in FILES:
        with open(os.path.join(HERE, f), "rb") as fh:
            h.update(fh.read())
    return h.hexdigest()[:16]


def _path():
    return db.data_path("words.sqlite")


def _lines(name):
    with lzma.open(os.path.join(HERE, name), "rt", encoding="utf-8") as f:
        for line in f:
            line = line.rstrip("\n")
            if line:
                yield line.split("\t")


def _build(path, version):
    tmp = path + ".building"
    if os.path.exists(tmp):
        os.remove(tmp)
    con = sqlite3.connect(tmp)
    con.executescript("""
        PRAGMA journal_mode=OFF; PRAGMA synchronous=OFF;
        CREATE TABLE words (b INTEGER, c INTEGER, v INTEGER, i INTEGER, lang TEXT, word TEXT, translit TEXT,
                            gloss TEXT, strong TEXT, morph TEXT, flag TEXT);
        CREATE TABLE lexicon (id TEXT PRIMARY KEY, lemma TEXT, translit TEXT, gloss TEXT, morph TEXT, def TEXT);
        CREATE TABLE morph (code TEXT PRIMARY KEY, text TEXT);
        CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT);
    """)

    def words():
        b = c = v = i = 0
        for cols in _lines("words.tsv.xz"):
            if cols[0]:
                b, c, v = (int(x) for x in cols[0].split("."))
                i = 0
            i += 1
            yield (b, c, v, i, cols[1] or "G", *cols[2:8])

    con.executemany("INSERT INTO words VALUES (?,?,?,?,?,?,?,?,?,?,?)", words())
    con.executemany("INSERT OR IGNORE INTO lexicon VALUES (?,?,?,?,?,?)", (r[:6] for r in _lines("lexicon.tsv.xz")))
    con.executemany("INSERT OR IGNORE INTO morph VALUES (?,?)", (r[:2] for r in _lines("morph.tsv.xz")))
    con.execute("CREATE INDEX idx_words_ref ON words (b, c, v)")
    con.execute("CREATE INDEX idx_words_strong ON words (strong, b, c, v)")
    con.execute("INSERT INTO meta VALUES ('version', ?)", (version,))
    con.commit()
    con.close()
    os.replace(tmp, path)


def connect():
    """A connection to the unpacked word database, building it first if needed."""
    if not available():
        return None
    path = _path()
    with _lock:
        version = _ready.get(path)
        if version is None:
            want = _version()
            have = None
            if os.path.exists(path):
                try:
                    c = sqlite3.connect(path)
                    have = c.execute("SELECT value FROM meta WHERE key='version'").fetchone()[0]
                    c.close()
                except sqlite3.Error:
                    have = None
            if have != want:
                log.info("Unpacking the original-language word data…")
                _build(path, want)
            _ready[path] = want
    con = sqlite3.connect(f"file:{path}?mode=ro", uri=True)
    return con


def prepare_in_background(app):
    """Unpack the data while the app starts, so the first look-up is instant."""
    def run():
        with app.app_context():
            try:
                connect()
            except Exception:  # noqa: BLE001 - a later look-up will retry and report
                log.exception("Couldn't unpack the word data")
    threading.Thread(target=run, name="words-unpack", daemon=True).start()


_ALLOWED = re.compile(r"<(?!/?(?:b|i|br)>|a data-ref=\"\d+/\d+/\d+\">|/a>)[^>]*>")


def definition_html(raw):
    """Lexicon definitions carry only <b>, <i>, <br> and reference links (see the build script).
    Anything else means the data was altered, so show it as plain text."""
    from markupsafe import Markup, escape
    if not raw:
        return Markup("")
    if _ALLOWED.search(raw):
        return escape(re.sub(r"<[^>]+>", " ", raw))
    return Markup(re.sub(r'<a data-ref="(\d+)/(\d+)/(\d+)">',
                         lambda m: (f'<a href="/read/{m.group(1)}/{m.group(2)}#v{m.group(3)}" '
                                    f'data-ref="{m.group(1)}/{m.group(2)}/{m.group(3)}" data-to="{m.group(3)}">'),
                         raw))


def valid_id(sid):
    return bool(_ID.match(sid or ""))


def _morph_text(con, lang, code):
    if not code:
        return ""
    if lang == "G":
        row = con.execute("SELECT text FROM morph WHERE code=?", (code,)).fetchone()
        return row[0] if row else code
    segs = code.split("/")
    keys = [segs[0]] + [code[0] + s for s in segs[1:]]
    out = []
    for k in keys:
        row = con.execute("SELECT text FROM morph WHERE code=?", (k,)).fetchone()
        out.append(row[0] if row else k)
    return " + ".join(out)


def _lex(con, sid):
    """Lexicon row for an id, falling back to the plain Strong's number."""
    for key in (sid, re.sub(r"[A-Za-z]$", "", sid), re.sub(r"[A-Za-z]$", "", sid) + "G"):
        row = con.execute("SELECT id, lemma, translit, gloss, morph, def FROM lexicon WHERE id=?", (key,)).fetchone()
        if row:
            return row
    return None


def verse(book, chapter, number):
    con = connect()
    if con is None:
        return None
    try:
        # Psalm titles are verse 0 in the Hebrew numbering; the KJV prints them above verse 1
        first = 0 if (book == 19 and number == 1) else number
        rows = con.execute("SELECT v, lang, word, translit, gloss, strong, morph, flag FROM words "
                           "WHERE b=? AND c=? AND v BETWEEN ? AND ? ORDER BY v, i",
                           (book, chapter, first, number)).fetchall()
        out = []
        for vno, lang, word, tr, gloss, sid, morph, flag in rows:
            lex = _lex(con, sid) if sid else None
            note = ""
            if lang == "G" and flag in ("N", "K"):
                note = FLAGS[flag]
            elif lang != "G" and flag == "Q":
                note = FLAGS["Q"]
            out.append({"word": word, "translit": tr, "gloss": gloss, "strong": sid,
                        "lemma": lex[1] if lex else "", "meaning": lex[3] if lex else "",
                        "morph": morph, "grammar": _morph_text(con, lang, morph),
                        "lang": LANG.get("" if lang == "G" else lang, "Greek"), "note": note,
                        "title": vno == 0})
        return out
    finally:
        con.close()


def entry(sid, limit=60):
    if not valid_id(sid):
        return None
    con = connect()
    if con is None:
        return None
    try:
        lex = _lex(con, sid)
        # STEPBible's letters (H1254A "create", H1254B "fat") tell different words apart,
        # so occurrences use the exact id.
        total = con.execute("SELECT count(*) FROM words WHERE strong=?", (sid,)).fetchone()[0]
        verses = con.execute("SELECT b, c, v, group_concat(gloss, ', ') FROM words WHERE strong=? "
                             "GROUP BY b, c, v ORDER BY b, c, v LIMIT ?", (sid, limit)).fetchall()
        nverses = con.execute("SELECT count(*) FROM (SELECT 1 FROM words WHERE strong=? GROUP BY b, c, v)",
                              (sid,)).fetchone()[0]
        renderings = con.execute("SELECT lower(gloss), count(*) n FROM words WHERE strong=? "
                                 "GROUP BY lower(gloss) ORDER BY n DESC LIMIT 8", (sid,)).fetchall()
    finally:
        con.close()
    if not lex and not total:
        return None
    lang = "Greek" if sid.startswith("G") else "Hebrew"
    return {"id": lex[0] if lex else sid, "lemma": lex[1] if lex else "", "translit": lex[2] if lex else "",
            "gloss": lex[3] if lex else "", "definition": str(definition_html(lex[5] if lex else "")), "lang": lang,
            "occurrences": total, "verses_total": nverses,
            "renderings": [{"text": t, "count": n} for t, n in renderings if t],
            "verses": [{"book": b, "chapter": c, "verse": v, "glosses": g} for b, c, v, g in verses]}
