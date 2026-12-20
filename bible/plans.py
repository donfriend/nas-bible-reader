"""Built-in reading plans, generated from the chapter list."""
from datetime import date

from .refs import BOOKS

PLANS = {
    "bible-year": ("The Bible in a Year", "Genesis to Revelation in 365 days, about 3\u20134 chapters a day.", 365),
    "bible-90": ("The Bible in 90 Days", "An intensive read straight through, about 13 chapters a day.", 90),
    "nt-90": ("New Testament in 90 Days", "Matthew to Revelation, about 3 chapters a day.", 90),
    "gospels-30": ("The Gospels in 30 Days", "Matthew, Mark, Luke and John, about 3 chapters a day.", 30),
    "psalms-proverbs": ("Psalms and Proverbs in a Month", "One chapter of Proverbs and about five Psalms each day.", 31),
}


def _split(chapters, days):
    n = len(chapters)
    return [chapters[i * n // days:(i + 1) * n // days] for i in range(days)]


def schedule(plan_id, chapter_map):
    """Return a list (one entry per day) of lists of (book, chapter)."""
    allch = [(b, c) for b in range(1, 67) for c in range(1, chapter_map.get(b, 0) + 1)]
    if plan_id in ("bible-year", "bible-90"):
        return _split(allch, PLANS[plan_id][2])
    if plan_id == "nt-90":
        return _split([x for x in allch if x[0] >= 40], 90)
    if plan_id == "gospels-30":
        return _split([x for x in allch if 40 <= x[0] <= 43], 30)
    if plan_id == "psalms-proverbs":
        psalms = _split([x for x in allch if x[0] == 19], 31)
        return [[(20, d + 1)] + psalms[d] for d in range(31)]
    raise KeyError(plan_id)


def describe(day):
    """Group consecutive chapters of a book: 'Genesis 1\u20133, Matthew 1'."""
    if not day:
        return "Catch-up day"
    parts, i = [], 0
    while i < len(day):
        b, c = day[i]
        j = i
        while j + 1 < len(day) and day[j + 1][0] == b and day[j + 1][1] == day[j][1] + 1:
            j += 1
        name = BOOKS[b - 1]
        parts.append(f"{name} {c}" if i == j else f"{name} {c}\u2013{day[j][1]}")
        i = j + 1
    return ", ".join(parts)


def status(plan_id, start, done_days, chapter_map, today=None):
    sched = schedule(plan_id, chapter_map)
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
