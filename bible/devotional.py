"""Charles H. Spurgeon, Morning and Evening (1865), public domain.

The text ships with the app in bible/data/spurgeon-morning-evening.json.gz,
built by scripts/devotional/build.py. Keys are "MM-DD", including "02-29".
"""
import datetime
import gzip
import json
import os
import re

DATA_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "data", "spurgeon-morning-evening.json.gz")
CREDIT = "Charles H. Spurgeon, Morning and Evening (1865), public domain."
_cache = {}

# A leap year, so every MM-DD (Feb 29 included) is a valid date for stepping through days.
_YEAR = 2024


def available():
    return os.path.exists(DATA_FILE)


def readings():
    if "data" not in _cache:
        with gzip.open(DATA_FILE, "rt", encoding="utf-8") as f:
            _cache["data"] = json.load(f)
    return _cache["data"]


def parse_key(value, today=None):
    """'MM-DD' (or 'M-D') -> 'MM-DD'; anything invalid -> today's key."""
    today = today or datetime.date.today()
    m = re.match(r"^(\d{1,2})-(\d{1,2})$", (value or "").strip())
    if m:
        try:
            d = datetime.date(_YEAR, int(m.group(1)), int(m.group(2)))
            return d.strftime("%m-%d")
        except ValueError:
            pass
    return today.strftime("%m-%d")


def _date(key):
    return datetime.date(_YEAR, int(key[:2]), int(key[3:]))


def neighbours(key):
    """(previous key, next key), wrapping Dec 31 -> Jan 1 and through Feb 29."""
    d = _date(key)
    return (d - datetime.timedelta(days=1)).strftime("%m-%d"), (d + datetime.timedelta(days=1)).strftime("%m-%d")


def label(key):
    d = _date(key)
    return f"{d.strftime('%B')} {d.day}"
