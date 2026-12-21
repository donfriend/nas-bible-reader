"""Devotionals: a hub, and "The Turn", a 31-day guided journey through Proverbs by Nathan,
Friend Family Ministries.

The words ship in bible/data/devotionals/the-turn.json (the website uses the same file); the
chapter itself is read from this app's own KJV text. Reading is open to everyone. Progress and
what the reader writes are kept per profile in study.sqlite and sync as the "devotionals"
collection, with the same ids as the website (dv-the-turn-5).
"""
import datetime
import json
import os
import sqlite3

from flask import Blueprint, abort, flash, redirect, render_template, request, url_for

from . import auth, db
from .refs import parse_reference

bp = Blueprint("devotionals", __name__)

DV = "the-turn"
PROVERBS = 20
DATA_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "data", "devotionals", "the-turn.json")
MAX_TEXT = 20000
# The guided steps of a day; today's verse and Jesus' words sit above them.
STEPS = [("pray1", "Begin with prayer", "Pray"), ("read", "Read the chapter", "Read"),
         ("reflect", "Reflection", "Reflect"), ("write", "Think and write", "Write"),
         ("turn", "Today’s turn", "Turn"), ("pray2", "Pray", "Pray")]

SCHEMA = """
CREATE TABLE IF NOT EXISTS devotional_days (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    devotional TEXT NOT NULL,
    day INTEGER NOT NULL,
    done INTEGER NOT NULL DEFAULT 0,
    did INTEGER NOT NULL DEFAULT 0,
    step INTEGER NOT NULL DEFAULT 1,
    journal TEXT NOT NULL DEFAULT '',
    turn_note TEXT NOT NULL DEFAULT '',
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, devotional, day)
);
"""
_cache = {}


def init(path):
    con = sqlite3.connect(path, timeout=10)
    try:
        con.executescript(SCHEMA)
        con.commit()
    finally:
        con.close()


def available():
    return os.path.exists(DATA_FILE)


def turn():
    if "turn" not in _cache:
        with open(DATA_FILE, encoding="utf-8") as f:
            _cache["turn"] = json.load(f)
    return _cache["turn"]


# ---------------------------------------------------------------- progress (also used by cloud sync)

def get_day(uid, dv, day):
    row = db.study().execute("SELECT * FROM devotional_days WHERE user_id=? AND devotional=? AND day=?",
                             (uid, dv, day)).fetchone()
    return dict(row) if row else {"done": 0, "did": 0, "step": 1, "journal": "", "turn_note": ""}


def save_day(con, uid, dv, day, fields):
    """Update the fields given for one day (creating the row). Used by the pages and by sync."""
    row = con.execute("SELECT done, did, step, journal, turn_note FROM devotional_days WHERE user_id=? AND devotional=? AND day=?",
                      (uid, dv, day)).fetchone()
    cur = dict(zip(("done", "did", "step", "journal", "turn_note"), row)) if row else \
        {"done": 0, "did": 0, "step": 1, "journal": "", "turn_note": ""}
    if "done" in fields:
        cur["done"] = 1 if fields["done"] else 0
    if "did" in fields:
        cur["did"] = 1 if fields["did"] else 0
    if "step" in fields:
        try:
            cur["step"] = max(1, min(7, int(fields["step"])))
        except (TypeError, ValueError):
            pass
    for k in ("journal", "turn_note"):
        if k in fields:
            cur[k] = str(fields[k] or "")[:MAX_TEXT]
    con.execute("""INSERT INTO devotional_days (user_id, devotional, day, done, did, step, journal, turn_note, updated_at)
                   VALUES (?,?,?,?,?,?,?,?,CURRENT_TIMESTAMP)
                   ON CONFLICT(user_id, devotional, day) DO UPDATE SET done=excluded.done, did=excluded.did,
                   step=excluded.step, journal=excluded.journal, turn_note=excluded.turn_note, updated_at=CURRENT_TIMESTAMP""",
                (uid, dv, day, cur["done"], cur["did"], cur["step"], cur["journal"], cur["turn_note"]))


def progress(uid):
    t = turn()
    done = {r[0] for r in db.study().execute(
        "SELECT day FROM devotional_days WHERE user_id=? AND devotional=? AND done=1", (uid, DV))}
    nxt = next((d["day"] for d in t["days"] if d["day"] not in done), None)
    total = len(t["days"])
    return {"done": done, "count": len(done), "total": total, "next": nxt,
            "percent": round(100 * len(done) / total) if total else 0}


# ---------------------------------------------------------------- sharing
# The same words as the website (web/src/app/devoshare.js). Links point at the public website so
# they work for whoever receives them.
SITE = "https://nas-bible-reader.pages.dev"


def share_url(n=None):
    return f"{SITE}/devotionals/the-turn" + (f"/day/{n}" if n else "")


def share_journey(t):
    return {"title": t["title"], "text": f"{t['title']}: {t['tagline']}. {t['subtitle']} By {t['author']}.", "url": share_url()}


def share_progress(t, count):
    total = len(t["days"])
    what = f"all {total} days" if count >= total else f"{count} of {total} days"
    verb = "I finished" if count >= total else "I’ve finished"
    return {"title": t["title"], "text": f"{verb} {what} of {t['title']}, {t['tagline'].lower()}.", "url": share_url()}


def share_day(t, d, done):
    total = len(t["days"])
    lead = (f"I just finished Day {d['day']} of {total} in {t['title']}" if done
            else f"I’m on Day {d['day']} of {total} in {t['title']}")
    return {"title": f"{t['title']}: Day {d['day']}",
            "text": f"{lead}: “{d['title']}” (Proverbs {d['chapter']}). Today’s turn: {d['turn']}", "url": share_url(d["day"])}


# ---------------------------------------------------------------- pages

def _ref(text):
    r = parse_reference(text)
    if not r or not r.get("verse"):
        return {"label": text, "href": None}
    return {"label": text, "href": url_for("main.read", book=r["book"], chapter=r["chapter"]) + f"#v{r['verse']}",
            "ref": f"{r['book']}/{r['chapter']}/{r['verse']}", "to": r.get("verse_end") or r["verse"]}


def _part(t, n):
    name = ""
    for start, label in t["parts"].items():
        if n >= int(start):
            name = label
    return name


def _need():
    if not available():
        abort(404)
    return turn()


@bp.route("/devotionals")
def hub():
    t = _need()
    pr = progress(auth.uid())
    return render_template("devotionals.html", page="hub", t=t, pr=pr, share=share_journey(t))


@bp.route("/devotionals/the-turn")
def overview():
    t = _need()
    keys = [int(k) for k in t["parts"]]
    parts = []
    for i, start in enumerate(keys):
        end = keys[i + 1] - 1 if i + 1 < len(keys) else len(t["days"])
        parts.append((t["parts"][str(start)], start, [d for d in t["days"] if start <= d["day"] <= end]))
    pr = progress(auth.uid())
    return render_template("devotionals.html", page="turn", t=t, parts=parts, pr=pr,
                           share=share_journey(t), share_pr=share_progress(t, pr["count"]))


@bp.route("/devotionals/the-turn/<any(begin, end):which>")
def prose(which):
    t = _need()
    part = t["introduction"] if which == "begin" else t["closing"]
    return render_template("devotionals.html", page="prose", t=t, part=part, which=which)


@bp.route("/devotionals/the-turn/day/<int:n>")
def day(n):
    t = _need()
    if not 1 <= n <= len(t["days"]):
        abort(404)
    d = t["days"][n - 1]
    rec = get_day(auth.uid(), DV, n)
    try:
        step = int(request.args.get("step") or 0)
    except ValueError:
        step = 0
    if not 1 <= step <= len(STEPS):
        step = min(max(rec["step"], 1), len(STEPS))
    verses = []
    if STEPS[step - 1][0] == "read":
        verses = db.bible("kjv").execute(
            "SELECT number, text FROM verses WHERE book_id=? AND chapter=? ORDER BY number", (PROVERBS, d["chapter"])).fetchall()
    return render_template("devotionals.html", page="day", t=t, d=d, n=n, rec=rec, step=step, steps=STEPS,
                           key=STEPS[step - 1][0], verses=verses, part=_part(t, n), pr=progress(auth.uid()),
                           key_ref=_ref(d["keyVerse"]["ref"]), jesus_ref=_ref(d["jesus"]["ref"]),
                           next_day=t["days"][n] if n < len(t["days"]) else None,
                           share=share_day(t, d, bool(rec["done"])), share_done=share_day(t, d, True))


@bp.route("/devotionals/the-turn/day/<int:n>", methods=["POST"])
def day_save(n):
    t = _need()
    if not 1 <= n <= len(t["days"]):
        abort(404)
    f = request.form
    fields = {}
    for k in ("journal", "turn_note"):
        if k in f:
            fields[k] = f.get(k, "").strip()
    if "did_form" in f:
        fields["did"] = bool(f.get("did"))
    if "done" in f:
        fields["done"] = f.get("done") == "1"
    try:
        step = max(1, min(len(STEPS), int(f.get("step") or 1)))
    except ValueError:
        step = 1
    con = db.study()
    prev = get_day(auth.uid(), DV, n)
    fields["step"] = max(prev["step"], step)
    save_day(con, auth.uid(), DV, n, fields)
    con.commit()
    if fields.get("done") and not prev["done"]:
        from .everyday import record
        record(auth.uid(), datetime.date.today(), "devotional")
        flash(f"Day {n} complete. Well done." + (f" Day {n + 1} is ready when you are." if n < len(t["days"]) else ""))
    elif "done" in fields:
        flash(f"Day {n} marked as not complete." if not fields["done"] else f"Day {n} complete.")
    else:
        flash("Saved.")
    return redirect(url_for("devotionals.day", n=n, step=step))
