"""Cross-references between verses, imported from a CSV or JSON file.

File format (one reference per row/object):

    from,to,note,weight
    John 3:16,Romans 5:8,God's love shown in Christ's death,5
    John 3:16,1 John 4:9-10,,3

`to` may be a verse range. `note` and `weight` are optional; higher weights
are listed first. JSON is a list of objects with the same keys.
"""
import csv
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
"""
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


def delete_source(source):
    con = _con()
    try:
        n = con.execute("DELETE FROM xrefs WHERE source=?", (source,)).rowcount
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
            lst.append((_fmt((tb, tc, tv, tv2)), tb, tc, tv, note))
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
        out.append({"label": format_ref(tb, tc, tv, tv2), "book": tb, "chapter": tc, "verse": tv,
                    "note": note or "", "text": text})
    return out
