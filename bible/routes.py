"""All pages and JSON endpoints."""
import json
import logging
import re
import sqlite3
import threading
from datetime import date

from flask import (Blueprint, Response, abort, current_app, flash, jsonify, make_response,
                   redirect, render_template, request, send_from_directory, session, url_for)

from . import __version__, auth, db, lexicon, plans, search as searchmod, sermons, study, updater, xrefs
from .refs import BOOKS, OT_LAST, format_ref, parse_reference

bp = Blueprint("main", __name__)
YEAR = 365 * 24 * 3600


def _chapters():
    return current_app.config["CHAPTERS"]


def _trans_pref():
    T = current_app.config["TRANSLATIONS"]
    code = request.args.get("t") or request.cookies.get("trans") or "kjv"
    code = code if code in T else "kjv"
    par = request.args.get("p", request.cookies.get("par", ""))
    par = par if par in T and par != code else ""
    return code, par


def _int(v, default=None):
    try:
        return int(v)
    except (TypeError, ValueError):
        return default


# ---------------------------------------------------------------- reading

@bp.route("/")
def index():
    # Links from the original version: /?book=43&chapter=3
    if "book" in request.args:
        b = min(66, max(1, _int(request.args.get("book"), 1)))
        c = max(1, _int(request.args.get("chapter"), 1))
        return redirect(url_for("main.read", book=b, chapter=min(c, _chapters()[b])))
    m = re.match(r"^(\d+)/(\d+)$", request.cookies.get("last", ""))
    if m and 1 <= int(m.group(1)) <= 66:
        b, c = int(m.group(1)), int(m.group(2))
        return redirect(url_for("main.read", book=b, chapter=min(max(c, 1), _chapters()[b])))
    return redirect(url_for("main.read", book=1, chapter=1))


@bp.route("/read/<int:book>/<int:chapter>")
def read(book, chapter):
    chapters = _chapters()
    if not 1 <= book <= 66:
        abort(404)
    if not 1 <= chapter <= chapters[book]:
        return redirect(url_for("main.read", book=book, chapter=min(max(chapter, 1), chapters[book])))
    code, par = _trans_pref()
    verses = db.bible(code).execute(
        "SELECT number, text FROM verses WHERE book_id=? AND chapter=? ORDER BY number",
        (book, chapter)).fetchall()
    parallel = {}
    if par:
        parallel = dict(db.bible(par).execute(
            "SELECT number, text FROM verses WHERE book_id=? AND chapter=?", (book, chapter)))
    bm, hl, notes = study.chapter_data(auth.uid(), book, chapter)
    rendered = {v: study.render_note(n["note"], chapters) for v, n in notes.items()}
    related = xrefs.for_chapter(book, chapter)
    prev = (book, chapter - 1) if chapter > 1 else ((book - 1, chapters[book - 1]) if book > 1 else None)
    nxt = (book, chapter + 1) if chapter < chapters[book] else ((book + 1, 1) if book < 66 else None)
    resp = make_response(render_template(
        "read.html", book=book, chapter=chapter, book_name=BOOKS[book - 1], verses=verses,
        parallel=parallel, code=code, par=par, bookmarked=bm, highlights=hl, notes=notes,
        rendered=rendered, prev=prev, next=nxt, colors=study.COLORS, related=related))
    resp.set_cookie("last", f"{book}/{chapter}", max_age=YEAR, samesite="Lax")
    if "t" in request.args:
        resp.set_cookie("trans", code, max_age=YEAR, samesite="Lax")
    if "p" in request.args:
        resp.set_cookie("par", par, max_age=YEAR, samesite="Lax")
    return resp


@bp.route("/go")
def go():
    q = request.args.get("q", "").strip()
    ref = parse_reference(q, _chapters())
    if ref:
        url = url_for("main.read", book=ref["book"], chapter=ref["chapter"])
        if ref["verse"]:
            url += f"#v{ref['verse']}"
            if ref["verse_end"]:
                url += f"-{ref['verse_end']}"
        return redirect(url)
    return redirect(url_for("main.search", q=q))


# ---------------------------------------------------------------- search

@bp.route("/search")
def search():
    q = request.args.get("q", "").strip()[:200]
    mode = request.args.get("mode", "all")
    scope = request.args.get("scope", "")
    book = _int(request.args.get("book"))
    book = book if book and 1 <= book <= 66 else None
    page = max(1, _int(request.args.get("page"), 1))
    code, _ = _trans_pref()
    ref = parse_reference(q, _chapters()) if q else None
    res = searchmod.search(q, code, mode, scope, book, page) if q else None
    return render_template("search.html", q=q, mode=mode, scope=scope, book_filter=book,
                           page=page, res=res, modes=searchmod.MODES, code=code, ref=ref,
                           ot_last=OT_LAST)


# ---------------------------------------------------------------- sermons

def _sermon_or_404(sid):
    s = sermons.get(auth.uid(), sid)
    if not s:
        abort(404)
    return s


@bp.route("/sermons")
def sermon_list():
    return render_template("sermons.html", items=sermons.list_for(auth.uid()))


@bp.route("/sermons/new", methods=["POST"])
def sermon_new():
    sid = sermons.create(auth.uid(), request.form.get("title", ""), request.form.get("passage", ""))
    return redirect(url_for("main.sermon_edit", sid=sid))


@bp.route("/sermons/<int:sid>", methods=["GET", "POST"])
def sermon_edit(sid):
    s = _sermon_or_404(sid)
    if request.method == "POST":           # the no-JavaScript Save button
        s = sermons.save(auth.uid(), sid, sermons.from_form(request.form))
        flash("Sermon saved.")
        return redirect(url_for("main.sermon_edit", sid=sid))
    code, _ = _trans_pref()
    if not s["points"]:
        s["points"] = [sermons.empty_point()]
    return render_template("sermon_edit.html", s=s, passage=sermons.passage_text(s["passage"], code),
                           code=code, ai=sermons.ai_available())


@bp.route("/sermons/<int:sid>/delete", methods=["POST"])
def sermon_delete(sid):
    if sermons.delete(auth.uid(), sid):
        flash("Sermon deleted.")
    return redirect(url_for("main.sermon_list"))


@bp.route("/sermons/<int:sid>/preach")
def sermon_preach(sid):
    s = _sermon_or_404(sid)
    code, _ = _trans_pref()
    points = [dict(p, scripture=sermons.verse_texts(p["verses"], code)) for p in s["points"]
              if any(v.strip() for v in p.values())]
    return render_template("sermon_preach.html", s=s, points=points, linked=sermons.linked,
                           passage=sermons.passage_text(s["passage"], code),
                           printing=request.args.get("print") == "1")


@bp.route("/sermons/<int:sid>/export.md")
def sermon_export(sid):
    s = _sermon_or_404(sid)
    code, _ = _trans_pref()
    name = re.sub(r"[^\w\- ]+", "", s["title"]).strip().replace(" ", "-")[:60] or "sermon"
    return Response(sermons.to_markdown(s, code), mimetype="text/markdown; charset=utf-8",
                    headers={"Content-Disposition": f'attachment; filename="{name}.md"'})


@bp.route("/api/sermons/<int:sid>", methods=["POST"])
def api_sermon_save(sid):
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        abort(400, "Expected a sermon.")
    s = sermons.save(auth.uid(), sid, data)
    if not s:
        abort(404)
    return {"saved": True, "updated_at": s["updated_at"], "title": s["title"]}


@bp.route("/api/sermons/passage")
def api_sermon_passage():
    code, _ = _trans_pref()
    p = sermons.passage_text(request.args.get("ref", ""), code)
    return p if p else {"verses": [], "label": None}


@bp.route("/api/sermons/helpers")
def api_sermon_helpers():
    return sermons.helpers(auth.uid(), request.args.get("ref", ""))


@bp.route("/api/sermons/search")
def api_sermon_search():
    q = request.args.get("q", "").strip()[:200]
    code, _ = _trans_pref()
    if not q:
        return {"total": 0, "rows": []}
    res = searchmod.search(q, code, "all", "", None, 1)
    return {"total": res["total"],
            "rows": [{"label": format_ref(b, c, v), "book": b, "chapter": c, "verse": v, "html": str(t)}
                     for b, c, v, t in res["rows"][:25]]}


@bp.route("/api/sermons/<int:sid>/suggest", methods=["POST"])
def api_sermon_suggest(sid):
    """AI hook: one endpoint, one function (sermons.suggest)."""
    s = _sermon_or_404(sid)
    if not sermons.ai_available():
        return {"error": "AI suggestions aren't set up yet."}, 501
    data = request.get_json(silent=True) or {}
    try:
        return {"suggestion": sermons.suggest(s, str(data.get("section", "")), data.get("point"))}
    except NotImplementedError as e:
        return {"error": str(e)}, 501


# ---------------------------------------------------------------- my study

@bp.route("/bookmarks")
def bookmarks_legacy():
    return redirect(url_for("main.my_study", tab="bookmarks"))


@bp.route("/study")
def my_study():
    tab = request.args.get("tab", "notes")
    tab = tab if tab in ("notes", "highlights", "bookmarks") else "notes"
    tag = study.clean_tags(request.args.get("tag", "")).split(",")[0]
    color = request.args.get("color", "")
    q = request.args.get("q", "").strip()[:100]
    items = study.collect(auth.uid(), tab, tag, color, q)
    for it in items:
        if tab == "notes":
            it["html"] = study.render_note(it["note"], _chapters())
    return render_template("study.html", tab=tab, items=items, tag=tag, color=color, q=q,
                           tags=study.all_tags(auth.uid()), colors=study.COLORS)


# ---------------------------------------------------------------- plans

@bp.route("/plans")
def plan_list():
    con = db.study()
    enrolled = {r[0]: r[1] for r in con.execute(
        "SELECT plan_id, start_date FROM plan_enrollments WHERE user_id=?", (auth.uid(),))}
    info = {}
    for pid, start in enrolled.items():
        done = _done_days(pid)
        st = plans.status(pid, start, done, _chapters())
        sched = plans.schedule(pid, _chapters())
        st["next_text"] = plans.describe(sched[st["next_day"] - 1]) if st["next_day"] else ""
        st["next_link"] = (sched[st["next_day"] - 1] or [None])[0] if st["next_day"] else None
        info[pid] = st
    return render_template("plans.html", plans=plans.PLANS, enrolled=enrolled, info=info,
                           today=date.today().isoformat())


def _done_days(pid):
    return {r[0] for r in db.study().execute(
        "SELECT day FROM plan_days WHERE user_id=? AND plan_id=?", (auth.uid(), pid))}


@bp.route("/plans/<pid>")
def plan_detail(pid):
    if pid not in plans.PLANS:
        abort(404)
    row = db.study().execute("SELECT start_date FROM plan_enrollments WHERE user_id=? AND plan_id=?",
                             (auth.uid(), pid)).fetchone()
    if not row:
        return redirect(url_for("main.plan_list"))
    done = _done_days(pid)
    sched = plans.schedule(pid, _chapters())
    st = plans.status(pid, row[0], done, _chapters())
    days = [{"n": i, "text": plans.describe(d), "first": d[0] if d else None, "done": i in done}
            for i, d in enumerate(sched, 1)]
    return render_template("plan.html", pid=pid, plan=plans.PLANS[pid], start=row[0],
                           st=st, days=days)


@bp.route("/plans/<pid>/start", methods=["POST"])
def plan_start(pid):
    if pid not in plans.PLANS:
        abort(404)
    start = request.form.get("start") or date.today().isoformat()
    try:
        date.fromisoformat(start)
    except ValueError:
        start = date.today().isoformat()
    con = db.study()
    con.execute("INSERT OR REPLACE INTO plan_enrollments VALUES (?,?,?)", (auth.uid(), pid, start))
    con.commit()
    return redirect(url_for("main.plan_detail", pid=pid))


@bp.route("/plans/<pid>/stop", methods=["POST"])
def plan_stop(pid):
    con = db.study()
    con.execute("DELETE FROM plan_enrollments WHERE user_id=? AND plan_id=?", (auth.uid(), pid))
    con.execute("DELETE FROM plan_days WHERE user_id=? AND plan_id=?", (auth.uid(), pid))
    con.commit()
    flash(f"Stopped \u201c{plans.PLANS.get(pid, ('',))[0]}\u201d and cleared its progress.")
    return redirect(url_for("main.plan_list"))


# ---------------------------------------------------------------- Strong's

@bp.route("/strongs/<sid>")
def strongs_page(sid):
    sid = sid.upper()
    if not current_app.config["STRONGS"] or not lexicon.valid_id(sid):
        abort(404)
    e = lexicon.entry(sid)
    if not e:
        abort(404)
    page = max(1, _int(request.args.get("page"), 1))
    total, occ = lexicon.occurrences(sid, page)
    link = lambda x: url_for("main.strongs_page", sid=x)
    return render_template("strongs.html", e=e, total=total, occ=occ, page=page,
                           pages=(total + 49) // 50,
                           derivation=lexicon.link_ids(e["derivation"], link))


# ---------------------------------------------------------------- JSON API

def _verse_args():
    data = request.get_json(silent=True) or {}
    b, c, v = _int(data.get("book")), _int(data.get("chapter")), _int(data.get("verse"))
    if not study.valid_verse(b, c, v):
        abort(400, "Unknown verse.")
    return data, b, c, v


@bp.route("/api/bookmark", methods=["POST"])
def api_bookmark():
    _, b, c, v = _verse_args()
    return {"saved": study.toggle_bookmark(auth.uid(), b, c, v)}


@bp.route("/api/highlight", methods=["POST"])
def api_highlight():
    data, b, c, v = _verse_args()
    return {"color": study.set_highlight(auth.uid(), b, c, v, data.get("color"))}


@bp.route("/api/note", methods=["POST"])
def api_note():
    data, b, c, v = _verse_args()
    saved = study.save_note(auth.uid(), b, c, v, str(data.get("note") or ""), str(data.get("tags") or ""))
    if not saved:
        return {"note": None}
    return {"note": saved["note"], "tags": saved["tags"],
            "html": str(study.render_note(saved["note"], _chapters()))}


@bp.route("/api/words/<int:b>/<int:c>/<int:v>")
def api_words(b, c, v):
    words = lexicon.verse_words(b, c, v)
    if words is None:
        abort(404, "Strong's data is not installed.")
    return {"words": words, "reference": format_ref(b, c, v)}


@bp.route("/api/strongs/<sid>")
def api_strongs(sid):
    e = lexicon.entry(sid.upper())
    if not e:
        abort(404, "No dictionary entry.")
    link = lambda x: url_for("main.strongs_page", sid=x)
    e["derivation_html"] = str(lexicon.link_ids(e["derivation"], link))
    e["url"] = link(e["id"])
    return e


# ---------------------------------------------------------------- desktop updates

def _auto_update():
    row = db.study().execute("SELECT value FROM app_settings WHERE key='auto_update'").fetchone()
    return not row or row[0] != "0"


def _update_view(st):
    keys = ("available", "latest", "notes_url", "kind", "error", "phase", "progress", "message")
    out = {k: st.get(k) for k in keys}
    out["current"] = __version__
    return out


@bp.route("/api/update")
def api_update():
    if not current_app.config["DESKTOP"]:
        abort(404)
    if not _auto_update() and not request.args.get("force"):
        return dict(_update_view(updater.state), available=False, disabled=True)
    return _update_view(updater.check(__version__, force=bool(request.args.get("force"))))


@bp.route("/api/update/install", methods=["POST"])
def api_update_install():
    if not current_app.config["DESKTOP"]:
        abort(404)
    quit_app = current_app.config.get("QUIT_HOOK") or (lambda: None)
    try:
        return _update_view(updater.install(quit_app))
    except RuntimeError as e:
        abort(400, str(e))


@bp.route("/settings/updates", methods=["POST"])
def update_settings():
    con = db.study()
    con.execute("INSERT OR REPLACE INTO app_settings VALUES ('auto_update', ?)",
                ("1" if request.form.get("auto") else "0",))
    con.commit()
    flash("Update setting saved.")
    return redirect(url_for("main.settings") + "#updates")


@bp.route("/api/xrefs/<int:b>/<int:c>/<int:v>")
def api_xrefs(b, c, v):
    return {"reference": format_ref(b, c, v), "refs": xrefs.for_verse(b, c, v)}


@bp.route("/settings/xrefs", methods=["POST"])
def xrefs_settings():
    action = request.form.get("action")
    if action == "delete":
        n = xrefs.delete_source(request.form.get("source", ""))
        flash(f"Removed {n:,} cross-references.")
    elif action == "restore":
        n = xrefs.load_builtin(force=True)
        flash(f"Added back {n:,} built-in cross-references.")
    else:
        f = request.files.get("file")
        if not f or not f.filename:
            flash("Choose a CSV or JSON file of cross-references first.")
        else:
            try:
                r = xrefs.import_file(f.read(), f.filename, request.form.get("source") or f.filename.rsplit(".", 1)[0],
                                      replace=bool(request.form.get("replace")))
                msg = f"Imported {r['added']:,} cross-references into “{r['source']}”."
                if r["skipped"]:
                    msg += f" Skipped {r['skipped']:,} rows that couldn't be read"
                    msg += (": " + "; ".join(r["errors"][:5])) if r["errors"] else "."
                flash(msg)
            except ValueError as e:
                flash(str(e))
    return redirect(url_for("main.settings") + "#xrefs")


@bp.route("/api/plan/<pid>/day/<int:day>", methods=["POST"])
def api_plan_day(pid, day):
    if pid not in plans.PLANS or not 1 <= day <= plans.PLANS[pid][2]:
        abort(400)
    done = bool((request.get_json(silent=True) or {}).get("done"))
    con = db.study()
    if done:
        con.execute("INSERT OR IGNORE INTO plan_days (user_id, plan_id, day) VALUES (?,?,?)",
                    (auth.uid(), pid, day))
    else:
        con.execute("DELETE FROM plan_days WHERE user_id=? AND plan_id=? AND day=?",
                    (auth.uid(), pid, day))
    con.commit()
    row = con.execute("SELECT start_date FROM plan_enrollments WHERE user_id=? AND plan_id=?",
                      (auth.uid(), pid)).fetchone()
    st = plans.status(pid, row[0], _done_days(pid), _chapters()) if row else {}
    return {"done": done, "status": st}


# ---------------------------------------------------------------- profiles & access

@bp.route("/unlock", methods=["GET", "POST"])
def unlock():
    nxt = auth.safe_next(request.values.get("next"))
    if not auth.site_password_required():
        return redirect(nxt)
    error = None
    if request.method == "POST":
        auth.check_csrf()
        auth.throttle()
        if auth.check_site_password(request.form.get("password", "")):
            auth.clear_failures()
            session["site_ok"] = True
            session.permanent = True
            return redirect(nxt)
        auth.record_failure()
        error = "That password isn't right."
    return render_template("unlock.html", error=error, next=nxt)


@bp.route("/profiles")
def profiles():
    return render_template("profiles.html", users=auth.list_users(),
                           next=auth.safe_next(request.args.get("next")))


@bp.route("/profiles/new", methods=["POST"])
def create_profile():
    name = re.sub(r"\s+", " ", request.form.get("name", "")).strip()[:40]
    pw = request.form.get("password", "")
    if not name:
        flash("Give the profile a name.")
        return redirect(url_for("main.profiles"))
    con = db.study()
    try:
        cur = con.execute("INSERT INTO users (name) VALUES (?)", (name,))
        con.commit()
    except sqlite3.IntegrityError:
        flash(f"There's already a profile called {name}.")
        return redirect(url_for("main.profiles"))
    if pw:
        auth.set_user_password(cur.lastrowid, pw)
    auth.login_user(cur.lastrowid)
    return redirect(url_for("main.index"))


@bp.route("/login/<int:user_id>", methods=["GET", "POST"])
def login(user_id):
    user = db.study().execute("SELECT * FROM users WHERE id=?", (user_id,)).fetchone()
    if not user:
        abort(404)
    nxt = auth.safe_next(request.values.get("next"))
    if not user["pw_hash"]:
        if request.method == "POST":
            auth.login_user(user_id)
            return redirect(nxt)
        return render_template("login.html", u=user, next=nxt, error=None)
    error = None
    if request.method == "POST":
        auth.throttle()
        if auth.check_user_password(user, request.form.get("password", "")):
            auth.clear_failures()
            auth.login_user(user_id)
            return redirect(nxt)
        auth.record_failure()
        error = "That password isn't right."
    return render_template("login.html", u=user, next=nxt, error=error)


@bp.route("/logout", methods=["POST"])
def logout():
    session.pop("uid", None)
    return redirect(url_for("main.profiles"))


@bp.route("/settings", methods=["GET", "POST"])
def settings():
    u = auth.current_user()
    con = db.study()
    if request.method == "POST":
        action = request.form.get("action")
        if action == "rename":
            name = re.sub(r"\s+", " ", request.form.get("name", "")).strip()[:40]
            try:
                if name:
                    con.execute("UPDATE users SET name=? WHERE id=?", (name, u["id"]))
                    con.commit()
                    flash("Profile renamed.")
            except sqlite3.IntegrityError:
                flash("Another profile already uses that name.")
        elif action == "password":
            if u["pw_hash"] and not auth.check_user_password(u, request.form.get("current", "")):
                flash("Your current password isn't right, so nothing changed.")
            else:
                pw = request.form.get("new", "")
                auth.set_user_password(u["id"], pw)
                flash("Profile password set." if pw else "Profile password removed.")
        elif action == "site_password":
            if current_app.config["SITE_PASSWORD"]:
                flash("The site password is set by the NAS_BIBLE_PASSWORD setting on the server.")
            else:
                pw = request.form.get("site_password", "")
                auth.set_site_password(pw)
                session["site_ok"] = True
                flash("Site password set. Everyone on the network now needs it to open the reader."
                      if pw else "Site password removed.")
        elif action == "delete":
            if request.form.get("confirm", "").strip().lower() != u["name"].lower():
                flash("Type the profile name exactly to delete it.")
            elif len(auth.list_users()) <= 1:
                flash("You can't delete the only profile.")
            else:
                con.execute("DELETE FROM users WHERE id=?", (u["id"],))
                con.commit()
                session.pop("uid", None)
                return redirect(url_for("main.profiles"))
        return redirect(url_for("main.settings"))
    counts = {t: con.execute(f"SELECT count(*) FROM {t} WHERE user_id=?", (u["id"],)).fetchone()[0]
              for t in ("bookmarks", "highlights", "notes")}
    return render_template("settings.html", counts=counts,
                           site_pw=auth.site_password_required(),
                           site_pw_env=bool(current_app.config["SITE_PASSWORD"]),
                           fts=current_app.config["FTS"], job=_strongs_job,
                           xref_count=xrefs.count(), xref_sources=xrefs.sources(),
                           xref_restore=xrefs.builtin_available() and xrefs.builtin_removed(),
                           auto_update=_auto_update(),
                           data_dir=current_app.config["DATA_DIR"])


@bp.route("/export/<fmt>")
def export(fmt):
    u = auth.current_user()
    data = study.export_data(u["id"], u["name"])
    stamp = date.today().isoformat()
    base = re.sub(r"[^\w\-]", "-", u["name"]).strip("-") or "profile"
    if fmt == "json":
        body, mime, ext = json.dumps(data, indent=2, ensure_ascii=False), "application/json", "json"
    elif fmt == "csv":
        body, mime, ext = study.export_csv(data), "text/csv", "csv"
    elif fmt == "md":
        body, mime, ext = study.export_markdown(data), "text/markdown", "md"
    else:
        abort(404)
    return Response(body, content_type=mime + "; charset=utf-8", headers={
        "Content-Disposition": f'attachment; filename="bible-study-{base}-{stamp}.{ext}"'})


@bp.route("/import", methods=["POST"])
def import_():
    f = request.files.get("file")
    if not f:
        flash("Choose a JSON export file first.")
        return redirect(url_for("main.settings"))
    try:
        counts = study.import_data(auth.uid(), f.read())
        flash("Imported {bookmarks} bookmarks, {highlights} highlights, {notes} notes and "
              "{plans} reading plans.".format(**counts))
    except ValueError as e:
        flash(str(e))
    return redirect(url_for("main.settings"))


# ---------------------------------------------------------------- optional Strong's download

_strongs_lock = threading.Lock()
_strongs_job = {"state": "idle", "message": "", "done": 0, "total": 0}


def _run_strongs_download(app):
    from .datafetch import build_strongs

    def progress(done, total):
        _strongs_job.update(done=done, total=total)

    try:
        build_strongs(app.config["DATA_DIR"], log=lambda m: _strongs_job.update(message=m),
                      progress=progress)
        app.config["STRONGS"] = True
        _strongs_job.update(state="done", message="Strong's word study is ready.")
    except Exception as e:  # network errors, disk full, …
        logging.getLogger("nas-bible").exception("Strong's download failed")
        _strongs_job.update(state="error", message=f"Download failed: {e}. Check your connection and try again.")


@bp.route("/settings/strongs", methods=["POST"])
def strongs_download():
    if not current_app.config["STRONGS"]:
        with _strongs_lock:
            if _strongs_job["state"] != "running":
                _strongs_job.update(state="running", message="Starting download…", done=0, total=0)
                threading.Thread(target=_run_strongs_download, daemon=True,
                                 args=(current_app._get_current_object(),)).start()
    if request.headers.get("X-CSRF-Token"):
        return dict(_strongs_job, installed=current_app.config["STRONGS"])
    return redirect(url_for("main.settings") + "#strongs")


@bp.route("/api/strongs-status")
def strongs_status():
    return dict(_strongs_job, installed=current_app.config["STRONGS"])


# ---------------------------------------------------------------- app shell

@bp.route("/manifest.webmanifest")
def manifest():
    body = {
        "name": "NAS Bible Reader", "short_name": "Bible", "start_url": "/",
        "display": "standalone", "background_color": "#f4f0e6", "theme_color": "#493923",
        "icons": [{"src": "/static/icon-192.png", "sizes": "192x192", "type": "image/png"},
                  {"src": "/static/icon-512.png", "sizes": "512x512", "type": "image/png"},
                  {"src": "/static/icon.svg", "sizes": "any", "type": "image/svg+xml"}],
    }
    return Response(json.dumps(body), mimetype="application/manifest+json")


@bp.route("/sw.js")
def service_worker():
    resp = send_from_directory(current_app.static_folder, "sw.js", mimetype="text/javascript",
                               max_age=0)
    resp.headers["Service-Worker-Allowed"] = "/"
    return resp


@bp.route("/offline")
def offline():
    return render_template("offline.html")


@bp.route("/health")
def health():
    return {"ok": True}
