"""Accounts and sync for the desktop app.

Sign-in is the same Friend Family Ministries account as the website (Supabase Auth), and
syncing goes through the Gather Bible API, so notes, highlights, bookmarks, plans, the
prayer list and reading days stay in step between this computer, the website and phones.

Everything still lives in this app's own database first, so it works offline. Sync compares
what's here with what was last synced (a fingerprint per item), sends what changed or was
deleted, and applies what changed elsewhere. When the same item changed in two places, the
newest change wins. Each local profile can be linked to its own account.
"""
import base64
import datetime
import hashlib
import json
import os
import re
import secrets
import sqlite3
import ssl
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid

from flask import (Blueprint, current_app, flash, g, jsonify, redirect, render_template, request, session, url_for)

from . import db

SUPABASE_URL = "https://rkapitlyvpdyhltctrax.supabase.co"
SUPABASE_KEY = "sb_publishable_3zDssgi6gl22xf5VkA79cA_89C2T0mj"   # public by design
API = "https://gatherbible.app"        # the Gather Bible API lives at /v1 on the site
WEBSITE = "https://gatherbible.app"
TIMEOUT = 20
COLLECTIONS = ("bookmarks", "highlights", "notes", "plans", "prayer", "reading_days", "devotionals")

SCHEMA = """
CREATE TABLE IF NOT EXISTS cloud_accounts (
    user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    email TEXT NOT NULL,
    access_token TEXT NOT NULL,
    refresh_token TEXT NOT NULL,
    expires_at INTEGER NOT NULL,
    cursor INTEGER NOT NULL DEFAULT 0,
    last_sync TEXT,
    error TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS cloud_seen (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    collection TEXT NOT NULL,
    rid TEXT NOT NULL,
    hash TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (user_id, collection, rid)
);
"""

bp = Blueprint("cloud", __name__)
_db_path = None
_locks = {}
_locks_guard = threading.Lock()


def init(path):
    global _db_path
    _db_path = path
    con = sqlite3.connect(path, timeout=10)
    try:
        con.executescript(SCHEMA)
        cols = {r[1] for r in con.execute("PRAGMA table_info(prayers)")}
        if cols and "sync_id" not in cols:
            con.execute("ALTER TABLE prayers ADD COLUMN sync_id TEXT")
        if cols:
            con.execute("CREATE UNIQUE INDEX IF NOT EXISTS idx_prayers_sync ON prayers(sync_id)")
        con.commit()
    finally:
        con.close()


def _connect():
    con = sqlite3.connect(_db_path, timeout=10)
    con.row_factory = sqlite3.Row
    con.execute("PRAGMA foreign_keys=ON")
    return con


def _now():
    return datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z"


# ---------------------------------------------------------------- HTTP

class CloudError(Exception):
    pass


class Offline(CloudError):
    pass


def _http(method, url, body=None, headers=None):
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(url, data=data, method=method, headers={
        "Content-Type": "application/json", "Accept": "application/json",
        "User-Agent": "NAS-Bible-Reader-Desktop", **(headers or {})})
    try:
        # The packaged app has no system certificate store of its own, so use the same
        # certificate bundle as the updater; without it every call looked like "offline".
        from .updater import _ssl_context
        with urllib.request.urlopen(req, timeout=TIMEOUT, context=_ssl_context()) as r:
            raw = r.read()
            return r.status, (json.loads(raw) if raw else {})
    except urllib.error.HTTPError as e:
        try:
            payload = json.loads(e.read() or b"{}")
        except ValueError:
            payload = {}
        return e.code, payload
    except urllib.error.URLError as e:
        if isinstance(getattr(e, "reason", None), ssl.SSLError):
            raise CloudError("Couldn't make a secure connection to the sync service. Please update the app.") from e
        raise Offline("Can't reach the internet right now.") from e
    except (TimeoutError, OSError) as e:
        raise Offline("Can't reach the internet right now.") from e


def _friendly(d):
    m = ""
    if isinstance(d, dict):
        m = d.get("msg") or d.get("error_description") or d.get("message") or ""
        if not m and isinstance(d.get("error"), dict):
            m = d["error"].get("message", "")
        elif not m:
            m = d.get("error") or ""
    low = str(m).lower()
    if "invalid login" in low:
        return "That email and password don't match. Check them, or use Forgot password."
    if "already registered" in low:
        return "There's already an account with that email. Sign in instead."
    if "rate limit" in low or "too many" in low:
        return "Too many tries just now. Please wait a few minutes and try again."
    if "password" in low and any(w in low for w in ("least", "short", "weak")):
        return "Please use a longer password (at least 8 characters)."
    return str(m) or "Something went wrong. Please try again."


def _auth(path, body, token=None):
    headers = {"apikey": SUPABASE_KEY}
    if token:
        headers["Authorization"] = "Bearer " + token
    status, d = _http("POST", f"{SUPABASE_URL}/auth/v1/{path}", body, headers)
    if status >= 400:
        raise CloudError(_friendly(d))
    return d


# ---------------------------------------------------------------- account

def account(uid, con=None):
    con = con or db.study()
    return con.execute("SELECT * FROM cloud_accounts WHERE user_id=?", (uid,)).fetchone()


def _save_session(con, uid, d, email=None):
    exp = int(d.get("expires_at") or time.time() + int(d.get("expires_in") or 3600))
    email = email or (d.get("user") or {}).get("email") or ""
    con.execute("""INSERT INTO cloud_accounts (user_id, email, access_token, refresh_token, expires_at)
                   VALUES (?,?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET email=excluded.email,
                   access_token=excluded.access_token, refresh_token=excluded.refresh_token,
                   expires_at=excluded.expires_at, error=''""",
                (uid, email, d["access_token"], d["refresh_token"], exp))
    con.commit()


def sign_in(uid, email, password):
    d = _auth("token?grant_type=password", {"email": email, "password": password})
    con = _connect()
    try:
        _save_session(con, uid, d, email)
    finally:
        con.close()
    _clear_expired(uid)


def sign_up(uid, email, password):
    d = _auth("signup", {"email": email, "password": password})
    if not d.get("access_token"):
        return "Check your email and open the link to finish creating your account, then sign in here."
    con = _connect()
    try:
        _save_session(con, uid, d, email)
    finally:
        con.close()
    _clear_expired(uid)
    return ""


def forgot(email):
    _auth("recover?redirect_to=" + urllib.request.quote(WEBSITE + "/reset-password", safe=""), {"email": email})


def sign_out(uid):
    _clear_expired(uid)
    con = _connect()
    try:
        row = account(uid, con)
        if row:
            try:
                _auth("logout", {}, row["access_token"])
            except CloudError:
                pass
        con.execute("DELETE FROM cloud_accounts WHERE user_id=?", (uid,))
        con.execute("DELETE FROM cloud_seen WHERE user_id=?", (uid,))
        con.commit()
    finally:
        con.close()


def _token(con, uid):
    row = account(uid, con)
    if not row:
        return None
    if row["expires_at"] - 60 > time.time():
        return row["access_token"]
    try:
        d = _auth("token?grant_type=refresh_token", {"refresh_token": row["refresh_token"]})
    except Offline:
        return None   # offline: stay signed in; changes wait here until the next sync
    except CloudError:
        _expire(con, uid)
        return None
    _save_session(con, uid, d, row["email"])
    return d["access_token"]


def _expire(con, uid):
    """The sign-in ran out (the server turned it down): sign this profile out here and send it
    back to the sign-in page on its next page view. Notes on this computer are kept."""
    con.execute("DELETE FROM cloud_accounts WHERE user_id=?", (uid,))
    con.execute("DELETE FROM cloud_seen WHERE user_id=?", (uid,))
    con.commit()
    st = db.study()
    st.execute("INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, '1')", (f"cloud_expired:{uid}",))
    st.commit()


def expired(uid):
    return bool(db.study().execute("SELECT 1 FROM app_settings WHERE key=?", (f"cloud_expired:{uid}",)).fetchone())


def _clear_expired(uid):
    st = db.study()
    st.execute("DELETE FROM app_settings WHERE key=?", (f"cloud_expired:{uid}",))
    st.commit()


# ---------------------------------------------------------------- local records

def _rec(rid, updated, **fields):
    return {"id": rid, "updated_at": updated, "deleted": False, **fields}


def local_records(con, uid):
    """Everything this profile has, in the same shape the website and API use."""
    out = {c: {} for c in COLLECTIONS}
    for r in con.execute("SELECT * FROM bookmarks WHERE user_id=?", (uid,)):
        rid = f"bm-{r['book_id']}-{r['chapter']}-{r['verse']}"
        out["bookmarks"][rid] = _rec(rid, None, book_id=r["book_id"], chapter=r["chapter"], verse=r["verse"])
    for r in con.execute("SELECT * FROM highlights WHERE user_id=?", (uid,)):
        rid = f"hl-{r['book_id']}-{r['chapter']}-{r['verse']}"
        out["highlights"][rid] = _rec(rid, None, book_id=r["book_id"], chapter=r["chapter"], verse=r["verse"], color=r["color"])
    for r in con.execute("SELECT * FROM notes WHERE user_id=?", (uid,)):
        rid = f"nt-{r['book_id']}-{r['chapter']}-{r['verse']}"
        out["notes"][rid] = _rec(rid, None, book_id=r["book_id"], chapter=r["chapter"], verse=r["verse"],
                                 note=r["note"], tags=[t for t in (r["tags"] or "").split(",") if t])
    for r in con.execute("SELECT * FROM plan_enrollments WHERE user_id=?", (uid,)):
        days = [d[0] for d in con.execute("SELECT day FROM plan_days WHERE user_id=? AND plan_id=? ORDER BY day",
                                          (uid, r["plan_id"]))]
        rid = f"pl-{r['plan_id']}"
        out["plans"][rid] = _rec(rid, None, plan_id=r["plan_id"], start_date=r["start_date"], days_done=days)
    for r in con.execute("SELECT * FROM prayers WHERE user_id=?", (uid,)):
        sid = r["sync_id"]
        if not sid:
            sid = str(uuid.uuid4())
            con.execute("UPDATE prayers SET sync_id=? WHERE id=?", (sid, r["id"]))
        out["prayer"][sid] = _rec(sid, None, title=r["title"], details=r["details"], verses=r["verses"],
                                  tags=[t for t in (r["tags"] or "").split(",") if t],
                                  answered_on=r["answered_on"], answer_note=r["answer_note"] or "")
    for r in con.execute("SELECT * FROM reading_days WHERE user_id=?", (uid,)):
        rid = f"rd-{r['day']}"
        kind = (r["kinds"] or "read").split(",")[0] or "read"
        out["reading_days"][rid] = _rec(rid, None, date=r["day"], kind=kind)
    for r in con.execute("SELECT * FROM devotional_days WHERE user_id=?", (uid,)):
        rid = f"dv-{r['devotional']}-{r['day']}"
        out["devotionals"][rid] = _rec(rid, None, devotional=r["devotional"], day=r["day"], done=bool(r["done"]),
                                       did=bool(r["did"]), step=r["step"], journal=r["journal"], turn_note=r["turn_note"], left=bool(r["left"]))
    return out


def _fingerprint(rec):
    body = {k: v for k, v in rec.items() if k not in ("id", "updated_at", "deleted", "created_at")}
    if "tags" in body:
        body["tags"] = sorted(t for t in _tags(body["tags"]).split(",") if t)
    return hashlib.sha256(json.dumps(body, sort_keys=True).encode()).hexdigest()[:32]


def _tags(v):
    if isinstance(v, list):
        v = ",".join(str(t) for t in v)
    return ",".join(t.strip().lower() for t in str(v or "").split(",") if t.strip())[:500]


def _int(v):
    try:
        return int(v)
    except (TypeError, ValueError):
        return None


def _from_id(collection, rid):
    """Fields implied by a shared id, for deletions that carry only the id."""
    parts = rid.split("-")
    if collection in ("bookmarks", "highlights", "notes") and len(parts) == 4 and all(p.isdigit() for p in parts[1:]):
        return {"book_id": int(parts[1]), "chapter": int(parts[2]), "verse": int(parts[3])}
    if collection == "plans" and rid.startswith("pl-"):
        return {"plan_id": rid[3:]}
    if collection == "reading_days" and rid.startswith("rd-"):
        return {"date": rid[3:]}
    m = re.match(r"^dv-([a-z0-9-]+)-(\d+)$", rid) if collection == "devotionals" else None
    if m:
        return {"devotional": m.group(1), "day": int(m.group(2))}
    return {}


def apply_remote(con, uid, collection, rec):
    """Make this profile match a record from the server (an addition, change or deletion)."""
    gone = bool(rec.get("deleted"))
    rec = {**_from_id(collection, str(rec.get("id") or "")), **{k: v for k, v in rec.items() if v is not None}}
    b, c, v = _int(rec.get("book_id")), _int(rec.get("chapter")), _int(rec.get("verse"))
    if collection in ("bookmarks", "highlights", "notes"):
        if not (b and c and v):
            return
        table = collection
        if gone:
            con.execute(f"DELETE FROM {table} WHERE user_id=? AND book_id=? AND chapter=? AND verse=?", (uid, b, c, v))
        elif collection == "bookmarks":
            con.execute("INSERT OR IGNORE INTO bookmarks (user_id, book_id, chapter, verse) VALUES (?,?,?,?)", (uid, b, c, v))
        elif collection == "highlights":
            color = str(rec.get("color") or "yellow")[:20]
            con.execute("""INSERT INTO highlights (user_id, book_id, chapter, verse, color) VALUES (?,?,?,?,?)
                           ON CONFLICT(user_id, book_id, chapter, verse) DO UPDATE SET color=excluded.color""",
                        (uid, b, c, v, color))
        else:
            note = str(rec.get("note") or "")[:20000]
            if not note:
                con.execute("DELETE FROM notes WHERE user_id=? AND book_id=? AND chapter=? AND verse=?", (uid, b, c, v))
            else:
                con.execute("""INSERT INTO notes (user_id, book_id, chapter, verse, note, tags) VALUES (?,?,?,?,?,?)
                               ON CONFLICT(user_id, book_id, chapter, verse) DO UPDATE SET note=excluded.note,
                               tags=excluded.tags, updated_at=CURRENT_TIMESTAMP""",
                            (uid, b, c, v, note, _tags(rec.get("tags"))))
    elif collection == "plans":
        pid = str(rec.get("plan_id") or "")[:80]
        if not pid:
            return
        con.execute("DELETE FROM plan_days WHERE user_id=? AND plan_id=?", (uid, pid))
        con.execute("DELETE FROM plan_enrollments WHERE user_id=? AND plan_id=?", (uid, pid))
        if not gone:
            con.execute("INSERT INTO plan_enrollments (user_id, plan_id, start_date) VALUES (?,?,?)",
                        (uid, pid, str(rec.get("start_date") or datetime.date.today().isoformat())[:10]))
            for d in rec.get("days_done") or []:
                if _int(d) is not None:
                    con.execute("INSERT OR IGNORE INTO plan_days (user_id, plan_id, day) VALUES (?,?,?)", (uid, pid, int(d)))
    elif collection == "prayer":
        sid = str(rec.get("id"))
        if gone:
            con.execute("DELETE FROM prayers WHERE user_id=? AND sync_id=?", (uid, sid))
            return
        fields = (str(rec.get("title") or "").strip()[:200] or "Prayer request", str(rec.get("details") or "")[:5000],
                  str(rec.get("verses") or "")[:500], _tags(rec.get("tags")),
                  rec.get("answered_on") or None, str(rec.get("answer_note") or "")[:2000])
        cur = con.execute("""UPDATE prayers SET title=?, details=?, verses=?, tags=?, answered_on=?, answer_note=?
                             WHERE user_id=? AND sync_id=?""", (*fields, uid, sid))
        if not cur.rowcount:
            con.execute("""INSERT INTO prayers (user_id, title, details, verses, tags, answered_on, answer_note, sync_id)
                           VALUES (?,?,?,?,?,?,?,?)""", (uid, *fields, sid))
    elif collection == "reading_days":
        day = str(rec.get("date") or "")[:10]
        try:
            datetime.date.fromisoformat(day)
        except ValueError:
            return
        if gone:
            con.execute("DELETE FROM reading_days WHERE user_id=? AND day=?", (uid, day))
        else:
            kind = str(rec.get("kind") or "read")
            row = con.execute("SELECT kinds FROM reading_days WHERE user_id=? AND day=?", (uid, day)).fetchone()
            kinds = [k for k in ((row["kinds"] if row else "") or "").split(",") if k]
            if kind not in kinds:
                kinds.append(kind)
            con.execute("""INSERT INTO reading_days (user_id, day, kinds) VALUES (?,?,?)
                           ON CONFLICT(user_id, day) DO UPDATE SET kinds=excluded.kinds""", (uid, day, ",".join(kinds)))
    elif collection == "devotionals":
        _apply_devotional(con, uid, rec, gone)


def _apply_devotional(con, uid, rec, gone):
    from . import devotionals
    dv, day = str(rec.get("devotional") or ""), _int(rec.get("day"))
    if not re.match(r"^[a-z0-9-]{1,40}$", dv) or not day or not 1 <= day <= 366:
        return
    if gone:
        con.execute("DELETE FROM devotional_days WHERE user_id=? AND devotional=? AND day=?", (uid, dv, day))
    else:
        devotionals.save_day(con, uid, dv, day, {k: rec[k] for k in ("done", "did", "step", "journal", "turn_note", "left") if k in rec})


def _remote_rid(collection, rec):
    """The id this app uses for a record, so a website record made before ids were shared still lines up."""
    if collection in ("bookmarks", "highlights", "notes"):
        pre = {"bookmarks": "bm", "highlights": "hl", "notes": "nt"}[collection]
        if all(_int(rec.get(k)) for k in ("book_id", "chapter", "verse")):
            return f"{pre}-{int(rec['book_id'])}-{int(rec['chapter'])}-{int(rec['verse'])}"
    if collection == "plans" and rec.get("plan_id"):
        return f"pl-{rec['plan_id']}"
    if collection == "reading_days" and rec.get("date"):
        return f"rd-{rec['date']}"
    if collection == "devotionals" and rec.get("devotional") and _int(rec.get("day")):
        return f"dv-{rec['devotional']}-{int(rec['day'])}"
    return str(rec.get("id"))


# ---------------------------------------------------------------- sync

def _lock(uid):
    with _locks_guard:
        return _locks.setdefault(uid, threading.Lock())


def sync(uid):
    """One full sync for a profile. Returns a short status message."""
    lock = _lock(uid)
    if not lock.acquire(blocking=False):
        return "Already syncing."
    con = _connect()
    try:
        if not account(uid, con):
            return "Not signed in."
        token = _token(con, uid)
        if not token:
            return "Please sign in again."
        if not con.execute("SELECT 1 FROM cloud_seen WHERE user_id=? LIMIT 1", (uid,)).fetchone():
            _first_pull(con, uid, token)   # first link: take what's already in the account, then add what's here
        mine = local_records(con, uid)
        seen = {}
        for r in con.execute("SELECT collection, rid, hash, updated_at FROM cloud_seen WHERE user_id=?", (uid,)):
            seen[(r["collection"], r["rid"])] = (r["hash"], r["updated_at"])
        now = _now()
        changes, sent = {}, {}
        for coll in COLLECTIONS:
            for rid, rec in mine[coll].items():
                fp = _fingerprint(rec)
                if seen.get((coll, rid), (None,))[0] != fp:
                    rec["updated_at"] = now
                    changes.setdefault(coll, []).append(rec)
                    sent[(coll, rid)] = fp
            for (c2, rid), (fp, _) in seen.items():
                if c2 == coll and rid not in mine[coll] and fp != "deleted":
                    changes.setdefault(coll, []).append({"id": rid, "updated_at": now, "deleted": True})
                    sent[(coll, rid)] = "deleted"
        cursor = account(uid, con)["cursor"]
        first, more, pages, applied = True, True, 0, {}
        while more and pages < 50:
            body = {"since": cursor, "changes": changes if first else {}}
            status, d = _http("POST", API + "/v1/sync", body, {"Authorization": "Bearer " + token})
            if status == 401:
                _expire(con, uid)
                return "Your sign-in expired. Please sign in again."
            if status >= 400:
                raise CloudError(_friendly(d))
            if first:
                for (coll, rid), fp in sent.items():
                    con.execute("""INSERT INTO cloud_seen (user_id, collection, rid, hash, updated_at) VALUES (?,?,?,?,?)
                                   ON CONFLICT(user_id, collection, rid) DO UPDATE SET hash=excluded.hash,
                                   updated_at=excluded.updated_at""", (uid, coll, rid, fp, now))
            for coll, rows in (d.get("changes") or {}).items():
                if coll not in COLLECTIONS:
                    continue
                for rec in rows:
                    rid = _remote_rid(coll, rec)
                    mine_fp = sent.get((coll, rid))
                    if mine_fp is not None and (rec.get("updated_at") or "") < now:
                        continue   # our newer change is what the server kept
                    apply_remote(con, uid, coll, rec)
                    applied[(coll, rid)] = rec.get("updated_at") or now
            cursor, more, first, pages = int(d.get("cursor") or cursor), bool(d.get("more")), False, pages + 1
        _mark_seen(con, uid, applied)
        con.execute("UPDATE cloud_accounts SET cursor=?, last_sync=?, error='' WHERE user_id=?", (cursor, now, uid))
        con.commit()
        return "Synced."
    except Offline:
        con.rollback()
        return "Offline. Your changes will sync when you're back online."
    except CloudError as e:
        con.rollback()
        con.execute("UPDATE cloud_accounts SET error=? WHERE user_id=?", (str(e)[:300], uid))
        con.commit()
        return str(e)
    finally:
        con.close()
        lock.release()


def _mark_seen(con, uid, applied):
    """Remember items just taken from the server as they now look here, so they aren't sent back."""
    if not applied:
        return
    now_local = local_records(con, uid)
    for (coll, rid), updated in applied.items():
        rec = now_local[coll].get(rid)
        con.execute("""INSERT OR REPLACE INTO cloud_seen (user_id, collection, rid, hash, updated_at) VALUES (?,?,?,?,?)""",
                    (uid, coll, rid, _fingerprint(rec) if rec else "deleted", updated))


def _first_pull(con, uid, token):
    cursor, more, pages, applied = 0, True, 0, {}
    while more and pages < 50:
        status, d = _http("POST", API + "/v1/sync", {"since": cursor, "changes": {}}, {"Authorization": "Bearer " + token})
        if status >= 400:
            raise CloudError(_friendly(d))
        for coll, rows in (d.get("changes") or {}).items():
            if coll not in COLLECTIONS:
                continue
            for rec in rows:
                apply_remote(con, uid, coll, rec)
                applied[(coll, _remote_rid(coll, rec))] = rec.get("updated_at") or _now()
        cursor, more, pages = int(d.get("cursor") or cursor), bool(d.get("more")), pages + 1
    _mark_seen(con, uid, applied)
    con.execute("UPDATE cloud_accounts SET cursor=? WHERE user_id=?", (cursor, uid))


def sync_soon(uid, delay=3.0):
    """Sync in the background a moment after a change, so saving never waits on the network."""
    if current_app.config.get("TESTING") or not account(uid):
        return
    t = threading.Timer(delay, sync, args=(uid,))
    t.daemon = True
    t.start()


_loop_started = False


def start_background(app):
    """Every few minutes, sync every profile that's signed in."""
    global _loop_started
    if _loop_started or app.config.get("TESTING"):
        return
    _loop_started = True

    def loop():
        time.sleep(5)
        while True:
            try:
                con = _connect()
                uids = [r[0] for r in con.execute("SELECT user_id FROM cloud_accounts")]
                con.close()
                for uid in uids:
                    sync(uid)
            except Exception:   # never let the loop die
                pass
            time.sleep(300)
    threading.Thread(target=loop, name="cloud-sync", daemon=True).start()


# ---------------------------------------------------------------- first-run prompt

def _dismissed(uid):
    row = db.study().execute("SELECT value FROM app_settings WHERE key=?", (f"cloud_prompt_done:{uid}",)).fetchone()
    return bool(row)


def _dismiss(uid):
    con = db.study()
    con.execute("INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, '1')", (f"cloud_prompt_done:{uid}",))
    con.commit()


PROMPT_SKIP = {"cloud.welcome", "cloud.welcome_join", "cloud.welcome_later", "cloud.welcome_check", "cloud.page", "cloud.google_start", "cloud.google_done", "cloud.google_status", "cloud.sign_in_post", "cloud.sign_up_post", "cloud.forgot_post", "cloud.skip",
               "static", "main.profiles", "main.login", "main.create_profile", "main.unlock", "main.manifest",
               "main.service_worker", "main.health", "main.offline"}


def first_run_prompt():
    """The first time a profile opens the app without an account, ask it to sign in (it can skip)."""
    if request.method != "GET" or not g.get("user") or request.path.startswith("/api/"):
        return None
    if (request.endpoint or "") in PROMPT_SKIP or "text/html" not in (request.headers.get("Accept") or "text/html"):
        return None
    uid = g.user["id"]
    if expired(uid) and not account(uid):   # a sign-in that ran out goes back to the sign-in page
        return redirect(url_for("cloud.page", expired=1, next=request.full_path if request.path != "/" else None))
    if not current_app.config.get("CLOUD_PROMPT", not current_app.config.get("TESTING")):
        return None
    if account(uid) or _dismissed(uid):
        return None
    return redirect(url_for("cloud.page", first=1, next=request.full_path if request.path != "/" else None))


# ---------------------------------------------------------------- what needs an account

# Reading, search, listening, cross-references, history, original words and topics
# are open to everyone. Devotionals and personal study tools need a free account, so they're backed
# up and the same on every device.
GATED = {
    "main.my_study": "My Study", "main.bookmarks_legacy": "My Study",
    "main.plan_list": "Reading plans", "main.plan_detail": "Reading plans",
    "main.plan_start": "Reading plans", "main.plan_stop": "Reading plans", "main.api_plan_day": "Reading plans",
    "main.api_bookmark": "Bookmarks", "main.api_highlight": "Highlights", "main.api_note": "Notes",
    "main.export": "Backups", "main.import_": "Backups",
    "everyday.prayer_list": "Your prayer list", "everyday.prayer_save": "Your prayer list",
    "everyday.prayer_answered": "Your prayer list", "everyday.prayer_delete": "Your prayer list",
    "everyday.api_devotional_read": "Your reading streak",
    "devotionals.day_save": "Your devotional progress",
    "cloud.community_page": "Community", "cloud.community_api": "Community",
}


def required():
    return bool(current_app.config.get("REQUIRE_ACCOUNT", not current_app.config.get("TESTING")))


def has_account():
    """True when this profile may use the study tools (or accounts aren't required here)."""
    if not required():
        return True
    return bool(g.get("user")) and bool(account(g.user["id"]))


def require_account():
    endpoint = request.endpoint or ""
    what = GATED.get(endpoint)
    if endpoint == "everyday.api_streak" and request.method == "POST":
        what = "Your reading streak"
    if endpoint.startswith("devotionals.") or endpoint == "main.devotional_page":
        what = "Devotionals"
    if not what or not g.get("user") or has_account():
        return None
    msg = f"{what}: create a free account or sign in to use this."
    if request.path.startswith("/api/"):
        return {"ok": False, "error": "account_required", "message": msg}, 403
    nxt = request.full_path if request.method == "GET" else request.referrer or "/"
    return redirect(url_for("cloud.page", mode="up", need=what, next=nxt if nxt.startswith("/") else None))


# ---------------------------------------------------------------- sign in with Google
# Google won't sign in inside an app's own window, so this opens Google in the computer's normal
# browser. Supabase sends that browser back to this app at /account/google/done/<state> with a
# one-time code, which is swapped for a session (PKCE: the code is useless without our verifier).
# The app window waits on /account/google/status and moves on once the browser has finished.

GOOGLE_TTL = 15 * 60
_google = {}            # state -> {"verifier", "uid", "next", "at", "done", "error"}
_google_lock = threading.Lock()


def _google_prune():
    now = time.time()
    for k in [k for k, v in _google.items() if now - v["at"] > GOOGLE_TTL]:
        _google.pop(k, None)


def google_available():
    """Google sign-in needs the browser to come back to this computer, so it's offered only when the
    app is opened on this computer itself (the desktop app), not from another device on the network."""
    host = (request.host or "").rsplit(":", 1)[0].strip("[]")
    return host in ("127.0.0.1", "localhost", "::1")


def google_authorize_url(state, verifier):
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b"=").decode()
    back = request.host_url.rstrip("/").replace("://localhost", "://127.0.0.1") + f"/account/google/done/{state}"
    return f"{SUPABASE_URL}/auth/v1/authorize?" + urllib.parse.urlencode({
        "provider": "google", "redirect_to": back,
        "code_challenge": challenge, "code_challenge_method": "s256"})


@bp.route("/account/google")
def google_start():
    if not google_available():
        flash("Sign in with Google works in the desktop app on this computer. Here, use your email and password.", "error")
        return redirect(url_for("cloud.page"))
    state, verifier = secrets.token_urlsafe(24), secrets.token_urlsafe(48)
    with _google_lock:
        _google_prune()
        _google[state] = {"verifier": verifier, "uid": g.user["id"], "next": _safe_next(request.args.get("next")),
                          "at": time.time(), "done": False, "error": ""}
    return render_template("account_google.html", url=google_authorize_url(state, verifier), state=state)


@bp.route("/account/google/status/<state>")
def google_status(state):
    with _google_lock:
        st = _google.get(state)
        if not st or st["uid"] != g.user["id"]:
            return jsonify(ok=False, gone=True)
        if st["done"]:
            _google.pop(state, None)
        return jsonify(ok=True, done=st["done"], error=st["error"], next=st["next"])


def _google_page(title, message, ok):
    return render_template("account_google_done.html", title=title, message=message, ok=ok)


@bp.route("/account/google/done/<state>")
def google_done(state):
    """Opened in the computer's browser (not the app window), so it needs no profile sign-in:
    the one-time state ties it to the profile that started it."""
    with _google_lock:
        st = _google.get(state)
    if not st or st["done"] or time.time() - st["at"] > GOOGLE_TTL:
        return _google_page("That sign-in link has expired",
                            "Go back to Gather Bible app and choose Continue with Google again.", False), 400
    err = request.args.get("error_description") or request.args.get("error")
    code = request.args.get("code", "")
    try:
        if err or not code:
            raise CloudError(err or "Google didn't finish signing you in.")
        d = _auth("token?grant_type=pkce", {"auth_code": code, "code_verifier": st["verifier"]})
        con = _connect()
        try:
            _save_session(con, st["uid"], d)
        finally:
            con.close()
        _clear_expired(st["uid"])
        _dismiss(st["uid"])
        um = (d.get("user") or {}).get("user_metadata") or {}
        if um.get("full_name") or um.get("name"):
            _cm_save(st["uid"], name=um.get("full_name") or um.get("name"))
        st["next"] = after_sign_in(st["uid"], st["next"])
        sync_soon(st["uid"], delay=0.5)
    except CloudError as e:
        with _google_lock:
            st.update(done=True, error=str(e))
        return _google_page("Google sign-in didn't work", f"{e} Go back to the app and try again.", False), 400
    with _google_lock:
        st.update(done=True, error="")
    return _google_page("You're signed in", "You can close this tab and go back to Gather Bible app.", True)


# ---------------------------------------------------------------- joining the Community
# After the first sign-in, an account with no Community profile sees a one-time welcome that
# offers to join in one tap (name and @handle worked out for them). People who say "Not now"
# get a small reminder on the reader or the Devotionals page now and then: at most every
# 7 days, at most 4 times, never in the same session as "Not now". Remembered per account.

REMIND_EVERY, REMIND_MAX = 7 * 86400, 4
HANDLE_RE = re.compile(r"^[a-z0-9_]{3,20}$")


def suggest_name(email="", name=""):
    n = " ".join(str(name or "").split())
    if n:
        return n[:40]
    words = [w for w in re.split(r"[._\-+\d]+", str(email or "").split("@")[0]) if w]
    return " ".join(w[:1].upper() + w[1:].lower() for w in words)[:40] or "Friend"


def suggest_handle(name="", email=""):
    import unicodedata
    def clean(s):
        s = unicodedata.normalize("NFKD", str(s or "")).encode("ascii", "ignore").decode().lower()
        return re.sub(r"[^a-z0-9]+", "", s)
    h = clean(name) or clean(str(email or "").split("@")[0])
    if len(h) < 3:
        h = (h + "friend")[:20]
    return h[:20]


def handle_try(base, n, rnd=None):
    if not n:
        return base
    import random
    r = (rnd or random.random)()
    digits = "2" if n < 2 else str(int(10 ** min(n, 4) * (0.1 + 0.9 * r)))
    return base[:20 - len(digits)] + digits


def should_remind(m, now, declined_now=False):
    m = m or {}
    if m.get("member") or declined_now:
        return False
    if (m.get("reminders") or 0) >= REMIND_MAX:
        return False
    return now - (m.get("lastShown") or m.get("declinedAt") or 0) >= REMIND_EVERY


def _cm(uid):
    row = db.study().execute("SELECT value FROM app_settings WHERE key=?", (f"community:{uid}",)).fetchone()
    try:
        return json.loads(row["value"]) if row else {}
    except (ValueError, TypeError):
        return {}


def _cm_save(uid, **patch):
    m = {**_cm(uid), **patch}
    con = db.study()
    con.execute("INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)", (f"community:{uid}", json.dumps(m)))
    con.commit()
    return m


def _welcome_on():
    return current_app.config.get("COMMUNITY_WELCOME", not current_app.config.get("TESTING"))


def _cm_call(uid, method, path, body=None):
    """Call the Community API for this profile's account. Returns (status, data); status 0 = unreachable."""
    con = _connect()
    try:
        token = _token(con, uid)
    finally:
        con.close()
    if not token:
        return 0, {}
    try:
        return _http(method, f"{API}/v1/{path}", body, {"Authorization": f"Bearer {token}"})
    except Exception:   # offline, or the API is down: never stand in the way of reading
        return 0, {}


def community_profile(uid):
    """(known, profile): known is False when the API couldn't be asked."""
    status, d = _cm_call(uid, "GET", "profile")
    if status != 200 or not isinstance(d, dict):
        return False, None
    if d.get("profile"):
        _cm_save(uid, member=True)
    return True, d.get("profile")


def join_community(uid, name, handle, auto=True):
    tries = 6 if auto else 1
    err = "Couldn't join right now. Please try again."
    for n in range(tries):
        h = handle_try(handle, n) if auto else handle
        status, d = _cm_call(uid, "POST", "profile", {"name": name, "handle": h})
        if 200 <= status < 300:
            _cm_save(uid, member=True)
            return (d or {}).get("profile") or {"name": name, "handle": h}
        e = (d or {}).get("error") if isinstance(d, dict) else None
        code = e.get("code") if isinstance(e, dict) else None
        err = (e.get("message") if isinstance(e, dict) else None) or ("Can't reach the internet right now." if not status else err)
        if code != "handle_taken":
            break
    raise CloudError(err)


def after_sign_in(uid, nxt):
    """Where to go after signing in: the welcome, the first time an account has no Community profile."""
    if not _welcome_on():
        return nxt
    m = _cm(uid)
    if m.get("member") or m.get("welcomed"):
        return nxt
    known, prof = community_profile(uid)
    if not known or prof:
        return nxt
    return url_for("cloud.welcome", next=nxt)


def _suggestions(uid):
    acct = account(uid)
    name = suggest_name(acct["email"] if acct else "", _cm(uid).get("name", ""))
    return name, suggest_handle(name, acct["email"] if acct else "")


@bp.route("/welcome")
def welcome():
    uid = g.user["id"]
    nxt = _safe_next(request.args.get("next"))
    if not account(uid):
        return redirect(nxt)
    _cm_save(uid, welcomed=True)
    name, handle = _suggestions(uid)
    return render_template("welcome.html", name=name, handle=handle, next=nxt, joined=None)


@bp.post("/welcome/join")
def welcome_join():
    uid = g.user["id"]
    if request.is_json:   # the reminder card: one tap, everything worked out
        name, handle = _suggestions(uid)
        try:
            return {"ok": True, "profile": join_community(uid, name, handle)}
        except CloudError as e:
            return {"ok": False, "error": str(e)}, 400
    nxt = _safe_next(request.form.get("next"))
    name = " ".join(request.form.get("name", "").split())[:40]
    handle = request.form.get("handle", "").strip().lstrip("@").lower()
    suggested = request.form.get("suggested", "")
    if not name or not HANDLE_RE.match(handle):
        flash("Please enter your name and a @handle of 3 to 20 lowercase letters, numbers or _.", "error")
        return render_template("welcome.html", name=name or _suggestions(uid)[0], handle=handle, next=nxt, joined=None)
    try:
        prof = join_community(uid, name, handle, auto=handle == suggested)
    except CloudError as e:
        flash(str(e), "error")
        return render_template("welcome.html", name=name, handle=handle, next=nxt, joined=None)
    return render_template("welcome.html", name=name, handle=handle, next=nxt, joined=prof)


@bp.post("/welcome/later")
def welcome_later():
    uid = g.user["id"]
    session["cm_later"] = True
    if request.is_json:
        return {"ok": True}
    _cm_save(uid, declinedAt=time.time(), welcomed=True)
    return redirect(_safe_next(request.form.get("next")))


@bp.post("/welcome/check")
def welcome_check():
    """The reminder card asks whether to show itself (and it's counted once it does)."""
    uid = g.user["id"]
    if not should_remind(_cm(uid), time.time(), session.get("cm_later")):
        return {"show": False}
    known, prof = community_profile(uid)
    if not known or prof:
        return {"show": False}
    m = _cm(uid)
    _cm_save(uid, lastShown=time.time(), reminders=(m.get("reminders") or 0) + 1)
    return {"show": True}


def reminder_due():
    """For the page template: may this page carry the reminder card? (The card checks the API itself.)"""
    if not g.get("user") or not _welcome_on() or request.endpoint not in ("main.index", "main.read", "devotionals.hub"):
        return False
    uid = g.user["id"]
    return bool(account(uid)) and should_remind(_cm(uid), time.time(), session.get("cm_later"))


# ---------------------------------------------------------------- pages

def _safe_next(n):
    return n if n and n.startswith("/") and not n.startswith("//") else url_for("main.index")


@bp.route("/account")
def page():
    uid = g.user["id"]
    acct = account(uid)
    mode = request.args.get("mode", "in")
    return render_template("account.html", acct=acct, mode=mode if mode in ("in", "up", "forgot") else "in",
                           first=bool(request.args.get("first")), next=request.args.get("next") or "",
                           need=(request.args.get("need") or "")[:40], website=WEBSITE,
                           expired=bool(request.args.get("expired")) and not acct, google=google_available())


def _form():
    return (request.form.get("email", "").strip()[:254], request.form.get("password", "")[:128],
            _safe_next(request.form.get("next")))


@bp.post("/account/sign-in")
def sign_in_post():
    email, pw, nxt = _form()
    try:
        sign_in(g.user["id"], email, pw)
    except CloudError as e:
        flash(str(e), "error")
        return redirect(url_for("cloud.page", mode="in", next=request.form.get("next") or None))
    _dismiss(g.user["id"])
    msg = sync(g.user["id"])
    flash("Signed in. " + ("Your notes are synced." if msg == "Synced." else msg))
    return redirect(after_sign_in(g.user["id"], nxt))


@bp.post("/account/sign-up")
def sign_up_post():
    email, pw, nxt = _form()
    if len(pw) < 8:
        flash("Please use a longer password (at least 8 characters).", "error")
        return redirect(url_for("cloud.page", mode="up", next=request.form.get("next") or None))
    if pw != request.form.get("password2", ""):
        flash("The two passwords don't match.", "error")
        return redirect(url_for("cloud.page", mode="up", next=request.form.get("next") or None))
    try:
        msg = sign_up(g.user["id"], email, pw)
    except CloudError as e:
        flash(str(e), "error")
        return redirect(url_for("cloud.page", mode="up", next=request.form.get("next") or None))
    _dismiss(g.user["id"])
    if msg:
        flash(msg)
        return redirect(url_for("cloud.page", mode="in"))
    sync(g.user["id"])
    flash("Welcome! Your account is ready and your notes are synced.")
    return redirect(after_sign_in(g.user["id"], nxt))


@bp.post("/account/forgot")
def forgot_post():
    email = request.form.get("email", "").strip()[:254]
    try:
        forgot(email)
        flash("If there's an account for that email, a reset link is on its way.")
    except CloudError as e:
        flash(str(e), "error")
    return redirect(url_for("cloud.page", mode="in"))


@bp.post("/account/skip")
def skip():
    _dismiss(g.user["id"])
    _clear_expired(g.user["id"])
    return redirect(_safe_next(request.form.get("next")))


@bp.get("/api/account/expired")
def api_expired():
    """Open pages ask this now and then, so an expired sign-in goes to the sign-in page right away."""
    uid = g.user["id"] if g.get("user") else None
    return {"expired": bool(uid) and expired(uid) and not account(uid)}


@bp.post("/account/sync")
def sync_now():
    flash(sync(g.user["id"]))
    return redirect(url_for("cloud.page"))


@bp.post("/account/sign-out")
def sign_out_post():
    sign_out(g.user["id"])
    flash("Signed out. Your notes stay on this computer.")
    return redirect(url_for("cloud.page"))


# ---------------------------------------------------------------- community (friends and posts)

# The page talks to these local routes, which add the account's sign-in and pass the call on to
# the API, so the app's content security policy stays limited to this computer.
COMMUNITY_PATHS = re.compile(r"^(profile(/avatar|/cover)?|people/[A-Za-z0-9_]{3,20}(/friends)?|users|feed|blocks|friends(/request|/respond|/[a-z0-9_]{1,20})?"
                             r"|posts(/[0-9]{1,12}(/react|/report|/comments)?)?|comments/[0-9]{1,12}|notifications(/seen)?"
                             # Church spaces and church life: /churches, /churches/{id}/members, /churches/{id}/events/3/rsvp, …
                             r"|churches(/(all|lookup|join)|/[0-9]{1,12}(/[a-z]{3,12}(/[0-9]{1,12}(/[a-z]{3,12}(/[0-9]{1,4}(/comments)?)?)?)?)?)?"
                             # Lamp: your path with your account, and your wisdom circle
                             r"|lamp|circle(/members|/asks(/[0-9]{1,12}(/replies|/close)?)?)?"
                             # Direct messages with friends
                             r"|messages(/[A-Za-z0-9_]{3,20})?"
                             # Feed extras, stories, YouTube search for the story editor, and claiming a church page
                             r"|feed/extras|stories(/[0-9]{1,12}(/seen|/report)?|/video/[A-Za-z0-9_-]{11})?|youtube/search"
                             r"|churches/claim/[A-Za-z0-9_-]{8,80}"
                             # Post insights, chat reactions, reminders and worship alarms, Sunday plans, family link
                             r"|posts/[0-9]{1,12}/(interactions|shared)|messages/react|alarms(/[0-9]{1,12})?|sunday/(plan|ask)"
                             r"|family(/invite|/respond|/[0-9]{1,12}|/teen/[A-Za-z0-9_]{3,20}(/unfriend)?)?)$")


@bp.route("/community")
def community_page():
    acct = account(g.user["id"])
    return render_template("community.html", acct=acct)


# Links to the website inside posts show as small cards: what they point to, looked up here so it
# works offline and without reaching the website (a devotional and its day, or a verse).
LINK_DEVO = re.compile(r"^/devotionals/([a-z0-9-]{2,60})(?:/day/([0-9]{1,3}))?/?$")
LINK_READ = re.compile(r"^/read/([0-9]{1,2})/([0-9]{1,3})/?$")


def link_info(path):
    from . import devotionals
    from .refs import BOOKS
    p, _, frag = str(path or "/").partition("#")
    p = p.split("?")[0]
    m = LINK_DEVO.match(p)
    if m:
        try:
            t = devotionals.load(m.group(1))
        except Exception:
            t = None
        if t:
            if m.group(2):
                n = int(m.group(2))
                d = next((x for x in t.get("days") or [] if x.get("day") == n), None)
                return {"kind": "devo-day", "title": t.get("title", "Devotional"), "sub": f"Day {n}: {d['title']}" if d else f"Day {n}"}
            return {"kind": "devo", "title": t.get("title", "Devotional"), "sub": t.get("tagline") or t.get("subtitle") or "Devotional"}
    if re.match(r"^/devotionals?/?$", p):
        return {"kind": "devos", "title": "Devotionals", "sub": "Guided journeys and daily readings"}
    m = LINK_READ.match(p)
    if m and 1 <= int(m.group(1)) <= 66:
        v = re.match(r"^v([0-9]{1,3})", frag)
        ref = f"{BOOKS[int(m.group(1)) - 1]} {int(m.group(2))}" + (f":{int(v.group(1))}" if v else "")
        return {"kind": "verse", "title": ref, "sub": "Read in Gather Bible"}
    if p.startswith("/community"):
        return {"kind": "community", "title": "Community", "sub": "Open in Gather Bible"}
    return {"kind": "page", "title": "Open in Gather Bible", "sub": ""}


@bp.route("/api/link-info")
def link_info_api():
    return link_info(request.args.get("path", "/")[:300])


# For the shared Community code (bible/static/cm/data.js): a devotional's titles for link cards, and the
# book names, from this app's own copies so the cards work offline.
@bp.route("/api/devotional-info/<dv>")
def devotional_info(dv):
    from . import devotionals
    if not re.fullmatch(r"[a-z0-9-]{2,60}", dv):
        return {"ok": False, "error": "Not found."}, 404
    try:
        t = devotionals.load(dv)
    except Exception:
        t = None
    if not t:
        return {"ok": False, "error": "Not found."}, 404
    return {"title": t.get("title", "Devotional"), "tagline": t.get("tagline") or "", "subtitle": t.get("subtitle") or "",
            "days": [{"day": d.get("day"), "title": d.get("title", "")} for d in t.get("days") or []]}


@bp.route("/api/books")
def books_api():
    from .refs import BOOKS
    return {"books": list(BOOKS), "translations": {code: {"name": name, "abbr": abbr} for code, (name, abbr) in current_app.config["TRANSLATIONS"].items()}}


# ---------------------------------------------------------------- Lamp
# The website's Lamp (bible/static/cm/views/lamp.js) draws into these pages. It reads devotionals,
# chapters and your progress from this app (so it works offline); your path and wisdom circle go
# through /api/community like the rest of Community.
@bp.route("/lamp")
@bp.route("/lamp/<any(start, circle):page>")
@bp.route("/lamp/ask/<int:ask>")
def lamp_page(page="home", ask=None):
    from . import devotionals
    if ask is not None:
        page = "ask"
    done = {}
    for dv, day in db.study().execute("SELECT devotional, day FROM devotional_days WHERE user_id=? AND done=1 AND left=0", (g.user["id"],)):
        done.setdefault(dv, []).append(day)
    return render_template("lamp.html", page=page, ask=ask, progress=done, acct=account(g.user["id"]))


@bp.route("/api/lamp-data/index")
def lamp_index():
    from . import devotionals
    meta = {}
    for dv in devotionals.ids():
        try:
            t = devotionals.load(dv)
        except Exception:
            continue
        m = {"title": t.get("title", ""), "subtitle": t.get("subtitle") or "", "category": t.get("category") or ""}
        if t.get("type") == "daily":
            m["type"] = "daily"
        else:
            m["days"] = len(t.get("days") or [])
        meta[dv] = m
    return {"devotionals": list(meta), "meta": meta}


@bp.route("/api/lamp-data/devotional/<dv>")
def lamp_devotional(dv):
    from . import devotionals
    if not re.fullmatch(r"[a-z0-9-]{2,60}", dv):
        return {"ok": False, "error": "Not found."}, 404
    try:
        t = devotionals.load(dv)
    except Exception:
        t = None
    if not t:
        return {"ok": False, "error": "Not found."}, 404
    return t


@bp.route("/api/lamp-data/chapter/<code>/<int:book>/<int:chapter>")
def lamp_chapter(code, book, chapter):
    if code not in current_app.config["TRANSLATIONS"]:
        code = "kjv"
    if not (1 <= book <= 66 and 1 <= chapter <= 150):
        return {"ok": False, "error": "Not found."}, 404
    rows = db.bible(code).execute("SELECT number, text FROM verses WHERE book_id=? AND chapter=? ORDER BY number",
                                  (book, chapter)).fetchall()
    return jsonify([[n, t] for n, t in rows])


_talks = None


@bp.route("/api/lamp-data/talks")
def lamp_talks():
    """The Talks list (bundled), with each recording's address on the website, where the audio lives."""
    global _talks
    if _talks is None:
        import os
        with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "data", "talks.json"), encoding="utf-8") as f:
            _talks = json.load(f)
        for e in _talks.get("episodes", []):
            if str(e.get("audio", "")).startswith("/"):
                e["audio"] = "https://gatherbible.app" + e["audio"]
    # Keep the website's order (Good News Talks first); jsonify would sort the keys.
    return current_app.response_class(json.dumps(_talks, ensure_ascii=False), mimetype="application/json")


def _lamp_progress():
    done = {}
    for dv, day in db.study().execute("SELECT devotional, day FROM devotional_days WHERE user_id=? AND done=1 AND left=0", (g.user["id"],)):
        done.setdefault(dv, []).append(day)
    return done


# Home, Talks, profiles and Our mission: the website's own pages, drawn into #view by cm/boot.js.
@bp.route("/home")
def home_page():
    return render_template("spa.html", page="home", title="Home", progress=_lamp_progress())


@bp.route("/talks")
def talks_page():
    return render_template("spa.html", page="talks", title="Talks")


@bp.route("/about")
def about_page():
    return render_template("spa.html", page="about", title="Our mission")


@bp.route("/videos")
def videos_page():
    return render_template("spa.html", page="videos", title="Videos")


@bp.route("/churches/claim/<token>")
def church_claim_page(token):
    if not re.fullmatch(r"[A-Za-z0-9_-]{8,80}", token):
        return {"ok": False, "error": "Not found."}, 404
    return render_template("spa.html", page="claim", title="Claim your church", handle=token)


@bp.route("/churches")
def find_church_page():
    return render_template("spa.html", page="churches", title="Find a church")


# Find a church: public lookups on the website, passed through so the page needs nothing outside this app.
@bp.route("/api/public/v1/places/near")
def public_places_near():
    url = f"{API}/v1/places/near?" + request.query_string.decode("utf-8", "replace")
    try:
        status, data = _http("GET", url, None, {})
    except Offline:
        return {"error": {"message": "Can't reach the internet right now."}}, 503
    except CloudError as e:
        return {"error": {"message": str(e)}}, 502
    return data if isinstance(data, dict) else {"data": data}, status


@bp.route("/api/public/v1/places/photo")
def public_places_photo():
    from flask import redirect as _redirect
    name = request.args.get("name", "")
    if not re.fullmatch(r"places/[\w-]+/photos/[\w-]+", name):
        return {"ok": False}, 404
    from urllib.parse import quote
    return _redirect(f"{API}/v1/places/photo?name={quote(name, safe='')}", 302)


# Sunday mode, the Sunday plan, reminders and worship alarms, and family link: the website's pages.
@bp.route("/sunday")
def sunday_page():
    return render_template("spa.html", page="sunday", title="Sunday")


@bp.route("/sunday/plan")
def sunday_plan_page():
    return render_template("spa.html", page="sundayplan", title="Plan your Sunday")


@bp.route("/reminders")
@bp.route("/reminders/<int:rid>")
def reminders_page(rid=None):
    return render_template("spa.html", page="reminders", title="Reminders", handle=str(rid) if rid else None)


@bp.route("/family")
def family_page():
    return render_template("spa.html", page="family", title="Family")


@bp.route("/me")
def my_profile_page():
    return render_template("spa.html", page="me", title="Profile")


@bp.route("/u/<handle>")
def profile_page(handle):
    if not re.fullmatch(r"@?[A-Za-z0-9_]{3,20}", handle):
        return {"ok": False, "error": "Not found."}, 404
    return render_template("spa.html", page="profile", handle=handle.lstrip("@"), title="Profile")


@bp.route("/img/<name>")
def lamp_image(name):
    from flask import send_from_directory
    if not re.fullmatch(r"[a-z][a-z-]{2,30}\.webp", name):
        return {"ok": False, "error": "Not found."}, 404
    return send_from_directory(os.path.join(current_app.static_folder, "img"), name, max_age=86400)


@bp.route("/api/community/<path:path>", methods=["GET", "POST", "DELETE"])
def community_api(path):
    if not COMMUNITY_PATHS.match(path):
        return {"ok": False, "error": "Not found."}, 404
    uid = g.user["id"]
    con = _connect()
    try:
        token = _token(con, uid)
    finally:
        con.close()
    if not token:
        return {"ok": False, "error": "Sign in to use Community.", "code": "account_required"}, 401
    url = f"{API}/v1/{path}"
    if request.query_string:
        url += "?" + request.query_string.decode("utf-8", "replace")
    body = request.get_json(silent=True) if request.method == "POST" else None
    try:
        status, data = _http(request.method, url, body if body is not None else ({} if request.method == "POST" else None),
                             {"Authorization": f"Bearer {token}"})
    except Offline:
        return {"ok": False, "error": "Can't reach the internet right now."}, 503
    except CloudError as e:
        return {"ok": False, "error": str(e)}, 502
    if status >= 400 and isinstance(data, dict):
        err = data.get("error")
        if isinstance(err, dict):
            data = {"ok": False, "error": str(err.get("message") or "Something went wrong."), "code": err.get("code")}
        elif not err:
            data = {"ok": False, "error": f"Request failed ({status})"}
    return data if isinstance(data, dict) else {"data": data}, status
