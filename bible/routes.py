"""All pages and JSON endpoints."""
import json
import logging
import os
import re
import sqlite3
import threading
from datetime import date

from flask import (Blueprint, Response, abort, current_app, flash, jsonify, make_response,
                   redirect, render_template, request, send_from_directory, session, url_for)

from . import (__version__, auth, db, devotional, history, lexicon, plans, search as searchmod, study, topics,
               updater, words, xrefs)
from .refs import BOOKS, OT_LAST, autolink, format_ref, parse_reference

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


_videos = None


def overview_videos(book):
    """BibleProject's overview video(s) for a book, embedded from their YouTube channel as they ask."""
    global _videos
    if _videos is None:
        import os
        path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "data", "videos.json")
        try:
            with open(path, encoding="utf-8") as f:
                _videos = json.load(f)
        except (OSError, ValueError):
            _videos = {"books": {}}
    parts = _videos.get("books", {}).get(str(book), [])
    return {"parts": parts, "credit": _videos.get("credit", ""), "url": _videos.get("url", "")} if parts else None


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
    ch_finds = history.finds_for_chapter(book, chapter)
    find_marks = {}
    for f in ch_finds:
        if f.get("verses"):
            find_marks.setdefault(f["verses"][0], []).append(f)
    resp = make_response(render_template(
        "read.html", ch_finds=ch_finds, find_marks=find_marks, ch_title=history.chapter_title(book, chapter),
        book=book, chapter=chapter, book_name=BOOKS[book - 1], verses=verses,
        parallel=parallel, code=code, par=par, bookmarked=bm, highlights=hl, notes=notes,
        rendered=rendered, prev=prev, next=nxt, colors=study.COLORS, related=related,
        has_words=words.available(), has_topics=topics.available(), videos=overview_videos(book),
        welcome=not _welcomed()))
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

@bp.route("/devotional")
def devotional_page():
    if not devotional.available():
        abort(404)
    key = devotional.parse_key(request.args.get("date"))
    prev_key, next_key = devotional.neighbours(key)
    chapters = _chapters()
    entries = []
    for period in ("morning", "evening"):
        e = devotional.readings()[key][period]
        ref = parse_reference(e["link"])  # checked against the KJV when the data was built
        link = None
        if ref:
            link = {"href": url_for("main.read", book=ref["book"], chapter=ref["chapter"])
                    + (f"#v{ref['verse']}" if ref["verse"] else ""),
                    "ref": f"{ref['book']}/{ref['chapter']}/{ref['verse'] or 1}",
                    "to": ref["verse_end"] or ref["verse"] or 1}
        entries.append({"period": period, "title": period.capitalize(), "ref": e["ref"], "verse": e["verse"],
                        "link": link, "body": [autolink(p, study.ref_url, chapters) for p in e["body"]]})
    return render_template("devotional.html", key=key, label=devotional.label(key), entries=entries,
                           prev_key=prev_key, next_key=next_key, prev_label=devotional.label(prev_key),
                           next_label=devotional.label(next_key), credit=devotional.CREDIT,
                           explicit=bool(request.args.get("date")))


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
        st["next_link"] = _plan_href((sched[st["next_day"] - 1] or [None])[0]) if st["next_day"] else None
        st["next_title"] = plans.day_title(pid, st["next_day"]) if st["next_day"] else ""
        info[pid] = st
    groups = [(label, [(pid, plans.PLANS[pid], plans.INFO[pid]) for pid in plans.PLANS
                       if plans.INFO[pid]["cat"] == cat and pid not in enrolled]) for cat, label in plans.CATS]
    mine = [(pid, plans.PLANS[pid], plans.INFO[pid]) for pid in plans.PLANS if pid in enrolled]
    return render_template("plans.html", mine=mine, groups=groups, enrolled=enrolled, info=info,
                           count=len(plans.PLANS), today=date.today().isoformat())


def _plan_href(ref):
    if not ref:
        return None
    url = url_for("main.read", book=ref[0], chapter=ref[1])
    return url + (f"#v{ref[2]}" if len(ref) == 4 else "")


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
    days = [{"n": i, "text": plans.describe(d), "title": plans.day_title(pid, i), "href": _plan_href(d[0] if d else None),
             "done": i in done} for i, d in enumerate(sched, 1)]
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


@bp.route("/api/release-notes/<version>")
def api_release_notes(version):
    if not current_app.config["DESKTOP"]:
        abort(404)
    try:
        return updater.release_notes(version)
    except ValueError:
        abort(404)
    except updater.RateLimited:
        return {"error": "GitHub is pausing requests from this network for a while. Try again in a little while."}, 503
    except Exception:
        return {"error": "Couldn't load the release notes. Are you online?"}, 502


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


@bp.route("/finds")
def finds_page():
    """Archaeology: every find in the history notes, searchable, linked to its chapter."""
    q = (request.args.get("q") or "").strip()[:80]
    part = request.args.get("part") if request.args.get("part") in ("ot", "nt") else ""
    all_finds = history.finds()
    text = q.lower()
    groups = {}
    for f in all_finds:
        if part == "ot" and f["book"] > OT_LAST or part == "nt" and f["book"] <= OT_LAST:
            continue
        if text and text not in " ".join(str(x) for x in (f.get("name"), f.get("what"), f.get("where"), f.get("why"),
                                                         f.get("note"), BOOKS[f["book"] - 1])).lower():
            continue
        groups.setdefault(f["book"], []).append(f)
    return render_template("finds.html", q=q, part=part, total=len(all_finds), groups=sorted(groups.items()))


@bp.route("/api/history/<int:b>/<int:c>")
def api_history(b, c):
    if not 1 <= b <= len(BOOKS) or not 1 <= c <= current_app.config["CHAPTERS"].get(b, 0):
        abort(404)
    return dict(history.for_chapter(b, c), reference=f"{BOOKS[b - 1]} {c}")


def _verse_ok(b, c, v=1):
    return 1 <= b <= len(BOOKS) and 1 <= c <= current_app.config["CHAPTERS"].get(b, 0) and v >= 0


# ---------------------------------------------------------------- original words

@bp.route("/api/original/<int:b>/<int:c>/<int:v>")
def api_original(b, c, v):
    if not words.available():
        abort(404, "The original-language data isn't included in this copy.")
    if not _verse_ok(b, c, v):
        abort(404)
    ws = words.verse(b, c, v)
    if not ws:
        abort(404, "No original-language words for this verse.")
    return {"reference": format_ref(b, c, v), "words": ws, "credit": words.CREDIT,
            "credit_url": words.CREDIT_URL}


@bp.route("/api/lexicon/<sid>")
def api_lexicon(sid):
    e = words.entry(sid.upper()) if words.available() else None
    if not e:
        abort(404, "No dictionary entry.")
    for x in e["verses"]:
        x["label"] = format_ref(x["book"], x["chapter"], x["verse"])
    e["url"] = url_for("main.word_page", sid=e["id"])
    e["credit"] = words.CREDIT
    return e


@bp.route("/word/<sid>")
def word_page(sid):
    sid = sid.upper()
    if not words.available() or not words.valid_id(sid):
        abort(404)
    e = words.entry(sid, limit=100000)
    if not e:
        abort(404)
    page = max(1, _int(request.args.get("page"), 1))
    size = 100
    pages = max(1, (len(e["verses"]) + size - 1) // size)
    page = min(page, pages)
    code, _ = _trans_pref()
    bible = db.bible(code)
    shown = []
    for x in e["verses"][(page - 1) * size: page * size]:
        row = bible.execute("SELECT text FROM verses WHERE book_id=? AND chapter=? AND number=?",
                            (x["book"], x["chapter"], x["verse"])).fetchone()
        shown.append(dict(x, label=format_ref(x["book"], x["chapter"], x["verse"]), text=row[0] if row else ""))
    return render_template("word.html", e=e, shown=shown, page=page, pages=pages,
                           credit=words.CREDIT, credit_url=words.CREDIT_URL,
                           trans=current_app.config["TRANSLATIONS"][code][1])


# ---------------------------------------------------------------- topics

def _ref_items(refs, code, limit):
    """[(label, b, c, v, v2, text)] for topic references, with verse text for the first `limit`."""
    bible = db.bible(code)
    out = []
    for i, (b, c, v, v2) in enumerate(refs):
        text = ""
        if i < limit and v:
            rows = bible.execute("SELECT text FROM verses WHERE book_id=? AND chapter=? AND number BETWEEN ? AND ? "
                                 "ORDER BY number", (b, c, v, min(v2 or v, v + 3))).fetchall()
            text = " ".join(r[0] for r in rows) + (" …" if v2 and v2 > v + 3 else "")
        out.append({"label": topics.ref_label((b, c, v, v2)), "b": b, "c": c, "v": v or 1, "to": v2 or v or 1,
                    "text": text})
    return out


@bp.route("/topics")
def topics_page():
    if not topics.available():
        abort(404)
    q = (request.args.get("q") or "").strip()[:80]
    source = request.args.get("source") if request.args.get("source") in ("Torrey", "Nave") else None
    letter = (request.args.get("letter") or "").upper()[:1]
    if not q and not letter:
        letter = ""
    items = topics.browse(letter=letter or "A", q=q, source=source) if (q or letter) else []
    return render_template("topics.html", q=q, source=source, letter=letter, items=items,
                           doctrines=topics.doctrines(), letters="ABCDEFGHIJKLMNOPQRSTUVWXYZ",
                           total=topics.count(), credit=topics.CREDIT, credit_url=topics.CREDIT_URL)


@bp.route("/topics/<tid>")
def topic_page(tid):
    t = topics.get(tid) if topics.available() else None
    if not t:
        abort(404)
    code, _ = _trans_pref()
    budget = 600
    subs = []
    for s in t["subs"]:
        items = _ref_items(s["refs"], code, budget)
        budget = max(0, budget - len(s["refs"]))
        subs.append({"label": s["label"], "level": s.get("level", 1), "refs": items})
    return render_template("topic.html", t=t, subs=subs, doctrines=topics.doctrines_for(tid),
                           trans=current_app.config["TRANSLATIONS"][code][1], credit=topics.CREDIT,
                           credit_url=topics.CREDIT_URL)


@bp.route("/doctrine/<did>")
def doctrine_page(did):
    d = topics.doctrine(did) if topics.available() else None
    if not d:
        abort(404)
    code, _ = _trans_pref()
    related = [topics.get(x) for x in d["topics"]]
    return render_template("doctrine.html", d=d, verses=_ref_items(d["verses"], code, 50),
                           related=[t for t in related if t], all_doctrines=topics.doctrines(),
                           trans=current_app.config["TRANSLATIONS"][code][1], credit=topics.CREDIT,
                           credit_url=topics.CREDIT_URL)


@bp.route("/api/topics/<int:b>/<int:c>/<int:v>")
def api_verse_topics(b, c, v):
    if not topics.available() or not _verse_ok(b, c, v):
        abort(404)
    out = []
    for t, labels in topics.for_verse(b, c, v)[:60]:
        out.append({"id": t["id"], "name": t["name"], "source": t["source"], "labels": labels[:4],
                    "url": url_for("main.topic_page", tid=t["id"]),
                    "doctrines": [{"name": d["name"], "url": url_for("main.doctrine_page", did=d["id"])}
                                  for d in topics.doctrines_for(t["id"])]})
    return {"reference": format_ref(b, c, v), "topics": out, "credit": topics.CREDIT}


@bp.route("/api/xrefs/<int:b>/<int:c>/<int:v>")
def api_xrefs(b, c, v):
    return {"reference": format_ref(b, c, v), "refs": xrefs.for_verse(b, c, v)}


@bp.route("/api/passage/<int:b>/<int:c>/<int:v>")
def api_passage(b, c, v):
    """A cross-referenced passage for the pop-up: the verse(s) plus a little context."""
    if not 1 <= b <= len(BOOKS) or not 1 <= c <= current_app.config["CHAPTERS"].get(b, 0):
        abort(404)
    end = request.args.get("to", type=int) or v
    end = max(v, min(end, v + 30))
    code = request.args.get("t") or _trans_pref()[0]
    if code not in current_app.config["TRANSLATIONS"]:
        code = "kjv"
    rows = db.bible(code).execute(
        "SELECT number, text FROM verses WHERE book_id=? AND chapter=? AND number BETWEEN ? AND ? ORDER BY number",
        (b, c, max(1, v - 2), end + 2)).fetchall()
    if not any(v <= n <= end for n, _ in rows):
        abort(404)
    related = [{"label": r["label"], "book": r["book"], "chapter": r["chapter"], "verse": r["verse"],
                "to": r.get("to"), "note": r["note"]} for r in xrefs.for_verse(b, c, v)[:8]]
    return {"label": format_ref(b, c, v, end if end != v else None),
            "translation": current_app.config["TRANSLATIONS"][code][1],
            "verses": [{"n": n, "text": t, "target": v <= n <= end} for n, t in rows],
            "url": url_for("main.read", book=b, chapter=c) + f"#v{v}",
            "related": related}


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
    body = request.get_json(silent=True) or {}
    done = bool(body.get("done"))
    con = db.study()
    if done:
        con.execute("INSERT OR IGNORE INTO plan_days (user_id, plan_id, day) VALUES (?,?,?)",
                    (auth.uid(), pid, day))
        from . import everyday
        everyday.record(auth.uid(), everyday.parse_day(body.get("today")), "plan")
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


# ---------------------------------------------------------------- how to use, and the welcome card

_HELP = {"data": None}


def help_data():
    if _HELP["data"] is None:
        with open(os.path.join(os.path.dirname(__file__), "data", "help.json"), encoding="utf-8") as f:
            _HELP["data"] = json.load(f)
    return _HELP["data"]


def _welcome_key():
    u = auth.current_user()
    return f"welcomed:{u['id']}" if u else None


def _welcomed():
    """The welcome card shows once to each profile, until "Got it" or the tour."""
    k = _welcome_key()
    if not k:
        return True
    return bool(db.study().execute("SELECT 1 FROM app_settings WHERE key=?", (k,)).fetchone())


def _mark_welcomed():
    k = _welcome_key()
    if k:
        con = db.study()
        con.execute("INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, '1')", (k,))
        con.commit()


@bp.route("/help")
def help_page():
    if request.args.get("from") == "welcome":
        _mark_welcomed()
    return render_template("help.html", h=help_data())


_TERMS = {"data": None}


def terms_data():
    if _TERMS["data"] is None:
        with open(os.path.join(os.path.dirname(__file__), "data", "terms.json"), encoding="utf-8") as f:
            _TERMS["data"] = json.load(f)
    return _TERMS["data"]


@bp.route("/terms")
def terms_page():
    return render_template("terms.html", t=terms_data())


@bp.post("/welcome/dismiss")
def welcome_dismiss():
    _mark_welcomed()
    nxt = request.form.get("next") or "/"
    return redirect(nxt if nxt.startswith("/") and not nxt.startswith("//") else "/")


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
        "name": "Gather Bible", "short_name": "Bible", "start_url": "/",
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
