"""Devotionals: a hub, and guided journeys by Nathan, Friend Family Ministries: "The Turn"
(31 days in Proverbs) and "Overcoming Anxiety" (7 days).

The words ship in bible/data/devotionals/<id>.json (the website uses the same files). New and
updated devotionals published with Devotional Studio come from the API (v1/devotionals/index.json
and <id>.json, live the moment they're published), or from the public website's copy when the API
can't be reached: fetched in the background at most every 10 minutes,
kept in the data folder for offline use, and checked before use; the bundled files are the
fallback. Each day's reading is read from this app's own KJV text. Reading is open to everyone. Progress and
what the reader writes are kept per profile in study.sqlite and sync as the "devotionals"
collection, with the same ids as the website (dv-the-turn-5).
"""
import datetime
import json
import os
import re
import sqlite3
import threading
import time
import urllib.request

from flask import Blueprint, abort, current_app, flash, has_app_context, redirect, render_template, request, url_for

from . import auth, db
from .refs import parse_reference

bp = Blueprint("devotionals", __name__)

# The guided devotionals bundled with the app, in the order the hub shows them (the fallback list).
DEVOS = ["the-turn", "start-here", "return", "overcoming-anxiety", "which-way", "daily-light", "faiths-checkbook"]
API_REMOTE = "https://gatherbible.app/v1/devotionals"   # Devotional Studio publishes here
REMOTE = "https://gatherbible.app/data/devotionals"                  # the website's copy, if the API is down
SOURCES = (API_REMOTE, REMOTE)
REFRESH_EVERY = 600          # seconds between checks of the website
TIMEOUT = 3                  # seconds per request
ID = re.compile(r"^[a-z0-9-]{2,60}$")
PROVERBS = 20
DATA_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "data", "devotionals")
DATA_FILE = os.path.join(DATA_DIR, "the-turn.json")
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
_cache = {}                  # bundled devotionals, read once
_remote = {"order": None, "items": {}, "last": 0.0, "dir": None, "loaded": False, "busy": False}
_lock = threading.Lock()


def init(path):
    con = sqlite3.connect(path, timeout=10)
    try:
        con.executescript(SCHEMA)
        # 2.30: "left" (set aside, hidden from Continue), shared with the website.
        cols = {r[1] for r in con.execute("PRAGMA table_info(devotional_days)")}
        if "left" not in cols:
            con.execute("ALTER TABLE devotional_days ADD COLUMN left INTEGER NOT NULL DEFAULT 0")
        con.commit()
    finally:
        con.close()
    with _lock:
        _remote.update(order=None, items={}, last=0.0, loaded=False, busy=False,
                       dir=os.path.join(os.path.dirname(os.path.abspath(path)), "devotionals-cache"))


def _file(dv):
    return os.path.join(DATA_DIR, f"{dv}.json")


# ---------------------------------------------------------------- devotionals from the website

def _str(x):
    return isinstance(x, str) and x.strip() != ""


def valid_daily(t, dv):
    """A classic daily reading's description ({type: "daily"}); its months live in <id>/MM.json."""
    return (isinstance(t, dict) and t.get("id") == dv and t.get("type") == "daily"
            and all(_str(t.get(k)) for k in ("title", "author"))
            and all(t.get(k) is None or _str(t[k]) for k in ("subtitle", "tagline", "lede", "source", "category"))
            and (t.get("year") is None or isinstance(t["year"], int)))


def valid_part(x):
    if not isinstance(x, dict):
        return False
    v = x.get("verse")
    if v is not None and not (isinstance(v, dict) and _str(v.get("ref")) and _str(v.get("text"))):
        return False
    paras, passages = x.get("paragraphs") or [], x.get("passages") or []
    if not isinstance(paras, list) or not all(_str(p) for p in paras):
        return False
    if not isinstance(passages, list) or not all(isinstance(q, dict) and _str(q.get("ref")) and _str(q.get("text")) for q in passages):
        return False
    return bool(paras or passages or v) and (x.get("title") is None or _str(x["title"]))


def valid_month(m):
    if not isinstance(m, dict) or not 1 <= len(m) <= 31:
        return False
    for k, e in m.items():
        if not re.fullmatch(r"\d\d", k) or not isinstance(e, dict):
            return False
        parts = [e[p] for p in ("morning", "evening") if p in e] or [e]
        if not all(valid_part(x) for x in parts):
            return False
    return True


def valid(t, dv):
    """True when t is a devotional this app can show safely (the shape Devotional Studio writes)."""
    if isinstance(t, dict) and t.get("type") == "daily":
        return valid_daily(t, dv)
    try:
        if not isinstance(t, dict) or t.get("id") != dv or not all(_str(t.get(k)) for k in ("title", "subtitle", "tagline", "lede", "author")):
            return False
        days = t.get("days")
        if not isinstance(days, list) or not 1 <= len(days) <= 366:
            return False
        for i, d in enumerate(days, 1):
            if not isinstance(d, dict) or d.get("day") != i:
                return False
            if not all(_str(d.get(k)) for k in ("title", "theme", "question", "turn", "todo", "prayer")):
                return False
            if not all(isinstance(d.get(k), dict) and _str(d[k].get("ref")) and _str(d[k].get("text")) for k in ("keyVerse", "jesus")):
                return False
            if not isinstance(d.get("reflection"), list) or not d["reflection"] or not all(_str(x) for x in d["reflection"]):
                return False
            r = d.get("reading")
            if r is not None:
                if not (isinstance(r, dict) and _str(r.get("label")) and isinstance(r.get("book"), int) and 1 <= r["book"] <= 66
                        and isinstance(r.get("chapter"), int) and r["chapter"] >= 1):
                    return False
                if any(k in r and not isinstance(r[k], int) for k in ("from", "to")):
                    return False
            elif not isinstance(d.get("chapter"), int):
                return False
            a = d.get("audio")
            if a is not None and not (isinstance(a, str) and re.fullmatch(r"/audio/[A-Za-z0-9/_.-]+\.mp3", a) and ".." not in a):
                return False
        for k in ("introduction", "closing"):
            part = t.get(k)
            if part is not None and not (isinstance(part, dict) and _str(part.get("title")) and isinstance(part.get("paragraphs"), list)):
                return False
        if t.get("parts") is not None and not isinstance(t["parts"], dict):
            return False
        return True
    except Exception:
        return False


def _fetch(url):
    """GET a JSON document from the website (patched in tests)."""
    req = urllib.request.Request(url, headers={"Accept": "application/json", "Cache-Control": "no-cache"})
    with urllib.request.urlopen(req, timeout=TIMEOUT) as r:
        return json.loads(r.read(2_000_000).decode("utf-8"))


def _remote_on():
    if not has_app_context():
        return False
    return bool(current_app.config.get("DEVOTIONALS_REMOTE", not current_app.config.get("TESTING")))


def _read_disk():
    """The last good copy from the website, kept in the data folder."""
    d = _remote["dir"]
    if not d:
        return
    try:
        with open(os.path.join(d, "index.json"), encoding="utf-8") as f:
            order = [x for x in json.load(f).get("devotionals", []) if isinstance(x, str) and ID.fullmatch(x)]
    except (OSError, ValueError, AttributeError):
        return
    items = {}
    for dv in order:
        try:
            with open(os.path.join(d, f"{dv}.json"), encoding="utf-8") as f:
                t = json.load(f)
        except (OSError, ValueError):
            continue
        if valid(t, dv):
            items[dv] = t
    with _lock:
        _remote["order"], _remote["items"] = order, items


def _write_disk(order, items):
    d = _remote["dir"]
    if not d:
        return
    try:
        os.makedirs(d, exist_ok=True)
        for name, value in [(f"{dv}.json", t) for dv, t in items.items()] + [("index.json", {"devotionals": order})]:
            tmp = os.path.join(d, name + ".tmp")
            with open(tmp, "w", encoding="utf-8") as f:
                json.dump(value, f, ensure_ascii=False)
            os.replace(tmp, os.path.join(d, name))
    except OSError:
        pass


def _fetch_any(name, sources=SOURCES):
    """The first good answer from the API, then the website."""
    err = None
    for base in sources:
        try:
            return _fetch(f"{base}/{name}"), base
        except Exception as e:   # offline, an error, or not there
            err = e
    raise err or OSError("no source")


def refresh_now():
    """Fetch the list and each devotional (API first, then the website). Keeps the previous copy of anything that fails."""
    order = []
    for base in SOURCES:
        try:
            idx = _fetch(f"{base}/index.json")
        except Exception:
            continue
        order = [x for x in (idx.get("devotionals") if isinstance(idx, dict) else None) or [] if isinstance(x, str) and ID.fullmatch(x)]
        if order:
            break
    if not order:
        return False
    # Each one from where the list came from; from the API, fall back to the website only if the API fails.
    sources = SOURCES[SOURCES.index(base):]
    with _lock:
        items = dict(_remote["items"])
    for dv in order:
        try:
            t, _ = _fetch_any(f"{dv}.json", sources)
        except Exception:
            continue
        if valid(t, dv):
            items[dv] = t
    items = {dv: t for dv, t in items.items() if dv in order}
    with _lock:
        _remote["order"], _remote["items"] = order, items
    _write_disk(order, items)
    return True


def _refresh():
    """At most every 10 minutes. The first time, use the saved copy; only with none at all wait on the
    website once (up to a few seconds). Every later check runs in the background."""
    if not _remote_on():
        return
    now = time.time()
    with _lock:
        first = not _remote["loaded"]
        due = now - _remote["last"] >= REFRESH_EVERY and not _remote["busy"]
        if first:
            _remote["loaded"] = True
        if due:
            _remote["last"], _remote["busy"] = now, True
    if first:
        _read_disk()
    if not due:
        return

    def run():
        try:
            refresh_now()
        finally:
            with _lock:
                _remote["busy"] = False
    if first and not _remote["items"]:
        run()
    else:
        threading.Thread(target=run, name="devotionals-refresh", daemon=True).start()


def ids():
    """The devotionals to show, in hub order: the website's list (what this app can show of it), else the bundled list."""
    _refresh()
    with _lock:
        order, items = _remote["order"], dict(_remote["items"])
    if order:
        shown = [dv for dv in order if dv in items or os.path.exists(_file(dv))]
        if shown:
            return shown
    return [dv for dv in DEVOS if os.path.exists(_file(dv))]


def available(dv="the-turn"):
    return bool(isinstance(dv, str) and ID.fullmatch(dv)) and dv in ids()


def load(dv):
    with _lock:
        t = _remote["items"].get(dv)
    if t is not None:
        return t
    if dv not in _cache:
        with open(_file(dv), encoding="utf-8") as f:
            _cache[dv] = json.load(f)
    return _cache[dv]


def daily_month(dv, mm):
    """One month of a daily reading: bundled with the app, else the saved copy, else from the website."""
    if not (ID.fullmatch(dv) and re.fullmatch(r"(0[1-9]|1[0-2])", mm)):
        return None
    key = (dv, mm)
    if key in _cache:
        return _cache[key]
    m = None
    for base in (DATA_DIR, _remote["dir"]):
        if not base:
            continue
        try:
            with open(os.path.join(base, dv, f"{mm}.json"), encoding="utf-8") as f:
                m = json.load(f)
            break
        except (OSError, ValueError):
            m = None
    if m is None and _remote_on():
        try:
            m, _ = _fetch_any(f"{dv}/{mm}.json")
        except Exception:
            m = None
        if valid_month(m) and _remote["dir"]:
            try:
                os.makedirs(os.path.join(_remote["dir"], dv), exist_ok=True)
                with open(os.path.join(_remote["dir"], dv, f"{mm}.json"), "w", encoding="utf-8") as f:
                    json.dump(m, f, ensure_ascii=False)
            except OSError:
                pass
    if not valid_month(m):
        return None
    _cache[key] = m
    return m


# ---------------------------------------------------------------- the library: sections, seasons, dates
# The same rules as the website (web/src/app/devolib.js).
SECTIONS = ["Featured", "Topics", "Seasons", "Bible journeys", "Classics"]


def section_of(t):
    c = t.get("category")
    return c if c in SECTIONS and c != "Featured" else "Featured"


def group_library(items):
    """items: [{"t": devotional, ...}] -> [(section, [items])] in SECTIONS order, empty ones left out."""
    out = [(name, [it for it in items if section_of(it["t"]) == name]) for name in SECTIONS]
    return [(name, its) for name, its in out if its]


def easter(year):
    a, b, c = year % 19, year // 100, year % 100
    d, e = b // 4, b % 4
    f = (b + 8) // 25
    g = (b - f + 1) // 3
    h = (19 * a + b - d - g + 15) % 30
    i, k = c // 4, c % 4
    l_ = (32 + 2 * e + 2 * i - h - k) % 7
    m = (a + 11 * h + 22 * l_) // 451
    return datetime.date(year, (h + l_ - 7 * m + 114) // 31, (h + l_ - 7 * m + 114) % 31 + 1)


SEASONS = {
    "advent": lambda y: (datetime.date(y, 11, 25), datetime.date(y, 12, 25)),
    "holy-week": lambda y: (easter(y) - datetime.timedelta(days=10), easter(y) + datetime.timedelta(days=1)),
    "fresh-start": lambda y: (datetime.date(y, 1, 1), datetime.date(y, 1, 14)),
}


def in_season(t, today=None):
    span = SEASONS.get(t.get("id"))
    if not span:
        return False
    today = today or datetime.date.today()
    lo, hi = span(today.year)
    return lo <= today <= hi


LEAP = 2024
MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]


def valid_key(k):
    m = re.fullmatch(r"(\d\d)-(\d\d)", k or "")
    if not m:
        return False
    try:
        datetime.date(LEAP, int(m.group(1)), int(m.group(2)))
        return True
    except ValueError:
        return False


def key_of(d):
    return f"{d.month:02d}-{d.day:02d}"


def step_key(k, by):
    mm, dd = (int(x) for x in k.split("-"))
    return key_of(datetime.date(LEAP, mm, dd) + datetime.timedelta(days=by))


def key_label(k):
    mm, dd = (int(x) for x in k.split("-"))
    return f"{MONTH_NAMES[mm - 1]} {dd}"


# ---------------------------------------------------------------- search (same rules as web/src/app/devolib.js)

def fold(s):
    import unicodedata
    s = unicodedata.normalize("NFD", str(s or ""))
    s = "".join(ch for ch in s if not unicodedata.combining(ch)).lower().replace("’", "").replace("'", "")
    return re.sub(r"[^a-z0-9]+", " ", s).strip()


def stem(w):
    if len(w) > 4 and (w.endswith("ies") or w.endswith("ied")):
        return w[:-3] + "y"
    if len(w) > 5 and w.endswith("ying"):
        return w[:-3]
    if len(w) > 5 and w.endswith("ing"):
        return re.sub(r"(.)\1$", r"\1", w[:-3])
    if len(w) > 4 and w.endswith("ed"):
        return re.sub(r"(.)\1$", r"\1", w[:-2])
    if len(w) > 4 and re.search(r"(sh|ch|x|ss)es$", w):
        return w[:-2]
    if len(w) > 3 and w.endswith("s") and not w.endswith("ss") and not w.endswith("us"):
        return w[:-1]
    return w


def search_words(t):
    days = " ".join(f"{d.get('title', '')} {d.get('theme', '')}" for d in t["days"]) if isinstance(t.get("days"), list) else (t.get("terms") or "")
    text = " ".join(str(x or "") for x in (t.get("title"), t.get("subtitle"), t.get("tagline"), t.get("lede"), t.get("category"),
                                           t.get("author"), " ".join(t.get("tags") or []), days))
    out = []
    for w in fold(text).split():
        for x in (w, stem(w)):
            if x not in out:
                out.append(x)
    return out


def matches(t, query):
    q = fold(query).split()
    if not q:
        return True
    have = search_words(t)
    return all(any(h.startswith(w) or h.startswith(stem(w)) or stem(h) == stem(w) for h in have) for w in q)


def audio_src(d):
    """A narration bundled with the app plays from here; one published since plays from the ministry's media storage."""
    a = d.get("audio")
    if not a:
        return None
    static = os.path.join(os.path.dirname(os.path.abspath(__file__)), "static", a.lstrip("/"))
    return url_for("static", filename=a.lstrip("/")) if os.path.exists(static) else MEDIA + "/" + a.lstrip("/")


def turn():
    return load("the-turn")


def reading(d):
    """A day reads a passage ({label, book, chapter, from, to}) or, in The Turn, a chapter of Proverbs."""
    return d.get("reading") or {"label": f"Proverbs {d['chapter']}", "book": PROVERBS, "chapter": d["chapter"]}


# ---------------------------------------------------------------- progress (also used by cloud sync)

def get_day(uid, dv, day):
    row = db.study().execute("SELECT * FROM devotional_days WHERE user_id=? AND devotional=? AND day=?",
                             (uid, dv, day)).fetchone()
    return dict(row) if row else {"done": 0, "did": 0, "step": 1, "journal": "", "turn_note": ""}


def save_day(con, uid, dv, day, fields):
    """Update the fields given for one day (creating the row). Used by the pages and by sync."""
    row = con.execute("SELECT done, did, step, journal, turn_note, left FROM devotional_days WHERE user_id=? AND devotional=? AND day=?",
                      (uid, dv, day)).fetchone()
    cur = dict(zip(("done", "did", "step", "journal", "turn_note", "left"), row)) if row else \
        {"done": 0, "did": 0, "step": 1, "journal": "", "turn_note": "", "left": 0}
    # Left (set aside): doing anything on a day picks the devotional back up, as on the website.
    cur["left"] = 1 if fields.get("left") else 0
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
    con.execute("""INSERT INTO devotional_days (user_id, devotional, day, done, did, step, journal, turn_note, left, updated_at)
                   VALUES (?,?,?,?,?,?,?,?,?,CURRENT_TIMESTAMP)
                   ON CONFLICT(user_id, devotional, day) DO UPDATE SET done=excluded.done, did=excluded.did,
                   step=excluded.step, journal=excluded.journal, turn_note=excluded.turn_note, left=excluded.left, updated_at=CURRENT_TIMESTAMP""",
                (uid, dv, day, cur["done"], cur["did"], cur["step"], cur["journal"], cur["turn_note"], cur["left"]))


def progress(uid, t=None):
    t = t or turn()
    done = {r[0] for r in db.study().execute(
        "SELECT day FROM devotional_days WHERE user_id=? AND devotional=? AND done=1", (uid, t["id"]))}
    nxt = next((d["day"] for d in t["days"] if d["day"] not in done), None)
    total = len(t["days"])
    rows = db.study().execute("SELECT left, updated_at FROM devotional_days WHERE user_id=? AND devotional=?", (uid, t["id"])).fetchall()
    left = bool(rows) and all(r[0] for r in rows)
    last = max((r[1] or "" for r in rows), default="")
    return {"done": done, "count": len(done), "total": total, "next": nxt, "left": left, "last": last,
            "percent": round(100 * len(done) / total) if total else 0}


def leave(uid, dv):
    """Set a devotional aside: keep its days, stop showing it as one you're partway through."""
    con = db.study()
    for (day,) in con.execute("SELECT day FROM devotional_days WHERE user_id=? AND devotional=?", (uid, dv)).fetchall():
        save_day(con, uid, dv, day, {"left": True})
    con.commit()


def start_over(uid, dv):
    """Clear every day of a devotional, journal included (the next sync sends the deletions to the website)."""
    con = db.study()
    con.execute("DELETE FROM devotional_days WHERE user_id=? AND devotional=?", (uid, dv))
    con.commit()


# ---------------------------------------------------------------- sharing
# The same words as the website (web/src/app/devoshare.js). Links point at the public website so
# they work for whoever receives them.
SITE = "https://gatherbible.app"
MEDIA = "https://gather-bible-media.nyc3.cdn.digitaloceanspaces.com"   # recordings published since a release


def share_url(n=None, dv="the-turn"):
    return f"{SITE}/devotionals/{dv}" + (f"/day/{n}" if n else "")


def share_journey(t):
    bits = [f"{t['title']}: {t['tagline']}." if t.get("tagline") else f"{t['title']}.", t.get("subtitle"),
            f"By {t['author']}." if t.get("author") else None]
    return {"title": t["title"], "text": " ".join(b for b in bits if b), "url": share_url(None, t["id"])}


def share_daily(t, key, part, label):
    q = f"?date={key}" + (f"&part={part}" if part else "")
    return {"title": t["title"], "text": f"{t['title']}: {label}", "url": f"{SITE}/devotionals/{t['id']}{q}"}


SPURGEON_SHARE = {"title": "Spurgeon’s Morning and Evening", "text": "Spurgeon’s Morning and Evening: a short reading to begin and end each day.",
                  "url": f"{SITE}/devotional"}


def share_progress(t, count):
    total = len(t["days"])
    what = f"all {total} days" if count >= total else f"{count} of {total} days"
    verb = "I finished" if count >= total else "I’ve finished"
    return {"title": t["title"], "text": f"{verb} {what} of {t['title']}, {t['tagline'].lower()}.", "url": share_url(None, t["id"])}


def share_day(t, d, done):
    total = len(t["days"])
    lead = (f"I just finished Day {d['day']} of {total} in {t['title']}" if done
            else f"I’m on Day {d['day']} of {total} in {t['title']}")
    return {"title": f"{t['title']}: Day {d['day']}",
            "text": f"{lead}: “{d['title']}” ({reading(d)['label']}). Today’s turn: {d['turn']}", "url": share_url(d["day"], t["id"])}


# ---------------------------------------------------------------- pages

def _ref(text):
    # "Mark 10:13,16" links to its first verse; the label keeps the whole reference.
    r = parse_reference(re.sub(r"(\d)\s*,[\d,\s\u2013-]*$", r"\1", text))
    if not r or not r.get("verse"):
        return {"label": text, "href": None}
    return {"label": text, "href": url_for("main.read", book=r["book"], chapter=r["chapter"]) + f"#v{r['verse']}",
            "ref": f"{r['book']}/{r['chapter']}/{r['verse']}", "to": r.get("verse_end") or r["verse"]}


def _part(t, n):
    name = ""
    for start, label in (t.get("parts") or {}).items():
        if n >= int(start):
            name = label
    return name


def _need(dv, guided=False):
    if not available(dv):
        abort(404)
    t = load(dv)
    if guided and t.get("type") == "daily":
        abort(404)
    return t


@bp.route("/devotionals")
def hub():
    uid = auth.uid()
    items = []
    for x in ids():
        t = load(x)
        it = {"t": t, "words": " ".join(search_words(t)), "section": section_of(t)}
        it["share"] = share_journey(t)
        if t.get("type") == "daily":
            it["daily"] = True
        else:
            it["pr"] = progress(uid, t)
        items.append(it)
    if not items:
        abort(404)
    # Journeys you've started and not finished (and haven't left) come first, the latest at the front.
    going = sorted((it for it in items if it.get("pr") and it["pr"]["count"] and it["pr"]["next"] and not it["pr"]["left"]),
                   key=lambda it: it["pr"]["last"], reverse=True)
    going_ids = {it["t"]["id"] for it in going}
    sections = group_library([it for it in items if it["t"]["id"] not in going_ids])
    if going:
        sections.insert(0, ("Continue", going))
    if not any(name == "Classics" for name, _ in sections):
        sections.append(("Classics", []))
    season = [it["t"] for it in items if in_season(it["t"])]
    spurgeon = " ".join(search_words({"title": "Spurgeon’s Morning and Evening", "tagline": "Every morning and evening", "category": "Classics",
                                      "author": "Charles H. Spurgeon", "tags": ["daily", "classic", "morning and evening", "spurgeon"]}))
    return render_template("devotionals.html", page="hub", items=items, sections=sections, season=season,
                           section_names=SECTIONS, spurgeon_words=spurgeon, spurgeon_share=SPURGEON_SHARE)


def daily_page(dv, t):
    want = request.args.get("date", "")
    if request.args.get("m", "").isdigit() and request.args.get("d", "").isdigit():   # the month/day picker
        want = f"{int(request.args['m']):02d}-{int(request.args['d']):02d}"
    key = want if valid_key(want) else key_of(datetime.date.today())
    mm, dd = key.split("-")
    month = daily_month(dv, mm)
    entry = (month or {}).get(dd)
    parts = [p for p in ("morning", "evening") if entry and p in entry] if entry else []
    part = request.args.get("part")
    if parts and part not in parts:
        part = "evening" if "evening" in parts and datetime.datetime.now().hour >= 17 else parts[0]
    if not parts:
        part = None
    shown = (entry.get(part) if part else entry) if entry else None
    if shown:
        shown = dict(shown)
        if shown.get("verse"):
            shown["verse"] = dict(shown["verse"], r=_ref(shown["verse"]["ref"]))
        shown["passages"] = [dict(q, r=_ref(q["ref"])) for q in shown.get("passages") or []]
    return render_template("devotionals.html", page="daily", t=t, dv=dv, key=key, label=key_label(key),
                           prev=step_key(key, -1), next_key=step_key(key, 1), today=key_of(datetime.date.today()),
                           parts=parts, part=part, entry=shown, mm=int(mm), dd=int(dd), months=MONTH_NAMES,
                           share=share_daily(t, key, part if len(parts) > 1 else None,
                                             key_label(key) + ((", evening" if part == "evening" else ", morning") if len(parts) > 1 else "")))


@bp.route("/devotionals/<dv>")
def overview(dv):
    t = _need(dv)
    if t.get("type") == "daily":
        return daily_page(dv, t)
    src = t.get("parts") or {"1": "The days"}
    keys = [int(k) for k in src]
    parts = []
    for i, start in enumerate(keys):
        end = keys[i + 1] - 1 if i + 1 < len(keys) else len(t["days"])
        parts.append((src[str(start)], start, [d for d in t["days"] if start <= d["day"] <= end]))
    pr = progress(auth.uid(), t)
    if request.args.get("continue"):            # from a reminder: straight to where you are
        if pr["count"] and pr["next"]:
            return redirect(url_for("devotionals.day", dv=dv, n=pr["next"]))
        if pr["count"]:
            return redirect(url_for("devotionals.prose", dv=dv, which="end") if t.get("closing") else url_for("devotionals.overview", dv=dv))
        return redirect(url_for("devotionals.prose", dv=dv, which="begin") if t.get("introduction") else url_for("devotionals.day", dv=dv, n=1))
    return render_template("devotionals.html", page="turn", t=t, dv=dv, parts=parts, pr=pr, reading=reading,
                           share=share_journey(t), share_pr=share_progress(t, pr["count"]))


@bp.route("/devotionals/<dv>/leave", methods=["POST"])
def leave_page(dv):
    t = _need(dv, guided=True)
    leave(auth.uid(), dv)
    flash(f"You left {t['title']}. Your days and notes are kept; open any day to pick it back up.")
    return redirect(url_for("devotionals.overview", dv=dv))


@bp.route("/devotionals/<dv>/start-over", methods=["POST"])
def start_over_page(dv):
    t = _need(dv, guided=True)
    start_over(auth.uid(), dv)
    flash(f"Starting {t['title']} fresh.")
    return redirect(url_for("devotionals.overview", dv=dv))


@bp.route("/devotionals/<dv>/<any(begin, end):which>")
def prose(dv, which):
    t = _need(dv)
    if t.get("type") == "daily":
        abort(404)
    part = t.get("introduction") if which == "begin" else t.get("closing")
    if not part:
        abort(404)
    return render_template("devotionals.html", page="prose", t=t, dv=dv, part=part, which=which)


@bp.route("/devotionals/<dv>/day/<int:n>")
def day(dv, n):
    t = _need(dv, guided=True)
    if not 1 <= n <= len(t["days"]):
        abort(404)
    d = t["days"][n - 1]
    rec = get_day(auth.uid(), dv, n)
    try:
        step = int(request.args.get("step") or 0)
    except ValueError:
        step = 0
    if not 1 <= step <= len(STEPS):
        step = min(max(rec["step"], 1), len(STEPS))
    r = reading(d)
    verses = []
    if STEPS[step - 1][0] == "read":
        lo, hi = r.get("from") or 1, r.get("to") or 999
        if not r.get("from"):
            lo, hi = 1, 999
        verses = db.bible("kjv").execute(
            "SELECT number, text FROM verses WHERE book_id=? AND chapter=? AND number BETWEEN ? AND ? ORDER BY number",
            (r["book"], r["chapter"], lo, hi)).fetchall()
    return render_template("devotionals.html", page="day", t=t, dv=dv, d=d, n=n, rec=rec, step=step, steps=STEPS,
                           key=STEPS[step - 1][0], verses=verses, reading=r, part=_part(t, n), pr=progress(auth.uid(), t),
                           key_ref=_ref(d["keyVerse"]["ref"]), jesus_ref=_ref(d["jesus"]["ref"]),
                           next_day=t["days"][n] if n < len(t["days"]) else None, audio=audio_src(d),
                           share=share_day(t, d, bool(rec["done"])), share_done=share_day(t, d, True))


@bp.route("/devotionals/<dv>/day/<int:n>", methods=["POST"])
def day_save(dv, n):
    t = _need(dv, guided=True)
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
    prev = get_day(auth.uid(), dv, n)
    fields["step"] = max(prev["step"], step)
    save_day(con, auth.uid(), dv, n, fields)
    con.commit()
    if fields.get("done") and not prev["done"]:
        from .everyday import record
        record(auth.uid(), datetime.date.today(), "devotional")
        flash(f"Day {n} complete. Well done." + (f" Day {n + 1} is ready when you are." if n < len(t["days"]) else ""))
    elif "done" in fields:
        flash(f"Day {n} marked as not complete." if not fields["done"] else f"Day {n} complete.")
    else:
        flash("Saved.")
    return redirect(url_for("devotionals.day", dv=dv, n=n, step=step))
