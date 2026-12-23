"""NAS Bible Reader: a self-hosted Bible reader and study notebook."""
import logging
import mimetypes
import os
import threading
from datetime import timedelta

from flask import Flask, render_template, request, g

from . import auth, db
from .refs import BOOKS, SHORT, format_ref

# The shared Community code loads as JavaScript modules, which browsers refuse unless they're served as
# JavaScript. Windows can map .js to text/plain in its registry, so say it outright.
mimetypes.add_type("text/javascript", ".js")
mimetypes.add_type("text/css", ".css")

__version__ = "2.29.1"
BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def create_app(test_config=None):
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    app = Flask(__name__)
    app.config.update(
        DATA_DIR=os.environ.get("NAS_BIBLE_DATA") or BASE_DIR,
        TEXT_DIR=os.environ.get("NAS_BIBLE_TEXTS") or None,   # read-only bundled texts
        ALLOWED_HOSTS=None,      # e.g. {"127.0.0.1:5001"} for the desktop app
        DESKTOP=False,
        SITE_PASSWORD=os.environ.get("NAS_BIBLE_PASSWORD") or None,
        MAX_CONTENT_LENGTH=5 * 1024 * 1024,
        SESSION_COOKIE_NAME="nasbible",
        SESSION_COOKIE_HTTPONLY=True,
        SESSION_COOKIE_SAMESITE="Lax",
        PERMANENT_SESSION_LIFETIME=timedelta(days=365),
        SEND_FILE_MAX_AGE_DEFAULT=3600,
    )
    if test_config:
        app.config.update(test_config)
    data_dir = app.config["DATA_DIR"]
    os.makedirs(data_dir, exist_ok=True)
    if not os.path.exists(db.text_path("kjv.sqlite", app)):
        raise RuntimeError(
            f"kjv.sqlite not found in {data_dir}. Run: python3 scripts/fetch_data.py")
    app.secret_key = app.config.get("SECRET_KEY") or auth.load_secret_key(data_dir)

    app.config["TRANSLATIONS"] = {
        code: (name, abbr) for code, name, abbr in db.TRANSLATIONS
        if os.path.exists(db.text_path(code + ".sqlite", app))}
    db.init_study(os.path.join(data_dir, "study.sqlite"))
    from . import everyday, cloud, devotionals
    everyday.init(os.path.join(data_dir, "study.sqlite"))
    devotionals.init(os.path.join(data_dir, "study.sqlite"))
    cloud.init(os.path.join(data_dir, "study.sqlite"))
    app.config["CHAPTERS"] = db.chapter_map(app)
    app.config["FTS"] = db.fts_available()
    if app.config["FTS"]:
        db.build_index(app, list(app.config["TRANSLATIONS"]))
    app.config["STRONGS"] = os.path.exists(db.text_path("strongs.sqlite", app))
    if app.config.get("BUILTIN_XREFS", not app.config.get("TESTING")):
        from . import xrefs
        with app.app_context():
            xrefs.load_builtin()
    if not app.config.get("TESTING"):
        from . import topics, words
        if words.available():
            words.prepare_in_background(app)
        if topics.available():   # load the topic index now so the first look-up is instant
            threading.Thread(target=topics._load, name="topics-load", daemon=True).start()

    from .routes import bp
    app.register_blueprint(bp)
    app.register_blueprint(everyday.bp)
    app.register_blueprint(cloud.bp)
    app.register_blueprint(devotionals.bp)
    app.teardown_appcontext(db.close_all)
    @app.before_request
    def check_host():
        allowed = app.config.get("ALLOWED_HOSTS")
        if allowed and request.host not in allowed:
            # Blocks DNS-rebinding pages from reading the local desktop server.
            return "Forbidden host", 403
        return None

    app.before_request(auth.before_request)
    app.before_request(cloud.first_run_prompt)
    app.before_request(cloud.require_account)
    cloud.start_background(app)

    @app.after_request
    def sync_after_change(resp):
        # Anything saved (a note, highlight, plan day...) is synced a few seconds later.
        if (request.method == "POST" and resp.status_code < 400 and g.get("user")
                and not (request.endpoint or "").startswith("cloud.")):
            try:
                cloud.sync_soon(g.user["id"])
            except Exception:
                pass
        return resp

    @app.after_request
    def headers(resp):
        resp.headers.setdefault("X-Content-Type-Options", "nosniff")
        resp.headers.setdefault("X-Frame-Options", "DENY")
        resp.headers.setdefault("Referrer-Policy", "same-origin")
        resp.headers.setdefault(
            "Content-Security-Policy",
            "default-src 'self'; img-src 'self' data: blob: https://gatherbible.app https://*.googleusercontent.com https://i.ytimg.com; style-src 'self'; script-src 'self'; "
            # The recorded KJV voice and its verse timings come from the ministry's audio site.
            "media-src 'self' https://nas-bible-audio.pages.dev https://gather-bible-media.nyc3.cdn.digitaloceanspaces.com https://gatherbible.app; connect-src 'self' https://nas-bible-audio.pages.dev; "
            # BibleProject's overview videos, embedded from YouTube (privacy-enhanced mode).
            "frame-src https://www.youtube-nocookie.com; "
            "object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'")
        return resp

    @app.context_processor
    def inject():
        return {
            "books": BOOKS, "short_books": SHORT, "fmt_ref": format_ref,
            "chapters": app.config["CHAPTERS"], "translations": app.config["TRANSLATIONS"],
            "csrf_token": auth.csrf_token, "user": auth.current_user(),
            "has_strongs": app.config["STRONGS"], "version": __version__,
            "desktop": app.config["DESKTOP"],
            "cloud_account": lambda: cloud.account(g.user["id"]) if g.get("user") else None,
            "has_account": cloud.has_account,
            "cm_reminder": cloud.reminder_due,
        }

    def error(code, title):
        def handler(e):
            desc = getattr(e, "description", "") or ""
            if request.path.startswith("/api/"):
                return {"error": desc or title}, code
            return render_template("error.html", code=code, title=title, message=desc), code
        return handler

    for code, title in [(400, "Bad request"), (401, "Sign in needed"), (404, "Not found"),
                        (413, "File too large"), (429, "Slow down"),
                        (500, "Something went wrong")]:
        app.register_error_handler(code, error(code, title))

    host = os.environ.get("NAS_BIBLE_HOST", "127.0.0.1")
    if host not in ("127.0.0.1", "localhost", "::1") and not app.config["SITE_PASSWORD"]:
        with app.app_context():
            if not auth.site_password_hash():
                logging.warning("Listening on %s without a site password. Anyone on your network "
                                "can open the reader. Set one in Settings or NAS_BIBLE_PASSWORD.",
                                host)
    return app
