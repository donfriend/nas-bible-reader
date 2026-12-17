"""Book names, reference parsing ("John 3:16") and cross-reference linking."""
import re

from markupsafe import Markup, escape

BOOKS = [
    "Genesis", "Exodus", "Leviticus", "Numbers", "Deuteronomy",
    "Joshua", "Judges", "Ruth", "1 Samuel", "2 Samuel",
    "1 Kings", "2 Kings", "1 Chronicles", "2 Chronicles",
    "Ezra", "Nehemiah", "Esther", "Job", "Psalms", "Proverbs",
    "Ecclesiastes", "Song of Solomon", "Isaiah", "Jeremiah",
    "Lamentations", "Ezekiel", "Daniel", "Hosea", "Joel", "Amos",
    "Obadiah", "Jonah", "Micah", "Nahum", "Habakkuk",
    "Zephaniah", "Haggai", "Zechariah", "Malachi",
    "Matthew", "Mark", "Luke", "John", "Acts", "Romans",
    "1 Corinthians", "2 Corinthians", "Galatians", "Ephesians",
    "Philippians", "Colossians", "1 Thessalonians",
    "2 Thessalonians", "1 Timothy", "2 Timothy", "Titus",
    "Philemon", "Hebrews", "James", "1 Peter", "2 Peter",
    "1 John", "2 John", "3 John", "Jude", "Revelation",
]
OT_LAST = 39  # Malachi

# Extra abbreviations per book (normalised: lowercase, no spaces or dots).
_EXTRA = {
    1: "gen ge gn", 2: "exod exo ex", 3: "lev le lv", 4: "num nu nm nb",
    5: "deut deu de dt", 6: "josh jos jsh", 7: "judg jdg jg jdgs",
    8: "rth ru", 9: "1sam 1sa 1sm 1s", 10: "2sam 2sa 2sm 2s",
    11: "1kgs 1ki 1kg 1k", 12: "2kgs 2ki 2kg 2k", 13: "1chr 1ch 1chron",
    14: "2chr 2ch 2chron", 15: "ezr", 16: "neh ne", 17: "esth est es",
    18: "jb", 19: "ps psa psalm pss psm", 20: "prov pro prv pr",
    21: "eccl ecc ec qoh", 22: "song sos so ss songofsongs canticles cant",
    23: "isa is", 24: "jer je jr", 25: "lam la", 26: "ezek eze ezk",
    27: "dan da dn", 28: "hos ho", 29: "jl joe", 30: "am", 31: "obad ob",
    32: "jon jnh", 33: "mic mc", 34: "nah na", 35: "hab hb",
    36: "zeph zep zp", 37: "hag hg", 38: "zech zec zc", 39: "mal ml",
    40: "matt mat mt", 41: "mrk mar mk mr", 42: "luk lk", 43: "jn jhn joh",
    44: "act ac", 45: "rom ro rm", 46: "1cor 1co", 47: "2cor 2co",
    48: "gal ga", 49: "eph ephes", 50: "phil php pp", 51: "col",
    52: "1thess 1thes 1th", 53: "2thess 2thes 2th", 54: "1tim 1ti 1tm",
    55: "2tim 2ti 2tm", 56: "tit", 57: "philem phm phlm", 58: "heb",
    59: "jas jm jam", 60: "1pet 1pe 1pt 1p", 61: "2pet 2pe 2pt 2p",
    62: "1john 1jn 1jo 1jhn", 63: "2john 2jn 2jo 2jhn",
    64: "3john 3jn 3jo 3jhn", 65: "jud jde",
    66: "rev re rv revelations apocalypse",
}

SHORT = [
    "Gen", "Exod", "Lev", "Num", "Deut", "Josh", "Judg", "Ruth", "1 Sam",
    "2 Sam", "1 Kgs", "2 Kgs", "1 Chr", "2 Chr", "Ezra", "Neh", "Esth",
    "Job", "Ps", "Prov", "Eccl", "Song", "Isa", "Jer", "Lam", "Ezek", "Dan",
    "Hos", "Joel", "Amos", "Obad", "Jonah", "Mic", "Nah", "Hab", "Zeph",
    "Hag", "Zech", "Mal", "Matt", "Mark", "Luke", "John", "Acts", "Rom",
    "1 Cor", "2 Cor", "Gal", "Eph", "Phil", "Col", "1 Thess", "2 Thess",
    "1 Tim", "2 Tim", "Titus", "Phlm", "Heb", "Jas", "1 Pet", "2 Pet",
    "1 John", "2 John", "3 John", "Jude", "Rev",
]


def _norm(s):
    s = s.lower().strip()
    s = re.sub(r"^(first|1st|iii|ii|i|second|2nd|third|3rd)\b\s*", lambda m: {
        "first": "1", "1st": "1", "i": "1", "second": "2", "2nd": "2",
        "ii": "2", "third": "3", "3rd": "3", "iii": "3"}[m.group(1)], s)
    return re.sub(r"[\s.]", "", s)


ALIASES = {}
for _i, _name in enumerate(BOOKS, 1):
    ALIASES[_norm(_name)] = _i
    for _a in _EXTRA.get(_i, "").split():
        ALIASES[_a] = _i
_FULL = {_norm(n): i for i, n in enumerate(BOOKS, 1)}


def resolve_book(text, allow_prefix=True):
    """Return a book id (1-66) for a name or abbreviation, or None."""
    key = _norm(text)
    if not key:
        return None
    if key in ALIASES:
        return ALIASES[key]
    if allow_prefix and len(key) >= 3:
        hits = {i for n, i in _FULL.items() if n.startswith(key)}
        if len(hits) == 1:
            return hits.pop()
    return None


_REF_RE = re.compile(
    r"^\s*((?:[1-3]|iii|ii|i|first|second|third)\s*)?"
    r"([a-z][a-z\s.]*?)\.?\s*"
    r"(?:(\d+)(?:\s*[:.]\s*(\d+)(?:\s*[-\u2013]\s*(\d+))?)?)?\s*$",
    re.I,
)


def parse_reference(text, chapters=None):
    """Parse "John 3:16", "1 Cor 13", "ps23", "Romans 8:28-30".

    Returns dict(book, chapter, verse, verse_end) or None. `chapters` maps
    book id -> number of chapters and is used to validate.
    """
    if not text or len(text) > 60:
        return None
    m = _REF_RE.match(text)
    if not m:
        return None
    num, name, ch, v, v2 = m.groups()
    book = resolve_book((num or "") + name)
    if not book:
        return None
    ch = int(ch) if ch else 1
    if chapters and not 1 <= ch <= chapters.get(book, 0):
        return None
    v = int(v) if v else None
    v2 = int(v2) if v2 and v and int(v2) >= v else None
    return {"book": book, "chapter": ch, "verse": v, "verse_end": v2}


def format_ref(book, chapter, verse=None, verse_end=None, short=False):
    name = (SHORT if short else BOOKS)[book - 1]
    s = f"{name} {chapter}"
    if verse:
        s += f":{verse}"
        if verse_end:
            s += f"\u2013{verse_end}"
    return s


# Free-text references inside notes, e.g. "see Rom 8:28" or "cf. Psalm 23".
_LINK_RE = re.compile(
    r"\b((?:[1-3]|I{1,3})\s?)?"
    r"([A-Z][a-z]+(?:\s(?:of\sSolomon|of\sSongs))?)\.?\s?"
    r"(\d{1,3})(?::(\d{1,3})(?:[-\u2013](\d{1,3}))?)?"
)
# Short words that are also abbreviations: only link them with a verse.
_AMBIGUOUS = {"am", "is", "so", "ex", "la", "re", "ac", "da", "na", "ho",
              "ne", "es", "le", "de", "ge", "ob", "ru", "ro", "pr", "mr",
              "ti", "ss", "job", "acts", "mark", "jude", "song", "joel"}


def autolink(text, url_for_ref, chapters=None):
    """Escape text and turn Bible references into links. Returns Markup."""
    out, pos = [], 0
    text = text or ""
    for m in _LINK_RE.finditer(text):
        num, name, ch, v, v2 = m.groups()
        book = resolve_book((num or "") + name, allow_prefix=False)
        if not book:
            continue
        if not v and _norm(name) in _AMBIGUOUS:
            continue
        ch_i = int(ch)
        if chapters and not 1 <= ch_i <= chapters.get(book, 0):
            continue
        out.append(escape(text[pos:m.start()]))
        href = url_for_ref(book, ch_i, int(v) if v else None)
        out.append(Markup('<a class="xref" href="%s">%s</a>') % (href, m.group(0)))
        pos = m.end()
    out.append(escape(text[pos:]))
    return Markup("").join(out)


def testament(book):
    return "ot" if book <= OT_LAST else "nt"
