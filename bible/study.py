"""Bookmarks, highlights, notes, tags, export and import."""
import csv
import io
import json
import re
from datetime import datetime, timezone

from flask import url_for

from . import db
from .refs import BOOKS, autolink, format_ref

COLORS = ("yellow", "green", "blue", "pink", "purple")
MAX_NOTE = 20000


def clean_tags(raw):
    tags = []
    for t in re.split(r"[,#\s]+", raw or ""):
        t = re.sub(r"[^\w\-]", "", t.lower())[:40]
        if t and t not in tags:
            tags.append(t)
    return ",".join(tags[:20])


def ref_url(book, chapter, verse=None):
    url = url_for("main.read", book=book, chapter=chapter)
    return url + (f"#v{verse}" if verse else "")


def render_note(text, chapters):
    return autolink(text, ref_url, chapters)


def chapter_data(uid, book, chapter):
    con = db.study()
    args = (uid, book, chapter)
    bm = {r[0] for r in con.execute(
        "SELECT verse FROM bookmarks WHERE user_id=? AND book_id=? AND chapter=?", args)}
    hl = {r[0]: r[1] for r in con.execute(
        "SELECT verse, color FROM highlights WHERE user_id=? AND book_id=? AND chapter=?", args)}
    notes = {r[0]: {"note": r[1], "tags": r[2]} for r in con.execute(
        "SELECT verse, note, tags FROM notes WHERE user_id=? AND book_id=? AND chapter=?", args)}
    return bm, hl, notes


def valid_verse(book, chapter, verse):
    if not (isinstance(book, int) and isinstance(chapter, int) and isinstance(verse, int)):
        return False
    row = db.bible("kjv").execute(
        "SELECT 1 FROM verses WHERE book_id=? AND chapter=? AND number=?",
        (book, chapter, verse)).fetchone()
    return row is not None


def toggle_bookmark(uid, b, c, v):
    con = db.study()
    cur = con.execute("DELETE FROM bookmarks WHERE user_id=? AND book_id=? AND chapter=? AND verse=?",
                      (uid, b, c, v))
    saved = cur.rowcount == 0
    if saved:
        con.execute("INSERT INTO bookmarks (user_id, book_id, chapter, verse) VALUES (?,?,?,?)",
                    (uid, b, c, v))
    con.commit()
    return saved


def set_highlight(uid, b, c, v, color):
    con = db.study()
    if color in COLORS:
        con.execute("""INSERT INTO highlights (user_id, book_id, chapter, verse, color)
                       VALUES (?,?,?,?,?) ON CONFLICT(user_id, book_id, chapter, verse)
                       DO UPDATE SET color=excluded.color""", (uid, b, c, v, color))
    else:
        con.execute("DELETE FROM highlights WHERE user_id=? AND book_id=? AND chapter=? AND verse=?",
                    (uid, b, c, v))
        color = None
    con.commit()
    return color


def save_note(uid, b, c, v, text, tags):
    con = db.study()
    text = (text or "").strip()[:MAX_NOTE]
    tags = clean_tags(tags)
    if not text:
        con.execute("DELETE FROM notes WHERE user_id=? AND book_id=? AND chapter=? AND verse=?",
                    (uid, b, c, v))
        con.commit()
        return None
    con.execute("""INSERT INTO notes (user_id, book_id, chapter, verse, note, tags)
                   VALUES (?,?,?,?,?,?) ON CONFLICT(user_id, book_id, chapter, verse)
                   DO UPDATE SET note=excluded.note, tags=excluded.tags,
                   updated_at=CURRENT_TIMESTAMP""", (uid, b, c, v, text, tags))
    con.commit()
    return {"note": text, "tags": tags}


def verse_texts(keys, code="kjv"):
    con = db.bible(code)
    out = {}
    for b, c, v in keys:
        r = con.execute("SELECT text FROM verses WHERE book_id=? AND chapter=? AND number=?",
                        (b, c, v)).fetchone()
        out[(b, c, v)] = r[0] if r else ""
    return out


def all_tags(uid):
    counts = {}
    for (tags,) in db.study().execute("SELECT tags FROM notes WHERE user_id=? AND tags!=''", (uid,)):
        for t in tags.split(","):
            counts[t] = counts.get(t, 0) + 1
    return sorted(counts.items())


def collect(uid, tab="notes", tag="", color="", q=""):
    con = db.study()
    if tab == "bookmarks":
        rows = con.execute("SELECT book_id, chapter, verse, created_at FROM bookmarks "
                           "WHERE user_id=? ORDER BY book_id, chapter, verse", (uid,)).fetchall()
    elif tab == "highlights":
        sql = "SELECT book_id, chapter, verse, color FROM highlights WHERE user_id=?"
        args = [uid]
        if color in COLORS:
            sql += " AND color=?"
            args.append(color)
        rows = con.execute(sql + " ORDER BY book_id, chapter, verse", args).fetchall()
    else:
        sql = "SELECT book_id, chapter, verse, note, tags, updated_at FROM notes WHERE user_id=?"
        args = [uid]
        if tag:
            sql += " AND (',' || tags || ',') LIKE ?"
            args.append(f"%,{tag},%")
        if q:
            sql += " AND note LIKE ?"
            args.append(f"%{q}%")
        rows = con.execute(sql + " ORDER BY book_id, chapter, verse", args).fetchall()
    texts = verse_texts([(r[0], r[1], r[2]) for r in rows])
    return [dict(r, text=texts[(r[0], r[1], r[2])]) for r in rows]


# ---------------------------------------------------------------- export / import

def export_data(uid, user_name):
    con = db.study()
    q = lambda sql: [dict(r) for r in con.execute(sql, (uid,))]
    plans = []
    for p in con.execute("SELECT plan_id, start_date FROM plan_enrollments WHERE user_id=?", (uid,)):
        days = [r[0] for r in con.execute(
            "SELECT day FROM plan_days WHERE user_id=? AND plan_id=? ORDER BY day", (uid, p[0]))]
        plans.append({"plan_id": p[0], "start_date": p[1], "days_done": days})
    def withref(rows):
        for r in rows:
            r["reference"] = format_ref(r["book_id"], r["chapter"], r["verse"])
        return rows
    return {
        "app": "nas-bible-reader", "format": 2, "profile": user_name,
        "exported_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "bookmarks": withref(q("SELECT book_id, chapter, verse, created_at FROM bookmarks "
                               "WHERE user_id=? ORDER BY book_id, chapter, verse")),
        "highlights": withref(q("SELECT book_id, chapter, verse, color FROM highlights "
                                "WHERE user_id=? ORDER BY book_id, chapter, verse")),
        "notes": withref(q("SELECT book_id, chapter, verse, note, tags, updated_at FROM notes "
                           "WHERE user_id=? ORDER BY book_id, chapter, verse")),
        "plans": plans,
    }


def _merged(data):
    rows = {}
    for kind in ("bookmarks", "highlights", "notes"):
        for r in data[kind]:
            k = (r["book_id"], r["chapter"], r["verse"])
            rows.setdefault(k, {})[kind] = r
    return sorted(rows.items())


def export_csv(data):
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(["Reference", "Bookmarked", "Highlight", "Tags", "Note", "Verse (KJV)"])
    rows = _merged(data)
    texts = verse_texts([k for k, _ in rows])
    for k, r in rows:
        w.writerow([format_ref(*k), "yes" if "bookmarks" in r else "",
                    r.get("highlights", {}).get("color", ""),
                    r.get("notes", {}).get("tags", "").replace(",", " "),
                    r.get("notes", {}).get("note", ""), texts[k]])
    return buf.getvalue()


def export_markdown(data):
    rows = _merged(data)
    texts = verse_texts([k for k, _ in rows])
    out = [f"# Bible study \u2014 {data['profile']}", "",
           f"Exported {data['exported_at']}", ""]
    last_book = None
    for k, r in rows:
        if k[0] != last_book:
            out += [f"## {BOOKS[k[0] - 1]}", ""]
            last_book = k[0]
        marks = []
        if "bookmarks" in r:
            marks.append("\u2605 bookmarked")
        if "highlights" in r:
            marks.append(f"highlighted {r['highlights']['color']}")
        out.append(f"### {format_ref(*k)}" + (f" ({', '.join(marks)})" if marks else ""))
        out.append("")
        out.append("> " + texts[k])
        out.append("")
        if "notes" in r:
            tags = r["notes"].get("tags", "")
            if tags:
                out.append(" ".join("#" + t for t in tags.split(",")))
                out.append("")
            out.append(r["notes"]["note"])
            out.append("")
    return "\n".join(out)


def import_data(uid, payload):
    """Merge an exported JSON file into this profile. Returns counts."""
    try:
        data = json.loads(payload)
    except (ValueError, UnicodeDecodeError):
        raise ValueError("That file isn't a valid export (JSON could not be read).")
    if not isinstance(data, dict) or data.get("app") != "nas-bible-reader":
        raise ValueError("That file isn't a NAS Bible Reader export.")
    counts = {"bookmarks": 0, "highlights": 0, "notes": 0, "plans": 0}
    con = db.study()

    def key(r):
        try:
            b, c, v = int(r["book_id"]), int(r["chapter"]), int(r["verse"])
        except (KeyError, TypeError, ValueError):
            return None
        return (b, c, v) if 1 <= b <= 66 and c >= 1 and v >= 1 else None

    for r in data.get("bookmarks") or []:
        k = key(r)
        if k:
            counts["bookmarks"] += con.execute(
                "INSERT OR IGNORE INTO bookmarks (user_id, book_id, chapter, verse) VALUES (?,?,?,?)",
                (uid, *k)).rowcount
    for r in data.get("highlights") or []:
        k = key(r)
        if k and r.get("color") in COLORS:
            con.execute("""INSERT INTO highlights (user_id, book_id, chapter, verse, color)
                           VALUES (?,?,?,?,?) ON CONFLICT(user_id, book_id, chapter, verse)
                           DO UPDATE SET color=excluded.color""", (uid, *k, r["color"]))
            counts["highlights"] += 1
    for r in data.get("notes") or []:
        k = key(r)
        text = str(r.get("note") or "").strip()[:MAX_NOTE]
        if k and text:
            con.execute("""INSERT INTO notes (user_id, book_id, chapter, verse, note, tags)
                           VALUES (?,?,?,?,?,?) ON CONFLICT(user_id, book_id, chapter, verse)
                           DO UPDATE SET note=excluded.note, tags=excluded.tags,
                           updated_at=CURRENT_TIMESTAMP""",
                        (uid, *k, text, clean_tags(str(r.get("tags") or ""))))
            counts["notes"] += 1
    from .plans import PLANS
    for p in data.get("plans") or []:
        pid = p.get("plan_id")
        if pid in PLANS and re.match(r"^\d{4}-\d{2}-\d{2}$", str(p.get("start_date", ""))):
            con.execute("INSERT OR IGNORE INTO plan_enrollments VALUES (?,?,?)",
                        (uid, pid, p["start_date"]))
            for d in p.get("days_done") or []:
                if isinstance(d, int) and 1 <= d <= 400:
                    con.execute("INSERT OR IGNORE INTO plan_days (user_id, plan_id, day) VALUES (?,?,?)",
                                (uid, pid, d))
            counts["plans"] += 1
    con.commit()
    return counts
