#!/usr/bin/env python3
"""Download the Bible databases (and optionally build Strong's data).

    python3 scripts/fetch_data.py [--dest DIR] [--strongs]

Downloads are pinned to exact commits and checked against SHA-256 hashes.
"""
import argparse
import hashlib
import os
import shutil
import subprocess
import sys
import tempfile
import urllib.request

MIDVASH = "https://raw.githubusercontent.com/midvash/bible-data/9586bd8228a747962df1ee8692730422fb7eb2ec/versions/en"
BIBLES = {
    "kjv": "e595b86c6e2a4f1d8b8ec141ff5a4cef049e2e39a126e48e868342dd4a313849",
    "asv": "3d936e7f844bccc48522ec134190b1de2d9d2d2fdf0301a3a95b9df57c46a11c",
    "web": "7a5baa57a4ddcac1baa5dfcf50d1c7f765254208f5b414ba6c72b27ac540a076",
}
TAGGED = "https://raw.githubusercontent.com/kaiserlik/kjv/323f79bc6f4c2749e77a23a71b7ca7772fad81a7"
LEXICON = "https://raw.githubusercontent.com/openscriptures/strongs/0acd2f251c2d35ff8db2dece4e0593979d3ac223"
TAGGED_FILES = """1Ch 1Co 1Jo 1Ki 1Pe 1Sa 1Th 1Ti 2Ch 2Co 2Jo 2Ki 2Pe 2Sa 2Th 2Ti 3Jo Act Amo Col Dan
Deu Ecc Eph Est Exo Eze Ezr Gal Gen Hab Hag Heb Hos Isa Jas Jde Jdg Jer Jhn Job Joe Jon Jos Lam Lev
Luk Mal Mar Mat Mic Nah Neh Num Oba Phl Phm Pro Psa Rev Rom Rth Sng Tit Zec Zep""".split()


def download(url, path):
    tmp = path + ".part"
    try:
        with urllib.request.urlopen(url, timeout=120) as r, open(tmp, "wb") as f:
            shutil.copyfileobj(r, f)
    except Exception as e:  # e.g. missing certificates on python.org builds for macOS
        if not shutil.which("curl"):
            raise
        print(f"  (urllib failed: {e}; trying curl)")
        subprocess.run(["curl", "-fsSL", "--retry", "3", "-o", tmp, url], check=True)
    os.replace(tmp, path)


def sha256(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def fetch_bibles(dest):
    for code, digest in BIBLES.items():
        path = os.path.join(dest, code + ".sqlite")
        if os.path.exists(path):
            continue
        print(f"Downloading {code.upper()}…")
        download(f"{MIDVASH}/{code}/{code}.sqlite", path)
        if sha256(path) != digest:
            os.remove(path)
            sys.exit(f"{code}.sqlite failed its checksum and was removed. Try again later.")
        print(f"  verified {code}.sqlite")


def build_strongs(dest):
    out = os.path.join(dest, "strongs.sqlite")
    if os.path.exists(out):
        return
    print("Building Strong's word study data (downloads about 110 MB once)…")
    with tempfile.TemporaryDirectory() as tmp:
        src, lex = os.path.join(tmp, "tagged"), os.path.join(tmp, "lex")
        os.makedirs(src)
        os.makedirs(os.path.join(lex, "greek"))
        os.makedirs(os.path.join(lex, "hebrew"))
        download(f"{TAGGED}/books.json", os.path.join(src, "books.json"))
        for name in TAGGED_FILES:
            download(f"{TAGGED}/{name}.json", os.path.join(src, name + ".json"))
        for p in ("greek/strongs-greek-dictionary.js", "hebrew/strongs-hebrew-dictionary.js"):
            download(f"{LEXICON}/{p}", os.path.join(lex, p))
        script = os.path.join(os.path.dirname(os.path.abspath(__file__)), "build_strongs.py")
        subprocess.run([sys.executable, "-I", script, src, lex, os.path.join(dest, "kjv.sqlite"), out],
                       check=True)


def main():
    here = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--dest", default=os.environ.get("NAS_BIBLE_DATA") or here)
    ap.add_argument("--strongs", action="store_true", help="also build Strong's word-study data")
    args = ap.parse_args()
    os.makedirs(args.dest, exist_ok=True)
    fetch_bibles(args.dest)
    if args.strongs:
        build_strongs(args.dest)
    print("Bible data is ready.")


if __name__ == "__main__":
    main()
