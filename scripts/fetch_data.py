#!/usr/bin/env python3
"""Download the Bible databases (and optionally build Strong's data).

    python3 scripts/fetch_data.py [--dest DIR] [--strongs]

Downloads are pinned to exact commits and checked against SHA-256 hashes.
"""
import argparse
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)

from bible.datafetch import build_strongs, fetch_bibles  # noqa: E402


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--dest", default=os.environ.get("NAS_BIBLE_DATA") or ROOT)
    ap.add_argument("--strongs", action="store_true",
                    help="also build Strong's word-study data (see README licensing note)")
    args = ap.parse_args()
    os.makedirs(args.dest, exist_ok=True)
    try:
        fetch_bibles(args.dest)
        if args.strongs:
            build_strongs(args.dest)
    except RuntimeError as e:
        sys.exit(str(e))
    print("Bible data is ready.")


if __name__ == "__main__":
    main()
