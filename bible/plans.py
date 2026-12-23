"""Reading plans: the same catalog as the website (bible/data/plans.json, built by the website's
scripts/build_plans.py). A day is a list of references: (book, chapter) or (book, chapter, v1, v2)."""
import json
import os
from datetime import date

from .refs import BOOKS

_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "data", "plans.json")
with open(_PATH, encoding="utf-8") as f:
    _CAT = json.load(f)

CATS = [tuple(c) for c in _CAT["cats"]]
# plan id -> (title, description, number of days); kept in this shape for the pages and the sync code.
PLANS = {p["id"]: (p["title"], p["desc"], len(p["days"])) for p in _CAT["plans"]}
INFO = {p["id"]: {"cat": p["cat"], "minutes": p["minutes"]} for p in _CAT["plans"]}
_DAYS = {p["id"]: [[tuple(r) for r in d["r"]] for d in p["days"]] for p in _CAT["plans"]}
_TITLES = {p["id"]: [d.get("t", "") for d in p["days"]] for p in _CAT["plans"]}


def schedule(plan_id, chapter_map=None):
    """Return a list (one entry per day) of lists of references."""
    return _DAYS[plan_id]


def day_title(plan_id, n):
    t = _TITLES.get(plan_id) or []
    return t[n - 1] if 0 < n <= len(t) else ""


def _name(b, c):
    return ("Psalm" if b == 19 else BOOKS[b - 1]) + f" {c}"


def describe(day):
    """'Genesis 1\u20133, Psalm 23, John 3:1\u201321'."""
    if not day:
        return "Catch-up day"
    parts, i = [], 0
    while i < len(day):
        r = day[i]
        if len(r) == 4:
            b, c, v, v2 = r
            parts.append(_name(b, c) + f":{v}" + (f"\u2013{v2}" if v2 > v else ""))
            i += 1
            continue
        b, c = r
        j = i
        while j + 1 < len(day) and len(day[j + 1]) == 2 and day[j + 1][0] == b and day[j + 1][1] == day[j][1] + 1:
            j += 1
        name = BOOKS[b - 1]
        parts.append(_name(b, c) if i == j else f"{name} {c}\u2013{day[j][1]}")
        i = j + 1
    return ", ".join(parts)


def status(plan_id, start, done_days, chapter_map=None, today=None):
    sched = schedule(plan_id)
    total = len(sched)
    today = today or date.today()
    start_d = date.fromisoformat(start)
    due = max(0, min(total, (today - start_d).days + 1))
    next_day = next((d for d in range(1, total + 1) if d not in done_days), None)
    behind = len([d for d in range(1, due + 1) if d not in done_days])
    return {
        "total": total, "done": len(done_days), "due_day": due,
        "next_day": next_day, "behind": behind,
        "percent": round(100 * len(done_days) / total) if total else 0,
        "finished": next_day is None,
    }
