"""Scripture search with SQLite FTS5 (falls back to LIKE if FTS5 is missing)."""
import re

from flask import current_app
from markupsafe import Markup, escape

from . import db
from .refs import OT_LAST

PAGE_SIZE = 50
MODES = {"all": "All of these words", "phrase": "Exact phrase",
         "any": "Any of these words", "prefix": "Words starting with"}
_MARK_OPEN, _MARK_CLOSE = "\x02", "\x03"


def tokens(q):
    return re.findall(r"\w+", q.lower())[:12]


def _fts_query(toks, mode):
    quoted = [f'"{t}"' for t in toks]
    if mode == "phrase":
        return '"' + " ".join(toks) + '"'
    if mode == "any":
        return " OR ".join(quoted)
    if mode == "prefix":
        return " AND ".join(q + "*" for q in quoted)
    return " AND ".join(quoted)


def _render(text):
    s = str(escape(text))
    return Markup(s.replace(_MARK_OPEN, "<mark>").replace(_MARK_CLOSE, "</mark>"))


def _scope(testament, book):
    where, args = [], []
    if book:
        where.append("book_id = ?")
        args.append(book)
    elif testament == "ot":
        where.append(f"book_id <= {OT_LAST}")
    elif testament == "nt":
        where.append(f"book_id > {OT_LAST}")
    return where, args


def search(q, code="kjv", mode="all", testament="", book=None, page=1):
    toks = tokens(q)
    result = {"rows": [], "total": 0, "by_book": [], "pages": 0}
    if not toks:
        return result
    if mode not in MODES:
        mode = "all"
    where, args = _scope(testament, book)
    offset = (max(page, 1) - 1) * PAGE_SIZE
    if current_app.config.get("FTS"):
        con = db.index()
        table = f"fts_{code}"
        w = " AND ".join([f"{table} MATCH ?"] + where)
        a = [_fts_query(toks, mode)] + args
        result["total"] = con.execute(f"SELECT count(*) FROM {table} WHERE {w}", a).fetchone()[0]
        result["by_book"] = con.execute(
            f"SELECT book_id, count(*) FROM {table} WHERE {w} GROUP BY book_id ORDER BY book_id",
            a).fetchall()
        rows = con.execute(
            f"SELECT book_id, chapter, number, highlight({table}, 0, ?, ?) FROM {table} "
            f"WHERE {w} ORDER BY rowid LIMIT ? OFFSET ?",
            [_MARK_OPEN, _MARK_CLOSE] + a + [PAGE_SIZE, offset]).fetchall()
    else:
        rows, result = _like_search(toks, code, mode, where, args, offset, result)
    result["rows"] = [(b, c, v, _render(t)) for b, c, v, t in rows]
    result["pages"] = (result["total"] + PAGE_SIZE - 1) // PAGE_SIZE
    return result


def _like_search(toks, code, mode, where, args, offset, result):
    con = db.bible(code)
    if mode == "phrase":
        conds, a = ["text LIKE ?"], ["%" + " ".join(toks) + "%"]
    else:
        conds = [f"text LIKE ?" for _ in toks]
        a = ["%" + t + "%" for t in toks]
    joiner = " OR " if mode == "any" else " AND "
    w = " AND ".join(["(" + joiner.join(conds) + ")"] + where)
    a += args
    result["total"] = con.execute(f"SELECT count(*) FROM verses WHERE {w}", a).fetchone()[0]
    result["by_book"] = con.execute(
        f"SELECT book_id, count(*) FROM verses WHERE {w} GROUP BY book_id", a).fetchall()
    rows = con.execute(f"SELECT book_id, chapter, number, text FROM verses WHERE {w} "
                       "ORDER BY book_id, chapter, number LIMIT ? OFFSET ?",
                       a + [PAGE_SIZE, offset]).fetchall()
    pat = re.compile("|".join(re.escape(t) for t in toks), re.I)
    rows = [(b, c, v, pat.sub(lambda m: _MARK_OPEN + m.group(0) + _MARK_CLOSE, t))
            for b, c, v, t in rows]
    return rows, result
