"""Merge the curated links (curated-*.csv) with the computed ones into bible/data/crossrefs-builtin.csv.gz.

Usage: python scripts/crossrefs/build.py KJV_SQLITE COMPUTED_CSV
(make COMPUTED_CSV with: python scripts/crossrefs/compute.py KJV_SQLITE computed.csv)
"""
import csv, gzip, os, sys
from collections import defaultdict
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, ROOT)
from bible.refs import parse_reference
import sqlite3
con = sqlite3.connect(sys.argv[1])
chapters = dict(con.execute('select book_id, max(chapter) from verses group by book_id'))
links = {}   # (fb,fc,fv,tb,tc,tv) -> [to_v2, note, weight]
def put(k, v2, note, w):
    cur = links.get(k)
    if not cur or cur[2] < w:
        links[k] = [v2, note, w]
curated = 0
HERE = os.path.dirname(os.path.abspath(__file__))
for fn in (os.path.join(HERE, 'curated-nt.csv'), os.path.join(HERE, 'curated-ot.csv')):
    for r in csv.DictReader(open(fn)):
        a, b = parse_reference(r['from'], chapters), parse_reference(r['to'], chapters)
        w = int(r['weight'])
        put((a['book'], a['chapter'], a['verse'], b['book'], b['chapter'], b['verse']), b['verse_end'], r['note'], w)
        curated += 1
# reverse direction for every curated link (slightly lower weight)
for k, (v2, note, w) in list(links.items()):
    put((k[3], k[4], k[5], k[0], k[1], k[2]), None, note, w - 1)
cur_count = len(links)
# computed layer, always below curated
per_from = defaultdict(int)
for k in links: per_from[k[:3]] += 1
comp = list(csv.DictReader(open(sys.argv[2])))
comp.sort(key=lambda r: -int(r['weight']))
added = 0
for r in comp:
    k = tuple(int(r[x]) for x in ('fb','fc','fv','tb','tc','tv'))
    if k in links: continue
    kind, w = r['kind'], int(r['weight'])
    if kind == 'quote':
        note, nw = 'Same wording', 6
    elif kind == 'parallel':
        note, nw = 'Parallel passage', 6
    else:
        if w <= 4 and per_from[k[:3]] >= 2:   # weakest word matches only where little else exists
            continue
        note, nw = r['note'], min(4, w - 2)
    if per_from[k[:3]] >= 8: continue
    put(k, None, note, nw); per_from[k[:3]] += 1; added += 1
out = os.path.join(ROOT, 'bible', 'data', 'crossrefs-builtin.csv.gz')
with gzip.open(out, 'wt', newline='', compresslevel=9) as f:
    w = csv.writer(f)
    w.writerow(['fb','fc','fv','tb','tc','tv','tv2','note','weight'])
    for k in sorted(links):
        v2, note, wt = links[k]
        w.writerow([*k, v2 or '', note, wt])
# gzip without a timestamp would make rebuilds byte-identical; fine either way
covered = len({k[:3] for k in links})
print(f'curated rows {curated}, curated+reverse {cur_count}, computed added {added}, total {len(links)}, verses covered {covered}/31102')
