"""Compute cross-references from the KJV text.

Three kinds of link, each with a reason:
  quote    - a run of 5+ words shared between an OT and an NT verse
  parallel - near-identical verses in different books (Kings/Chronicles, Gospels)
  theme    - verses sharing distinctive words (TF-IDF cosine), with the words listed
Output: CSV rows from,to,note,weight,kind (book/chapter/verse ids)
"""
import csv
import re
import sqlite3
import sys
from collections import defaultdict

import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer

KJV, OUT = sys.argv[1], sys.argv[2]
con = sqlite3.connect(KJV)
rows = con.execute("SELECT book_id, chapter, number, text FROM verses ORDER BY book_id, chapter, number").fetchall()
keys = [(b, c, v) for b, c, v, _ in rows]
texts = [t for *_, t in rows]
N = len(rows)
print("verses", N)

STOP = set("""a about above after again against all also am an and any are as at be because been before being
below between both but by can did do does doing down during each few for from further had has have having he her
here hers herself him himself his how i if in into is it its itself me more most my myself no nor not of off on once
only or other our ours ourselves out over own same she should so some such than that the their theirs them themselves
then there these they this those through to too under until up very was we were what when where which while who whom
why will with would you your yours yourself yourselves thee thou thy thine ye unto hath hast shall shalt said saith
also upon even therefore wherefore thereof therein yea lo behold came come went go say according every one let
may might made make things thing man men day days also neither nor art doth didst wilt hither thither whither""".split())


def stem(w):
    w = w.lower().replace("\u2019", "'")
    w = re.sub(r"'s$", "", w)
    for suf in ("eth", "est", "ing", "ed", "es", "s"):
        if len(w) > len(suf) + 3 and w.endswith(suf):
            return w[: -len(suf)]
    return w


def words(t):
    return re.findall(r"[A-Za-z']+", t)


docs = [" ".join(stem(w) for w in words(t) if w.lower() not in STOP and len(w) > 2) for t in texts]
vec = TfidfVectorizer(sublinear_tf=True, min_df=2, max_df=0.02, token_pattern=r"[a-z']+")
X = vec.fit_transform(docs)
vocab = np.array(vec.get_feature_names_out())
print("vocab", len(vocab))

loc = {k: i for i, k in enumerate(keys)}


def near(i, j):
    (b1, c1, v1), (b2, c2, v2) = keys[i], keys[j]
    return b1 == b2 and c1 == c2 and abs(v1 - v2) <= 3


links = {}  # (i, j) -> (weight, kind, note)


def add(i, j, w, kind, note):
    if i == j or near(i, j):
        return
    cur = links.get((i, j))
    if not cur or cur[0] < w:
        links[(i, j)] = (w, kind, note)


# ---- shared phrases (quotations): 5-word shingles of normalized words
def norm_words(t):
    return [w.lower() for w in words(t)]


shingles = defaultdict(set)
for i, t in enumerate(texts):
    ws = norm_words(t)
    for k in range(len(ws) - 4):
        g = ws[k:k + 5]
        if sum(1 for w in g if w not in STOP) >= 3:
            shingles[" ".join(g)].add(i)
quote_pairs = defaultdict(int)
for g, idx in shingles.items():
    if 2 <= len(idx) <= 6:
        idx = sorted(idx)
        for a in idx:
            for b in idx:
                if a < b:
                    quote_pairs[(a, b)] += 1
nq = 0
for (a, b), n in quote_pairs.items():
    ot_a, ot_b = keys[a][0] <= 39, keys[b][0] <= 39
    if ot_a and not ot_b:
        add(b, a, 9, "quote", "Quotes this passage")
        add(a, b, 9, "quote", "Quoted in the New Testament")
        nq += 1
print("quote links", nq)

# ---- similarity: parallels and shared themes
# Context vectors: each verse plus a little of its neighbours, so links follow the passage's topic.
from scipy.sparse import vstack, csr_matrix
from sklearn.preprocessing import normalize
prev_idx = [i - 1 if i > 0 and keys[i - 1][:2] == keys[i][:2] else i for i in range(N)]
next_idx = [i + 1 if i < N - 1 and keys[i + 1][:2] == keys[i][:2] else i for i in range(N)]
C = normalize(X + 0.35 * X[prev_idx] + 0.35 * X[next_idx])
nwords = np.asarray((X > 0).sum(axis=1)).ravel()
Xt = C.T.tocsr()
Xraw_t = X.T.tocsr()
K = 5
MIN_SIM = float(sys.argv[3]) if len(sys.argv) > 3 else 0.30
chunk = 2000
for s in range(0, N, chunk):
    S = (C[s:s + chunk] @ Xt).toarray()
    R = (X[s:s + chunk] @ Xraw_t).toarray()
    for r in range(S.shape[0]):
        i = s + r
        S[r, i] = 0
        row = S[r]
        top = np.argpartition(-row, K * 3)[:K * 3]
        top = top[np.argsort(-row[top])]
        taken = 0
        for j in top:
            sim = row[j]
            if sim < MIN_SIM or taken >= K:
                break
            if near(i, j):
                continue
            if R[r, j] >= 0.75 and keys[i][0] != keys[j][0] and nwords[i] >= 6 and nwords[j] >= 6:
                add(i, j, 8, "parallel", "Parallel passage")
            else:
                xi, xj = X[i], X[j]
                common = xi.multiply(xj)
                idx = common.indices[np.argsort(-common.data)][:3]
                shared = [w for w in vocab[idx]]
                # map stems back to the actual words in verse i
                orig = []
                for st in shared:
                    for w in words(texts[i]):
                        if stem(w) == st:
                            orig.append(w.lower())
                            break
                if len(orig) < 2:
                    continue
                w = 3 + int(min(sim, 0.7) * 5)
                add(i, j, w, "theme", "Shared words: " + ", ".join(dict.fromkeys(orig)))
            taken += 1
    print("rows", min(s + chunk, N), "links", len(links), flush=True)

with open(OUT, "w", newline="") as f:
    wr = csv.writer(f)
    wr.writerow(["fb", "fc", "fv", "tb", "tc", "tv", "note", "weight", "kind"])
    for (i, j), (w, kind, note) in links.items():
        wr.writerow([*keys[i], *keys[j], note, w, kind])
print("total", len(links))
