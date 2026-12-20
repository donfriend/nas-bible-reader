"""Everyday features that need no server: verse of the day, prayer list and
reading streaks. Personal data is per profile in study.sqlite."""
import datetime
import os
import sqlite3

from flask import (Blueprint, abort, current_app, flash, redirect, render_template, request,
                   url_for)

from . import auth, db
from .refs import format_ref, parse_reference

bp = Blueprint("everyday", __name__)

SCHEMA = """
CREATE TABLE IF NOT EXISTS prayers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    details TEXT NOT NULL DEFAULT '',
    verses TEXT NOT NULL DEFAULT '',
    tags TEXT NOT NULL DEFAULT '',
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    answered_on TEXT,
    answer_note TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_prayers_user ON prayers(user_id, answered_on);
CREATE TABLE IF NOT EXISTS reading_days (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    day TEXT NOT NULL,
    kinds TEXT NOT NULL DEFAULT '',
    PRIMARY KEY (user_id, day)
);
"""
KINDS = ("read", "plan", "devotional")
VOTD_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "data", "verse-of-day.txt")
_votd = []


def init(path):
    con = sqlite3.connect(path, timeout=10)
    try:
        con.executescript(SCHEMA)
        con.commit()
    finally:
        con.close()


# ---------------------------------------------------------------- dates

def parse_day(value, today=None):
    """A YYYY-MM-DD date from the device, trusted only within a day of the server's date
    (time zones), so the streak follows the reader's own calendar."""
    today = today or datetime.date.today()
    try:
        d = datetime.date.fromisoformat(str(value))
    except ValueError:
        return today
    return d if abs((d - today).days) <= 1 else today


def day_index(d):
    """0..365 with Feb 29 at 59 in every year, so each date keeps its own verse."""
    leap = datetime.date(2024, d.month, d.day)
    return (leap - datetime.date(2024, 1, 1)).days


# ---------------------------------------------------------------- verse of the day

def votd_refs():
    if not _votd:
        with open(VOTD_FILE, encoding="utf-8") as f:
            _votd.extend(l.strip() for l in f if l.strip() and not l.startswith("#"))
    return _votd


def verse_of_day(d, code="kjv"):
    chapters = current_app.config["CHAPTERS"]
    ref = parse_reference(votd_refs()[day_index(d)], chapters)
    if not ref:
        return None
    end = ref["verse_end"] or ref["verse"]
    rows = db.bible(code).execute(
        "SELECT number, text FROM verses WHERE book_id=? AND chapter=? AND number BETWEEN ? AND ? "
        "ORDER BY number", (ref["book"], ref["chapter"], ref["verse"], end)).fetchall()
    return {"date": d.isoformat(), "label": format_ref(ref["book"], ref["chapter"], ref["verse"], ref["verse_end"]),
            "text": " ".join(t for _, t in rows), "book": ref["book"], "chapter": ref["chapter"],
            "verse": ref["verse"], "to": end,
            "url": url_for("main.read", book=ref["book"], chapter=ref["chapter"]) + f"#v{ref['verse']}"}


@bp.route("/api/votd")
def api_votd():
    code = request.args.get("t") or request.cookies.get("trans") or "kjv"
    v = verse_of_day(parse_day(request.args.get("date")), code)
    if not v:
        abort(404)
    return v


@bp.app_template_global()
def votd_today():
    code = request.cookies.get("trans") or "kjv"
    try:
        return verse_of_day(datetime.date.today(), code)
    except Exception:  # never break a page over the verse of the day
        current_app.logger.exception("verse of the day")
        return None


# ---------------------------------------------------------------- streaks

def record(uid, day, kind):
    if kind not in KINDS:
        raise ValueError(kind)
    con = db.study()
    row = con.execute("SELECT kinds FROM reading_days WHERE user_id=? AND day=?",
                      (uid, day.isoformat())).fetchone()
    kinds = set(filter(None, (row[0] if row else "").split(","))) | {kind}
    con.execute("INSERT INTO reading_days (user_id, day, kinds) VALUES (?,?,?) "
                "ON CONFLICT (user_id, day) DO UPDATE SET kinds=excluded.kinds",
                (uid, day.isoformat(), ",".join(sorted(kinds))))
    con.commit()


def streaks(uid, today=None, weeks=18):
    today = today or datetime.date.today()
    days = {datetime.date.fromisoformat(d) for (d,) in db.study().execute(
        "SELECT day FROM reading_days WHERE user_id=?", (uid,))}
    # current: ending today, or yesterday if today isn't done yet (not broken until a day is missed)
    cur, d = 0, today if today in days else today - datetime.timedelta(days=1)
    while d in days:
        cur += 1
        d -= datetime.timedelta(days=1)
    best, run, prev = 0, 0, None
    for d in sorted(days):
        run = run + 1 if prev and (d - prev).days == 1 else 1
        best, prev = max(best, run), d
    # heatmap: whole weeks (Sunday first) ending this week
    end = today + datetime.timedelta(days=(5 - today.weekday()) % 7)  # Saturday
    start = end - datetime.timedelta(days=weeks * 7 - 1)
    cells = []
    d = start
    while d <= end:
        cells.append({"date": d.isoformat(), "read": d in days, "future": d > today,
                      "label": f"{d.strftime('%A, %B')} {d.day}"})  # %-d isn't portable to Windows
        d += datetime.timedelta(days=1)
    return {"current": cur, "best": best, "today": today in days, "total": len(days),
            "weeks": [cells[i:i + 7] for i in range(0, len(cells), 7)]}


@bp.app_template_global()
def streak_summary():
    return streaks(auth.uid()) if auth.current_user() else None


@bp.route("/api/devotional-read", methods=["POST"])
def api_devotional_read():
    record(auth.uid(), parse_day((request.get_json(silent=True) or {}).get("date")), "devotional")
    return {"ok": True}


@bp.route("/api/streak", methods=["GET", "POST"])
def api_streak():
    today = parse_day(request.args.get("date") or (request.get_json(silent=True) or {}).get("date"))
    if request.method == "POST":
        kind = (request.get_json(silent=True) or {}).get("kind", "read")
        if kind not in KINDS:
            abort(400)
        record(auth.uid(), today, kind)
    s = streaks(auth.uid(), today)
    return {k: s[k] for k in ("current", "best", "today", "total")}


# ---------------------------------------------------------------- verse images

@bp.route("/api/save-image", methods=["POST"])
def api_save_image():
    """Desktop app only: save a verse image to the Downloads folder (the app window
    can't always offer a browser-style download)."""
    if not current_app.config.get("DESKTOP"):
        abort(404)
    import base64
    import re
    data = (request.get_json(silent=True) or {}).get("png", "")
    if not data.startswith("data:image/png;base64,"):
        abort(400)
    raw = base64.b64decode(data.split(",", 1)[1], validate=True)
    if len(raw) > 8_000_000 or not raw.startswith(b"\x89PNG"):
        abort(400)
    name = re.sub(r"[^A-Za-z0-9 _-]+", "", (request.get_json(silent=True) or {}).get("name", "Verse"))[:60] or "Verse"
    folder = os.path.join(os.path.expanduser("~"), "Downloads")
    os.makedirs(folder, exist_ok=True)
    path = os.path.join(folder, name + ".png")
    n = 1
    while os.path.exists(path):
        n += 1
        path = os.path.join(folder, f"{name} ({n}).png")
    with open(path, "wb") as f:
        f.write(raw)
    return {"saved": path, "name": os.path.basename(path)}


# ---------------------------------------------------------------- prayer list

def _clean_tags(s):
    out = []
    for t in (s or "").replace(",", " ").split():
        t = "".join(ch for ch in t.lower().lstrip("#") if ch.isalnum() or ch in "-_")[:30]
        if t and t not in out:
            out.append(t)
    return ",".join(out[:12])


def _clean_verses(s):
    """Keep the references that parse; returns (stored text, [link dicts], [unreadable])."""
    chapters = current_app.config["CHAPTERS"]
    keep, bad = [], []
    for part in (s or "").replace(";", "\n").splitlines():
        part = part.strip()
        if not part:
            continue
        r = parse_reference(part, chapters)
        if r:
            keep.append(format_ref(r["book"], r["chapter"], r["verse"], r["verse_end"]))
        else:
            bad.append(part)
    return "; ".join(keep[:20]), bad


def verse_links(stored):
    chapters = current_app.config["CHAPTERS"]
    out = []
    for part in filter(None, (p.strip() for p in (stored or "").split(";"))):
        r = parse_reference(part, chapters)
        if r:
            v = r["verse"] or 1
            out.append({"label": part, "ref": f"{r['book']}/{r['chapter']}/{v}", "to": r["verse_end"] or v,
                        "href": url_for("main.read", book=r["book"], chapter=r["chapter"]) + f"#v{v}"})
    return out


def _own(pid):
    row = db.study().execute("SELECT * FROM prayers WHERE id=? AND user_id=?", (pid, auth.uid())).fetchone()
    if not row:
        abort(404)
    return row


@bp.route("/prayer")
def prayer_list():
    show = request.args.get("show", "active")
    show = show if show in ("active", "answered", "all") else "active"
    tag = _clean_tags(request.args.get("tag", "")).split(",")[0]
    con = db.study()
    where, args = ["user_id=?"], [auth.uid()]
    if show == "active":
        where.append("answered_on IS NULL")
    elif show == "answered":
        where.append("answered_on IS NOT NULL")
    if tag:
        where.append("(',' || tags || ',') LIKE ?")
        args.append(f"%,{tag},%")
    rows = con.execute(f"SELECT * FROM prayers WHERE {' AND '.join(where)} "
                       "ORDER BY answered_on IS NOT NULL, COALESCE(answered_on, created_at) DESC, id DESC",
                       args).fetchall()
    counts = dict(con.execute("SELECT answered_on IS NOT NULL, count(*) FROM prayers WHERE user_id=? GROUP BY 1",
                              (auth.uid(),)).fetchall())
    tags = sorted({t for (ts,) in con.execute("SELECT tags FROM prayers WHERE user_id=?", (auth.uid(),))
                   for t in ts.split(",") if t})
    items = [dict(r, links=verse_links(r["verses"]), tag_list=[t for t in r["tags"].split(",") if t]) for r in rows]
    edit = _own(int(request.args["edit"])) if request.args.get("edit", "").isdigit() else None
    return render_template("prayer.html", items=items, show=show, tag=tag, tags=tags, edit=edit,
                           active_count=counts.get(0, 0), answered_count=counts.get(1, 0),
                           today=datetime.date.today().isoformat())


@bp.route("/prayer", methods=["POST"])
def prayer_save():
    f = request.form
    title = f.get("title", "").strip()[:200]
    if not title:
        flash("Give the prayer request a short title.")
        return redirect(url_for("everyday.prayer_list"))
    verses, bad = _clean_verses(f.get("verses", ""))
    vals = (title, f.get("details", "").strip()[:5000], verses, _clean_tags(f.get("tags")))
    con = db.study()
    if f.get("id", "").isdigit():
        _own(int(f["id"]))
        con.execute("UPDATE prayers SET title=?, details=?, verses=?, tags=? WHERE id=? AND user_id=?",
                    vals + (int(f["id"]), auth.uid()))
        msg = "Prayer request updated."
    else:
        con.execute("INSERT INTO prayers (title, details, verses, tags, user_id) VALUES (?,?,?,?,?)",
                    vals + (auth.uid(),))
        msg = "Prayer request added."
    con.commit()
    if bad:
        msg += " Couldn't read: " + ", ".join(bad[:5]) + "."
    flash(msg)
    return redirect(url_for("everyday.prayer_list"))


@bp.route("/prayer/<int:pid>/answered", methods=["POST"])
def prayer_answered(pid):
    _own(pid)
    con = db.study()
    if request.form.get("undo"):
        con.execute("UPDATE prayers SET answered_on=NULL, answer_note='' WHERE id=? AND user_id=?",
                    (pid, auth.uid()))
        flash("Moved back to active requests.")
    else:
        on = parse_day(request.form.get("date"))
        con.execute("UPDATE prayers SET answered_on=?, answer_note=? WHERE id=? AND user_id=?",
                    (on.isoformat(), request.form.get("note", "").strip()[:2000], pid, auth.uid()))
        flash("Marked as answered. Praise God!")
    con.commit()
    return redirect(url_for("everyday.prayer_list", show=request.form.get("show", "active")))


@bp.route("/prayer/<int:pid>/delete", methods=["POST"])
def prayer_delete(pid):
    _own(pid)
    con = db.study()
    con.execute("DELETE FROM prayers WHERE id=? AND user_id=?", (pid, auth.uid()))
    con.commit()
    flash("Prayer request deleted.")
    return redirect(url_for("everyday.prayer_list"))
