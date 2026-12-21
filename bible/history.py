"""Historical and archaeological background notes for each chapter.

The built-in library is bible/data/history.json.gz (built from scripts/history).
Families can add their own notes in DATA_DIR/history-local.json, using the
format described in docs/history.md; those notes appear after the built-in ones.
"""
import gzip
import json
import logging
import os

from flask import current_app

from . import db

log = logging.getLogger("nas-bible.history")
BUILTIN_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "data", "history.json.gz")
_cache = {}


def _builtin():
    if "builtin" not in _cache:
        try:
            with gzip.open(BUILTIN_FILE, "rt", encoding="utf-8") as f:
                _cache["builtin"] = json.load(f)
        except OSError:
            _cache["builtin"] = {"books": {}, "chapters": {}, "finds": {}, "sources": {}, "credit": ""}
    return _cache["builtin"]


def _local():
    """Family notes from DATA_DIR/history-local.json, reloaded when the file changes."""
    path = db.data_path("history-local.json")
    try:
        mtime = os.path.getmtime(path)
    except OSError:
        return {}
    key = ("local", path)
    hit = _cache.get(key)
    if hit and hit[0] == mtime:
        return hit[1]
    try:
        with open(path, encoding="utf-8") as f:
            data = json.load(f)
        if not isinstance(data, dict):
            raise ValueError("expected a JSON object")
    except (OSError, ValueError) as e:
        log.warning("Ignoring %s: %s", path, e)
        data = {}
    _cache[key] = (mtime, data)
    return data


def _src(ref, sources):
    if isinstance(ref, dict) and ref.get("url"):
        return {"title": str(ref.get("title") or ref["url"]), "url": str(ref["url"])}
    if isinstance(ref, str) and ref in sources:
        return sources[ref]
    if isinstance(ref, str) and ref.startswith("wp:"):
        title = ref[3:]
        return {"title": "Wikipedia: " + title, "url": "https://en.wikipedia.org/wiki/" + title.replace(" ", "_")}
    if isinstance(ref, str) and ref.startswith("http"):
        return {"title": ref, "url": ref}
    return None


def _safe_url(u):
    return u if isinstance(u, str) and u.startswith(("https://", "http://")) else None


def _note(n, finds, sources, label=None):
    out_finds = []
    for f in n.get("finds") or []:
        info = finds.get(f.get("id")) if isinstance(f, dict) else None
        if info is None and isinstance(f, dict) and f.get("name"):
            info = {"name": f["name"], "what": f.get("what", ""), "where": f.get("where", "")}
        if info:
            out_finds.append(dict(info, why=str(f.get("why") or "")))
    out_src = []
    for r in n.get("sources") or []:
        s = _src(r, sources)
        if s and _safe_url(s["url"]):
            out_src.append(s)
    return {"title": str(n.get("title") or ""), "text": str(n.get("text") or ""),
            "finds": out_finds, "sources": out_src, "label": label}


def for_chapter(book, chapter):
    data, local = _builtin(), _local()
    finds = dict(data.get("finds", {}), **(local.get("finds") or {}))
    sources = dict(data.get("sources", {}), **{k: {"title": v.get("title", k), "url": v.get("url", "")}
                                               for k, v in (local.get("sources") or {}).items() if isinstance(v, dict)})
    key = f"{book}:{chapter}"
    books = []
    b = data.get("books", {}).get(str(book))
    if b:
        books.append(_note({"text": b["text"], "sources": b.get("sources")}, finds, sources))
    lb = (local.get("books") or {}).get(str(book))
    if isinstance(lb, dict) and lb.get("text"):
        books.append(_note(lb, finds, sources, label="Family note"))
    notes = []
    c = data.get("chapters", {}).get(key)
    if c:
        notes.append(_note(c, finds, sources))
    lc = (local.get("chapters") or {}).get(key)
    for item in (lc if isinstance(lc, list) else [lc] if isinstance(lc, dict) else []):
        if isinstance(item, dict) and item.get("text"):
            notes.append(_note(item, finds, sources, label="Family note"))
    return {"book": books, "chapter": notes, "credit": data.get("credit", "")}


def counts():
    data = _builtin()
    return {"books": len(data.get("books", {})), "chapters": len(data.get("chapters", {})),
            "finds": len(data.get("finds", {}))}


# ---------------------------------------------------------------- archaeology finds

FINDS_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "data", "finds.json")


def finds():
    """Every archaeological find in the notes: {book, chapter, name, what, where, why, note, verses}."""
    if "finds-list" not in _cache:
        try:
            with open(FINDS_FILE, encoding="utf-8") as f:
                _cache["finds-list"] = json.load(f).get("finds", [])
        except (OSError, ValueError):
            _cache["finds-list"] = []
    return _cache["finds-list"]


def finds_for_chapter(book, chapter):
    return [f for f in finds() if f.get("book") == book and f.get("chapter") == chapter]


def chapter_title(book, chapter):
    c = _builtin().get("chapters", {}).get(f"{book}:{chapter}")
    return str(c.get("title") or "") if c else None
