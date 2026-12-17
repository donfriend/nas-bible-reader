"""Strong's numbers: per-verse word tags and dictionary entries."""
import re

from markupsafe import Markup, escape

from . import db

_TAGS = re.compile(r"((?:\[[GH]\d+\])+)")
_ID = re.compile(r"^[GH]\d{1,5}$")


def valid_id(sid):
    return bool(_ID.match(sid or ""))


def _clean(s):
    s = re.sub(r"<[^>]+>", "", s)
    return s.strip(" ,;:.!?()'\u2019\"")


def verse_words(book, chapter, verse):
    con = db.strongs()
    if con is None:
        return None
    row = con.execute("SELECT text FROM tagged WHERE book_id=? AND chapter=? AND number=?",
                      (book, chapter, verse)).fetchone()
    if not row:
        return []
    parts = _TAGS.split(row[0])
    words = []
    for i in range(0, len(parts) - 1, 2):
        text, tags = parts[i], parts[i + 1]
        ids = re.findall(r"[GH]\d+", tags)
        words.append({"text": _clean(text) or "\u2014", "ids": ids})
    return words


def entry(sid):
    con = db.strongs()
    if con is None or not valid_id(sid):
        return None
    row = con.execute("SELECT id, lemma, translit, pron, derivation, strongs_def, kjv_def "
                      "FROM lexicon WHERE id=?", (sid,)).fetchone()
    if not row:
        return None
    keys = ["id", "lemma", "translit", "pron", "derivation", "strongs_def", "kjv_def"]
    return {k: (v or "").strip() for k, v in zip(keys, row)}


def link_ids(text, url):
    """Escape text, linking G123/H456 mentions to their entries."""
    out, pos = [], 0
    for m in re.finditer(r"\b([GH]\d{1,5})\b", text or ""):
        out.append(escape(text[pos:m.start()]))
        out.append(Markup('<a href="%s">%s</a>') % (url(m.group(1)), m.group(1)))
        pos = m.end()
    out.append(escape((text or "")[pos:]))
    return Markup("").join(out)


def occurrences(sid, page=1, size=50):
    con = db.strongs()
    like = f"%[{sid}]%"
    total = con.execute("SELECT count(*) FROM tagged WHERE text LIKE ?", (like,)).fetchone()[0]
    rows = con.execute("SELECT book_id, chapter, number, text FROM tagged WHERE text LIKE ? "
                       "ORDER BY book_id, chapter, number LIMIT ? OFFSET ?",
                       (like, size, (page - 1) * size)).fetchall()
    out = []
    for b, c, v, text in rows:
        parts = _TAGS.split(text)
        found = [_clean(parts[i]) for i in range(0, len(parts) - 1, 2)
                 if f"[{sid}]" in parts[i + 1]]
        out.append((b, c, v, ", ".join(w for w in found if w)))
    return total, out
