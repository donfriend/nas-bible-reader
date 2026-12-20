"""Cross-references between verses, imported from a CSV or JSON file.

File format (one reference per row/object):

    from,to,note,weight
    John 3:16,Romans 5:8,God's love shown in Christ's death,5
    John 3:16,1 John 4:9-10,,3

`to` may be a verse range. `note` and `weight` are optional; higher weights
are listed first. JSON is a list of objects with the same keys.

A built-in set ("Built-in") ships with the app in bible/data and is loaded on
first start. If the user removes it, it stays removed until they restore it.
"""
import csv
import gzip
import hashlib
import io
import json
import os
import sqlite3

from flask import current_app

from . import db
from .refs import format_ref, parse_reference

SCHEMA = """
CREATE TABLE IF NOT EXISTS xrefs (
    from_b INTEGER NOT NULL, from_c INTEGER NOT NULL, from_v INTEGER NOT NULL,
    to_b INTEGER NOT NULL, to_c INTEGER NOT NULL, to_v INTEGER NOT NULL, to_v2 INTEGER,
    note TEXT NOT NULL DEFAULT '', weight INTEGER NOT NULL DEFAULT 0,
    source TEXT NOT NULL DEFAULT 'imported',
    UNIQUE (from_b, from_c, from_v, to_b, to_c, to_v, source)
);
CREATE INDEX IF NOT EXISTS idx_xrefs_from ON xrefs (from_b, from_c, from_v);
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
"""
BUILTIN = "Built-in"
BUILTIN_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "data", "crossrefs-builtin.csv.gz")
INLINE_LIMIT = 5
MAX_ROWS = 500_000


def _path():
    return db.data_path("crossrefs.sqlite")


def _con():
    con = sqlite3.connect(_path(), timeout=10)
    con.executescript(SCHEMA)
    return con


def count():
    if not os.path.exists(_path()):
        return 0
    con = sqlite3.connect(_path())
    try:
        return con.execute("SELECT count(*) FROM xrefs").fetchone()[0]
    except sqlite3.OperationalError:
        return 0
    finally:
        con.close()


def sources():
    if not os.path.exists(_path()):
        return []
    con = _con()
    try:
        return con.execute("SELECT source, count(*) FROM xrefs GROUP BY source ORDER BY source").fetchall()
    finally:
        con.close()


def _rows(raw, filename):
    text = raw.decode("utf-8-sig") if isinstance(raw, bytes) else raw
    stripped = text.lstrip()
    if filename.lower().endswith(".json") or stripped.startswith("[") or stripped.startswith("{"):
        data = json.loads(text)
        if isinstance(data, dict):
            data = data.get("crossrefs") or data.get("cross_references") or []
        if not isinstance(data, list):
            raise ValueError("The JSON file should be a list of {\"from\", \"to\"} objects.")
        for i, r in enumerate(data, 1):
            if isinstance(r, dict):
                yield i, r
    else:
        reader = csv.DictReader(io.StringIO(text))
        if not reader.fieldnames or not {"from", "to"} <= {f.strip().lower() for f in reader.fieldnames}:
            raise ValueError("The CSV file needs a header row with at least the columns: from,to")
        for i, r in enumerate(reader, 2):
            yield i, {(k or "").strip().lower(): (v or "").strip() for k, v in r.items()}


def import_file(raw, filename, source, replace=False):
    """Import cross-references. Returns dict(added, skipped, errors[list of str])."""
    chapters = current_app.config["CHAPTERS"]
    source = (source or "imported").strip()[:60] or "imported"
    added, skipped, errors = 0, 0, []
    rows = []
    try:
        for line, r in _rows(raw, filename):
            if len(rows) >= MAX_ROWS:
                errors.append(f"Stopped after {MAX_ROWS:,} rows.")
                break
            a = parse_reference(str(r.get("from", "")), chapters)
            b = parse_reference(str(r.get("to", "")), chapters)
            if not a or not a["verse"] or not b:
                skipped += 1
                if len(errors) < 20:
                    errors.append(f"Line {line}: couldn't read “{r.get('from', '')}” → “{r.get('to', '')}”")
                continue
            try:
                weight = int(float(r.get("weight") or 0))
            except ValueError:
                weight = 0
            rows.append((a["book"], a["chapter"], a["verse"], b["book"], b["chapter"],
                         b["verse"] or 1, b["verse_end"], str(r.get("note") or "")[:500], weight, source))
    except (ValueError, UnicodeDecodeError, csv.Error) as e:
        raise ValueError(f"That file couldn't be read: {e}")
    con = _con()
    try:
        if replace:
            con.execute("DELETE FROM xrefs WHERE source=?", (source,))
        before = con.total_changes
        con.executemany("""INSERT INTO xrefs VALUES (?,?,?,?,?,?,?,?,?,?)
                           ON CONFLICT (from_b, from_c, from_v, to_b, to_c, to_v, source) DO UPDATE SET note=excluded.note, weight=excluded.weight,
                           to_v2=excluded.to_v2""", rows)
        con.commit()
        added = con.total_changes - before
    finally:
        con.close()
    return {"added": added, "skipped": skipped, "errors": errors, "source": source}


def _meta(con, key):
    row = con.execute("SELECT value FROM meta WHERE key=?", (key,)).fetchone()
    return row[0] if row else None


def _set_meta(con, key, value):
    if value is None:
        con.execute("DELETE FROM meta WHERE key=?", (key,))
    else:
        con.execute("INSERT INTO meta VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value=excluded.value", (key, value))


def builtin_available():
    return os.path.exists(BUILTIN_FILE)


def builtin_removed():
    if not os.path.exists(_path()):
        return False
    con = _con()
    try:
        return _meta(con, "builtin_removed") == "1"
    finally:
        con.close()


def load_builtin(force=False):
    """Load (or update) the built-in set. Skipped when the user removed it, unless force.
    Returns the number of rows loaded, or 0 when nothing changed."""
    if not builtin_available():
        return 0
    with open(BUILTIN_FILE, "rb") as f:
        blob = f.read()
    version = hashlib.sha256(blob).hexdigest()[:16]
    con = _con()
    try:
        if not force and (_meta(con, "builtin_removed") == "1" or _meta(con, "builtin_version") == version):
            return 0
        reader = csv.reader(io.StringIO(gzip.decompress(blob).decode("utf-8")))
        next(reader)
        rows = [(int(fb), int(fc), int(fv), int(tb), int(tc), int(tv), int(tv2) if tv2 else None,
                 note, int(w), BUILTIN) for fb, fc, fv, tb, tc, tv, tv2, note, w in reader]
        with con:
            con.execute("DELETE FROM xrefs WHERE source=?", (BUILTIN,))
            con.executemany("INSERT OR REPLACE INTO xrefs VALUES (?,?,?,?,?,?,?,?,?,?)", rows)
            _set_meta(con, "builtin_version", version)
            _set_meta(con, "builtin_removed", None)
        return len(rows)
    finally:
        con.close()


def delete_source(source):
    con = _con()
    try:
        n = con.execute("DELETE FROM xrefs WHERE source=?", (source,)).rowcount
        if source == BUILTIN:
            _set_meta(con, "builtin_removed", "1")
        con.commit()
        return n
    finally:
        con.close()


def _fmt(r):
    return format_ref(r[0], r[1], r[2], r[3], short=True)


def for_chapter(book, chapter, limit=INLINE_LIMIT):
    """verse -> [(label, book, chapter, verse, note)] for inline display."""
    if not os.path.exists(_path()):
        return {}
    con = _con()
    try:
        rows = con.execute("""SELECT from_v, to_b, to_c, to_v, to_v2, note FROM xrefs
                              WHERE from_b=? AND from_c=? ORDER BY from_v, weight DESC, to_b, to_c, to_v""",
                           (book, chapter)).fetchall()
    finally:
        con.close()
    out = {}
    for v, tb, tc, tv, tv2, note in rows:
        lst = out.setdefault(v, [])
        if len(lst) < limit and not any(x[1:4] == (tb, tc, tv) for x in lst):
            lst.append((_fmt((tb, tc, tv, tv2)), tb, tc, tv, note, tv2 or tv))
    return out


def for_verse(book, chapter, verse):
    if not os.path.exists(_path()):
        return []
    con = _con()
    try:
        rows = con.execute("""SELECT to_b, to_c, to_v, to_v2, max(note), max(weight) FROM xrefs
                              WHERE from_b=? AND from_c=? AND from_v=?
                              GROUP BY to_b, to_c, to_v ORDER BY max(weight) DESC, to_b, to_c, to_v""",
                           (book, chapter, verse)).fetchall()
    finally:
        con.close()
    bible = db.bible("kjv")
    out = []
    for tb, tc, tv, tv2, note, weight in rows[:100]:
        end = tv2 or tv
        text = " ".join(t for (t,) in bible.execute(
            "SELECT text FROM verses WHERE book_id=? AND chapter=? AND number BETWEEN ? AND ? ORDER BY number",
            (tb, tc, tv, min(end, tv + 5))))
        out.append({"label": format_ref(tb, tc, tv, tv2), "book": tb, "chapter": tc, "verse": tv, "to": end,
                    "note": note or "", "text": text})
    return out
