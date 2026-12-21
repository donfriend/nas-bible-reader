"""Profiles, optional passwords and CSRF protection."""
import hmac
import os
import secrets
import threading
import time

from flask import abort, current_app, g, redirect, request, session, url_for
from werkzeug.security import check_password_hash, generate_password_hash

from . import db

PUBLIC_ENDPOINTS = {"static", "main.unlock", "main.manifest", "main.service_worker",
                    "main.health", "main.offline", "cloud.google_done"}
PROFILE_FREE = PUBLIC_ENDPOINTS | {"main.profiles", "main.login", "main.create_profile"}

_fail_lock = threading.Lock()
_failures = {}  # ip -> (count, last_time)


def load_secret_key(data_dir):
    path = os.path.join(data_dir, "secret.key")
    if not os.path.exists(path):
        fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        with os.fdopen(fd, "w") as f:
            f.write(secrets.token_hex(32))
    with open(path) as f:
        return f.read().strip()


# ---------------------------------------------------------------- CSRF

def csrf_token():
    if "csrf" not in session:
        session["csrf"] = secrets.token_urlsafe(32)
    return session["csrf"]


def check_csrf():
    if request.method in ("GET", "HEAD", "OPTIONS"):
        return
    sent = request.headers.get("X-CSRF-Token") or request.form.get("csrf_token", "")
    if not sent or not hmac.compare_digest(sent, session.get("csrf", "")):
        abort(400, "Your session expired or the request was not sent from this app. "
                   "Reload the page and try again.")


# ---------------------------------------------------------------- throttling

def throttle():
    """Slow down repeated wrong passwords from one address."""
    ip = request.remote_addr or "?"
    with _fail_lock:
        count, last = _failures.get(ip, (0, 0))
    if count >= 5 and time.time() - last < 60:
        abort(429, "Too many wrong passwords. Wait a minute and try again.")


def record_failure():
    ip = request.remote_addr or "?"
    with _fail_lock:
        count, last = _failures.get(ip, (0, 0))
        if time.time() - last > 60:
            count = 0
        _failures[ip] = (count + 1, time.time())
    time.sleep(1)


def clear_failures():
    with _fail_lock:
        _failures.pop(request.remote_addr or "?", None)


# ---------------------------------------------------------------- site password

def site_password_hash():
    row = db.study().execute("SELECT value FROM app_settings WHERE key='site_password'").fetchone()
    return row[0] if row and row[0] else None


def site_password_required():
    if current_app.config.get("SITE_PASSWORD"):
        return True
    return site_password_hash() is not None


def check_site_password(pw):
    env = current_app.config.get("SITE_PASSWORD")
    if env:
        return hmac.compare_digest(pw.encode(), env.encode())
    h = site_password_hash()
    return bool(h) and check_password_hash(h, pw)


def set_site_password(pw):
    con = db.study()
    if pw:
        con.execute("INSERT OR REPLACE INTO app_settings VALUES ('site_password', ?)",
                    (generate_password_hash(pw),))
    else:
        con.execute("DELETE FROM app_settings WHERE key='site_password'")
    con.commit()


# ---------------------------------------------------------------- profiles

def current_user():
    return g.get("user")


def uid():
    return g.user["id"]


def list_users():
    return db.study().execute("SELECT id, name, pw_hash IS NOT NULL AS locked "
                              "FROM users ORDER BY name").fetchall()


def login_user(user_id):
    session["uid"] = user_id
    session.permanent = True


def before_request():
    g.user = None
    endpoint = request.endpoint or ""
    if endpoint in PUBLIC_ENDPOINTS:
        return None
    check_csrf()
    if site_password_required() and not session.get("site_ok"):
        if request.path.startswith("/api/"):
            abort(401)
        return redirect(url_for("main.unlock", next=request.full_path))
    con = db.study()
    user_id = session.get("uid")
    if user_id:
        g.user = con.execute("SELECT * FROM users WHERE id=?", (user_id,)).fetchone()
    if g.user is None:
        users = list_users()
        if len(users) == 1 and not users[0]["locked"]:
            login_user(users[0]["id"])
            g.user = con.execute("SELECT * FROM users WHERE id=?", (users[0]["id"],)).fetchone()
        elif endpoint not in PROFILE_FREE:
            if request.path.startswith("/api/"):
                abort(401)
            return redirect(url_for("main.profiles", next=request.full_path))
    return None


def set_user_password(user_id, pw):
    con = db.study()
    con.execute("UPDATE users SET pw_hash=? WHERE id=?",
                (generate_password_hash(pw) if pw else None, user_id))
    con.commit()


def check_user_password(user_row, pw):
    return bool(user_row["pw_hash"]) and check_password_hash(user_row["pw_hash"], pw)


def safe_next(target, default="/"):
    if target and target.startswith("/") and not target.startswith("//") and "\\" not in target:
        return target
    return default
