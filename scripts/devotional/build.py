"""Build bible/data/spurgeon-morning-evening.json.gz from the public-domain text.

Source: https://github.com/gm5dna/morning-evening (data/devotionals.json, parsed from
CCEL's public-domain edition; repo MIT). Usage:
    python scripts/devotional/build.py path/to/devotionals.json
"""
import gzip
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, ROOT)
from bible.refs import parse_reference  # noqa: E402

def link_ref(ref):
    """'1 John 3:1,2' / 'Luke 24:33, 35' -> a linkable range '1 John 3:1-2' / 'Luke 24:33-35'."""
    m = re.match(r"^(.*\d+:\d+)\s*,\s*(\d+)$", ref)
    if m:
        return f"{m.group(1)}-{m.group(2)}"
    return ref


MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august",
          "september", "october", "november", "december"]
src = json.load(open(sys.argv[1], encoding="utf-8"))
out, bad = {}, []
for r in src:
    name, day = r["date"].rsplit("-", 1)
    key = f"{MONTHS.index(name) + 1:02d}-{int(day):02d}"
    ref, verse, text = r["scripture"].strip(), r["verse"].strip(), r["text"]
    if ref.startswith("["):  # two entries where the parser grabbed a link: verse and ref open the text
        first = text.split("\n\n", 2)
        verse, ref, text = first[0].strip().strip('"'), first[1].strip(), first[2]
    text = re.sub(r"\[\d+\]", "", text)
    if not parse_reference(link_ref(ref)):
        bad.append((key, r["period"], ref))
    paras = [re.sub(r"\s+", " ", p).strip() for p in text.split("\n\n")]
    out.setdefault(key, {})[r["period"]] = {"ref": ref, "link": link_ref(ref), "verse": verse,
                                            "body": [p for p in paras if p]}
assert len(out) == 366 and all(set(v) == {"morning", "evening"} for v in out.values()), "incomplete"
dest = os.path.join(ROOT, "bible", "data", "spurgeon-morning-evening.json.gz")
os.makedirs(os.path.dirname(dest), exist_ok=True)
with gzip.GzipFile(dest, "wb", mtime=0, compresslevel=9) as f:
    f.write(json.dumps(dict(sorted(out.items())), ensure_ascii=False, separators=(",", ":")).encode())
print(f"{len(out)} days, {2 * len(out)} readings -> {dest} ({os.path.getsize(dest):,} bytes)")
print("references that didn't parse:", len(bad))
for b in bad:
    print("  ", b)
