"""Build the original-language word data shipped with the app.

Source: STEPBible-Data (Tyndale House / STEPBible.org, CC BY 4.0),
https://github.com/STEPBible/STEPBible-Data
  - TAHOT: Translators Amalgamated Hebrew OT (Leningrad codex, word-tagged)
  - TAGNT: Translators Amalgamated Greek NT (word-tagged, edition markers)
  - TBESH / TBESG: Translators Brief lexicons of Extended Strongs
  - TEHMC / TEGMC: expansions of the morphology codes

Usage:
    git clone --depth 1 https://github.com/STEPBible/STEPBible-Data /tmp/step
    python scripts/words/build.py /tmp/step

Writes three xz-compressed, tab-separated files to bible/data:
  words.tsv.xz    one line per word: ref (b.c.v, only on a verse's first word), lang
                  (H Hebrew, A Aramaic, empty for Greek), word, transliteration, English gloss,
                  Strong's id, morphology code, edition flag
  lexicon.tsv.xz  id, lemma, transliteration, gloss, lexical morphology, definition
  morph.tsv.xz    morphology code, plain-English description
The app unpacks them into a SQLite file in its data folder on first use.

Changes made to the STEPBible data (recorded as their licence asks):
  - Only the words in the KJV's Greek (TR) or the Nestle-Aland text are kept
    from TAGNT; Hebrew LXX additions ("X") are left out of TAHOT.
  - Greek verse numbers follow the KJV where STEPBible marks a KJV difference.
  - Word-division marks (/ and \\) are removed for display, transliterations
    are simplified (syllable dots removed, lower case).
  - Lexicon definitions are reduced to plain text with bold, italic, line
    breaks and Bible-reference links.
  - Morphology codes are expanded into short English descriptions.
  - Greek is converted to Unicode normal form NFC (accents with tonos rather than oxia).
"""
import glob
import html
import os
import re
import unicodedata
import lzma
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
DATA = os.path.join(ROOT, "bible", "data")

STEP_BOOKS = ("Gen Exo Lev Num Deu Jos Jdg Rut 1Sa 2Sa 1Ki 2Ki 1Ch 2Ch Ezr Neh Est Job Psa Pro Ecc Sng "
              "Isa Jer Lam Ezk Dan Hos Jol Amo Oba Jon Mic Nam Hab Zep Hag Zec Mal Mat Mrk Luk Jhn Act "
              "Rom 1Co 2Co Gal Eph Php Col 1Th 2Th 1Ti 2Ti Tit Phm Heb Jas 1Pe 2Pe 1Jn 2Jn 3Jn Jud Rev").split()
BOOK = {code: i + 1 for i, code in enumerate(STEP_BOOKS)}

REF = re.compile(r"^([1-3]?[A-Za-z]{2,3})\.(\d+)\.(\d+)(?:\(([\d.]+)\))?(?:\[([\d.]+)\])?(?:\{[^}]*\})?#(\d+)=(\S+)$")


def _strong(s):
    """'H0430G' -> 'H0430G' (keep disambiguation letter), strip spaces."""
    return s.strip()


def parse_hebrew(path):
    for line in open(path, encoding="utf-8-sig"):
        cols = line.rstrip("\n").split("\t")
        m = REF.match(cols[0])
        if not m or len(cols) < 6:
            continue
        book, ch, vs, _heb, _kjv, idx, typ = m.groups()
        if typ.startswith("X"):
            continue
        b = BOOK[book]
        heb, translit, gloss, dstr, gram = cols[1], cols[2], cols[3], cols[4], cols[5]
        # main lexical item is the {braced} Strong's number; otherwise the last non-punctuation one
        main = re.search(r"\{(H\d+[A-Za-z]?)\}", dstr)
        ids = re.findall(r"H\d+[A-Za-z]?", dstr)
        sid = main.group(1) if main else next((i for i in ids if not i.startswith("H90")), ids[0] if ids else "")
        word = heb.replace("/", "").replace("\\", "").strip()
        tr = translit.replace("/", "").replace(".", "").strip().lower()
        flag = "" if typ.startswith("L") else typ[0]
        yield (b, int(ch), int(vs), int(idx), "H" if gram.startswith("H") else "A", word, tr,
               gloss.replace("/ ", " ").replace("/", " ").strip(), sid, gram.strip(), flag)


def parse_greek(path):
    for line in open(path, encoding="utf-8-sig"):
        cols = line.rstrip("\n").split("\t")
        m = REF.match(cols[0])
        if not m or len(cols) < 5:
            continue
        book, ch, vs, _alt, kjv, idx, typ = m.groups()
        if "N" not in typ and "K" not in typ:
            continue
        if kjv:
            ch, vs = kjv.split(".")[:2]
        gm = re.match(r"^(.*?)\s*\((.*)\)\s*$", cols[1])
        word, tr = (gm.group(1), gm.group(2)) if gm else (cols[1], "")
        first = cols[3].split(" + ")[0]
        sid, _, gram = first.partition("=")
        flag = "" if ("N" in typ and "K" in typ) else ("K" if "K" in typ else "N")
        yield (BOOK[book], int(ch), int(vs), int(idx), "G", unicodedata.normalize("NFC", word.strip()), tr.strip().lower(),
               cols[2].strip(), _strong(sid), gram.strip(), flag)


# ---------------------------------------------------------------- lexicons

REFTAG = re.compile(r"<ref='([^']*)'>(.*?)</ref>", re.S)


def _bcv(ref):
    m = re.match(r"^([1-3]?[A-Za-z]{2,3})\.(\d+)\.(\d+)", ref.strip())
    if not m or m.group(1) not in BOOK:
        return None
    return f"{BOOK[m.group(1)]}/{m.group(2)}/{m.group(3)}"


def clean_def(raw):
    """Reduce lexicon HTML to escaped text plus <b>, <i>, <br>, and reference links."""
    s = raw.replace("<BR />", "\n").replace("<BR>", "\n").replace("<br />", "\n").replace("<br>", "\n")
    out, pos = [], 0
    tokens = re.compile(r"<ref=['\"]?([^'\">]*)['\"]?>|</ref>|<(/?)(b|i)>|<[^>]+>", re.I)
    open_ref = []
    for m in tokens.finditer(s):
        out.append(html.escape(html.unescape(s[pos:m.start()]), quote=False))
        pos = m.end()
        if m.group(0).lower().startswith("<ref="):
            target = _bcv(m.group(1) or "")
            open_ref.append(bool(target))
            if target:
                out.append(f'<a data-ref="{target}">')
        elif m.group(0).lower() == "</ref>":
            if open_ref and open_ref.pop():
                out.append("</a>")
        elif m.group(3):
            out.append(f"<{m.group(2)}{m.group(3).lower()}>")
    out.append(html.escape(html.unescape(s[pos:]), quote=False))
    text = "".join(out)
    text = re.sub(r"\n\s*__\d*\.?", "\n", text)
    text = re.sub(r"[ \t]+", " ", text)
    text = re.sub(r"\s*\n\s*", "<br>", text.strip())
    text = re.sub(r"(<br>){2,}", "<br>", text)
    # nothing but these tags may remain
    bad = re.findall(r"<(?!/?(?:b|i|br|a)\b)[^>]*>", text)
    assert not bad, bad[:3]
    return text


def parse_lexicon(path, lang):
    head = None
    for line in open(path, encoding="utf-8-sig"):
        cols = line.rstrip("\n").split("\t")
        if cols and cols[0].startswith("eStrong"):
            head = True
            continue
        if not head or len(cols) < 8 or not re.match(rf"^{lang}\d", cols[0]):
            continue
        did = cols[1].split("=")[0].strip()
        if not re.match(rf"^{lang}\d+[A-Za-z]?$", did):
            continue
        lemma = cols[3].strip()
        if lang == "G":   # Greek in Unicode's standard (NFC) form; Hebrew is left as STEPBible spells it
            lemma = unicodedata.normalize("NFC", lemma)
        yield (did, lemma, cols[4].strip(), cols[6].strip(), cols[5].strip(), clean_def(cols[7]))


def parse_morph(path):
    for line in open(path, encoding="utf-8-sig"):
        cols = line.rstrip("\n").split("\t")
        if len(cols) < 2 or "Function=" not in cols[1] or " " in cols[0].strip():
            continue
        desc = re.sub(r"\([^)]*\)", "", cols[1])
        parts = []
        for piece in desc.split(";"):
            k, _, v = piece.partition("=")
            k, v = k.strip(), v.strip()
            if not v:
                continue
            if k == "Stem":
                v += " stem"
            elif k == "Person":
                v = {"First": "1st", "Second": "2nd", "Third": "3rd"}.get(v, v) + " person"
            parts.append(v)
        yield cols[0].strip(), ", ".join(parts)


def main(step):
    tagged = os.path.join(step, "Translators Amalgamated OT+NT")
    words = []
    for f in sorted(glob.glob(os.path.join(tagged, "TAHOT *.txt"))):
        words.extend(parse_hebrew(f))
    nheb = len(words)
    for f in sorted(glob.glob(os.path.join(tagged, "TAGNT *.txt"))):
        words.extend(parse_greek(f))
    print(f"words: {nheb:,} Hebrew/Aramaic, {len(words) - nheb:,} Greek")

    lex = {}
    for name, lang in (("TBESH", "H"), ("TBESG", "G")):
        f = glob.glob(os.path.join(step, "Lexicons", name + " *.txt"))[0]
        for row in parse_lexicon(f, lang):
            lex.setdefault(row[0], row)
    print(f"lexicon entries: {len(lex):,}")

    morph = {}
    for name in ("TEHMC", "TEGMC"):
        f = glob.glob(os.path.join(step, "Morphology codes", name + " *.txt"))[0]
        for code, text in parse_morph(f):
            morph.setdefault(code, text)
    used = set()
    for w in words:
        g = w[9]
        if w[4] == "G":
            used.add(g)
        else:
            segs = g.split("/")
            used.update([segs[0]] + [g[0] + s for s in segs[1:]])
    morph = {k: v for k, v in morph.items() if k in used}
    missing = sorted(used - set(morph))
    print(f"morphology codes used: {len(used):,}, expanded: {len(morph):,}, missing: {len(missing)} {missing[:8]}")

    unknown = {w[8] for w in words if w[8] and w[8] not in lex}
    print(f"word Strong's ids without a lexicon entry: {len(unknown)} {sorted(unknown)[:10]}")

    def clean(x):
        return str(x or "").replace("\t", " ").replace("\n", " ").replace("\r", " ")

    lines, prev = [], None
    for b, c, v, i, lang, word, tr, gloss, sid, gram, flag in sorted(words, key=lambda w: w[:4]):
        head = "" if (b, c, v) == prev else f"{b}.{c}.{v}"
        prev = (b, c, v)
        lines.append("\t".join(clean(x) for x in (head, "" if lang == "G" else lang, word, tr, gloss, sid, gram, flag)))
    write("words.tsv.xz", lines)
    write("lexicon.tsv.xz", ["\t".join(clean(x) for x in row) for row in sorted(lex.values())])
    write("morph.tsv.xz", [f"{clean(k)}\t{clean(v)}" for k, v in sorted(morph.items())])


def write(name, lines):
    path = os.path.join(DATA, name)
    with open(path, "wb") as f:
        f.write(lzma.compress(("\n".join(lines) + "\n").encode("utf-8"), preset=9 | lzma.PRESET_EXTREME))
    print(f"wrote {path} ({os.path.getsize(path) / 1e6:.2f} MB, {len(lines):,} lines)")

if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "/tmp/step")
