"""Sermon preparation: per-profile sermon outlines with study helpers.

A sermon is one row; its sections are kept as JSON so new sections can be
added without a database migration. Everything here is plain data in and
out, so the routes, the Markdown export and (later) an AI helper can all
share it.
"""
import json
import re

from flask import current_app, url_for

from . import db, xrefs
from .refs import autolink, format_ref, parse_reference

MAX_TEXT = 20000        # per section
MAX_POINTS = 12
MAX_PASSAGE_VERSES = 60
TEXT_FIELDS = ("big_idea", "introduction", "conclusion", "response", "notes")
POINT_FIELDS = ("heading", "verses", "explanation", "illustration", "application")

# ---------------------------------------------------------------- cleaning

def _text(v, limit=MAX_TEXT):
    return str(v or "").replace("\r\n", "\n")[:limit]


def empty_point():
    return {f: "" for f in POINT_FIELDS}


def clean(data):
    """Normalise a sermon dict from the browser (JSON or form) into stored shape."""
    out = {"title": _text(data.get("title"), 200).strip(),
           "passage": _text(data.get("passage"), 120).strip()}
    for f in TEXT_FIELDS:
        out[f] = _text(data.get(f), 300 if f == "big_idea" else MAX_TEXT)
    points = []
    for p in (data.get("points") or [])[:MAX_POINTS]:
        if not isinstance(p, dict):
            continue
        points.append({f: _text(p.get(f), 300 if f in ("heading", "verses") else MAX_TEXT) for f in POINT_FIELDS})
    out["points"] = points
    return out


def from_form(form):
    """The no-JavaScript form posts point fields as parallel lists."""
    data = {k: form.get(k, "") for k in ("title", "passage") + TEXT_FIELDS}
    cols = {f: form.getlist("point_" + f) for f in POINT_FIELDS}
    n = max((len(v) for v in cols.values()), default=0)
    data["points"] = [{f: (cols[f][i] if i < len(cols[f]) else "") for f in POINT_FIELDS} for i in range(n)]
    return data


# ---------------------------------------------------------------- storage

def _row(r):
    body = json.loads(r["body"] or "{}")
    s = {"id": r["id"], "title": r["title"], "passage": r["passage"],
         "created_at": r["created_at"], "updated_at": r["updated_at"]}
    for f in TEXT_FIELDS:
        s[f] = body.get(f, "")
    s["points"] = body.get("points") or []
    return s


def list_for(uid):
    con = db.study()
    return [_row(r) for r in con.execute(
        "SELECT * FROM sermons WHERE user_id=? ORDER BY updated_at DESC, id DESC", (uid,))]


def get(uid, sid):
    r = db.study().execute("SELECT * FROM sermons WHERE id=? AND user_id=?", (sid, uid)).fetchone()
    return _row(r) if r else None


def create(uid, title="", passage=""):
    con = db.study()
    body = {f: "" for f in TEXT_FIELDS}
    body["points"] = [empty_point(), empty_point(), empty_point()]
    cur = con.execute("INSERT INTO sermons (user_id, title, passage, body) VALUES (?,?,?,?)",
                      (uid, _text(title, 200).strip() or "Untitled sermon", _text(passage, 120).strip(),
                       json.dumps(body)))
    con.commit()
    return cur.lastrowid


def save(uid, sid, data):
    data = clean(data)
    body = {f: data[f] for f in TEXT_FIELDS}
    body["points"] = data["points"]
    con = db.study()
    cur = con.execute("""UPDATE sermons SET title=?, passage=?, body=?, updated_at=CURRENT_TIMESTAMP
                         WHERE id=? AND user_id=?""",
                      (data["title"] or "Untitled sermon", data["passage"], json.dumps(body), sid, uid))
    con.commit()
    return get(uid, sid) if cur.rowcount else None


def delete(uid, sid):
    con = db.study()
    n = con.execute("DELETE FROM sermons WHERE id=? AND user_id=?", (sid, uid)).rowcount
    con.commit()
    return n > 0


# ---------------------------------------------------------------- passage

def parse(passage):
    """'Romans 8:28-39' -> dict(book, chapter, start, end, label) or None."""
    ref = parse_reference(passage or "", current_app.config["CHAPTERS"])
    if not ref:
        return None
    b, c = ref["book"], ref["chapter"]
    start = ref["verse"] or 1
    if ref["verse"]:
        end = ref["verse_end"] or start
    else:
        end = start + MAX_PASSAGE_VERSES - 1      # whole chapter
    end = min(end, start + MAX_PASSAGE_VERSES - 1)
    return {"book": b, "chapter": c, "start": start, "end": end,
            "label": format_ref(b, c, ref["verse"], ref["verse_end"])}


def passage_text(passage, code="kjv"):
    ref = parse(passage)
    if not ref:
        return None
    rows = db.bible(code).execute(
        "SELECT number, text FROM verses WHERE book_id=? AND chapter=? AND number BETWEEN ? AND ? ORDER BY number",
        (ref["book"], ref["chapter"], ref["start"], ref["end"])).fetchall()
    if not rows:
        return None
    ref["verses"] = [{"n": n, "text": t} for n, t in rows]
    ref["url"] = url_for("main.read", book=ref["book"], chapter=ref["chapter"]) + f"#v{ref['start']}"
    return ref


def verse_texts(refs_text, code="kjv", limit=8):
    """Look up the text of comma/semicolon-separated references (for the pulpit view)."""
    out = []
    for part in re.split(r"[;,\n]+", refs_text or "")[:limit]:
        part = part.strip()
        if not part:
            continue
        p = passage_text(part, code)
        if p:
            p["verses"] = p["verses"][:6]
            out.append(p)
        else:
            out.append({"label": part, "verses": [], "url": None})
    return out


# ---------------------------------------------------------------- study helpers

def helpers(uid, passage):
    """Everything the side panel shows for a passage."""
    ref = parse(passage)
    if not ref:
        return {"ok": False, "message": "Type a passage such as “Romans 8:28-39” to see study helpers."}
    b, c, s, e = ref["book"], ref["chapter"], ref["start"], ref["end"]
    seen, refs = set(), []
    for v in range(s, e + 1):
        for x in xrefs.for_verse(b, c, v)[:6]:
            key = (x["book"], x["chapter"], x["verse"])
            if key in seen or (x["book"] == b and x["chapter"] == c and s <= x["verse"] <= e):
                continue
            seen.add(key)
            refs.append({"from": v, "label": x["label"], "note": x["note"],
                         "text": x["text"][:220], "book": x["book"], "chapter": x["chapter"], "verse": x["verse"]})
        if len(refs) >= 40:
            break
    con = db.study()
    args = (uid, b, c, s, e)
    notes = [{"verse": v, "label": format_ref(b, c, v), "note": n} for v, n in con.execute(
        "SELECT verse, note FROM notes WHERE user_id=? AND book_id=? AND chapter=? AND verse BETWEEN ? AND ? "
        "ORDER BY verse", args)]
    highlights = [{"verse": v, "label": format_ref(b, c, v), "color": col} for v, col in con.execute(
        "SELECT verse, color FROM highlights WHERE user_id=? AND book_id=? AND chapter=? AND verse BETWEEN ? AND ? "
        "ORDER BY verse", args)]
    return {"ok": True, "label": ref["label"], "crossrefs": refs, "notes": notes, "highlights": highlights,
            # Hook: chapter background notes ("History") will be added here when that library lands.
            "history": history_notes(b, c),
            "ai": ai_available()}


def history_notes(book, chapter):
    """Hook for the History library (chapter background notes). Returns a list of
    {"title", "text"} dicts; empty until that feature is merged."""
    return []


# ---------------------------------------------------------------- AI hook

def ai_available():
    """True once an AI provider is configured. The editor shows a 'Suggest' button
    beside each section only when this is True."""
    return bool(current_app.config.get("AI_PROVIDER"))


def suggest(sermon, section, point_index=None):
    """Single entry point for AI help. `section` is one of TEXT_FIELDS, 'title', or a
    point field (with point_index). Return a string suggestion, or raise. Not wired
    to any provider yet."""
    raise NotImplementedError("AI suggestions aren't set up yet.")


# ---------------------------------------------------------------- export

def to_markdown(s, code="kjv"):
    lines = [f"# {s['title'] or 'Untitled sermon'}", ""]
    if s["passage"]:
        lines.append(f"**Text:** {s['passage']}")
        p = passage_text(s["passage"], code)
        if p:
            lines.append("")
            lines += [f"> <sup>{v['n']}</sup> {v['text']}" for v in p["verses"]]
        lines.append("")
    if s["big_idea"].strip():
        lines += [f"**Big idea:** {s['big_idea'].strip()}", ""]

    def section(title, text):
        if text.strip():
            lines.extend([f"## {title}", "", text.strip(), ""])

    section("Introduction", s["introduction"])
    for i, pt in enumerate(s["points"], 1):
        if not any(v.strip() for v in pt.values()):
            continue
        lines += [f"## {i}. {pt['heading'].strip() or 'Point ' + str(i)}", ""]
        if pt["verses"].strip():
            lines += [f"*Scripture:* {pt['verses'].strip()}", ""]
        for key, label in (("explanation", "Explanation"), ("illustration", "Illustration"),
                           ("application", "Application")):
            if pt[key].strip():
                lines += [f"**{label}.** {pt[key].strip()}", ""]
    section("Conclusion", s["conclusion"])
    section("Call to response", s["response"])
    section("Notes", s["notes"])
    return "\n".join(lines).rstrip() + "\n"


def linked(text):
    """Escape and link Bible references in a section (for the read-only views)."""
    def ref_url(book, chapter, verse=None):
        return url_for("main.read", book=book, chapter=chapter) + (f"#v{verse}" if verse else "")
    return autolink(text, ref_url, current_app.config["CHAPTERS"])
