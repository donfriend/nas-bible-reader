"""Record the KJV as natural-sounding audio with Kokoro, a free open-source voice.

One MP3 per chapter plus a small JSON file with the start time of each verse, so the
reader can highlight the verse being read and jump to any verse.

    python record.py --data ../../public/data --out out --shard 0 --shards 30 [--books 43]

The work is split into shards of about the same length so GitHub Actions can record
the whole Bible in parallel.
"""
import argparse, json, os, re, subprocess, sys, tempfile
import numpy as np
import soundfile as sf
from kokoro_onnx import Kokoro

VOICE, LANG, SPEED = "bm_george", "en-gb", 0.9
SR = 24000
VERSE_GAP, INTRO_GAP = 0.45, 0.8


def clean(t):
    # Softer pauses: the KJV's semicolons and colons made the voice sound clipped.
    t = t.replace(";", ",").replace(":", ",")
    t = re.sub(r"[()]", ",", t)
    t = re.sub(r"\s*,\s*,+", ",", t)
    return re.sub(r"\s+", " ", t).strip(" ,")


def chapters(data):
    meta = json.load(open(os.path.join(data, "meta.json")))
    books = meta["books"]
    out = []
    for b in range(1, len(books) + 1):
        d = os.path.join(data, "text", "kjv", str(b))
        for c in sorted(int(f[:-5]) for f in os.listdir(d) if f.endswith(".json")):
            verses = json.load(open(os.path.join(d, f"{c}.json")))
            out.append((b, c, books[b - 1], verses, sum(len(t) for _, t in verses)))
    return out


def shard(items, n, i):
    load = [0] * n
    mine = []
    for it in sorted(items, key=lambda x: -x[4]):
        k = load.index(min(load))
        load[k] += it[4]
        if k == i:
            mine.append(it)
    return sorted(mine, key=lambda x: (x[0], x[1]))


def heading(book, c):
    return f"Psalm {c}." if book == "Psalms" else f"{book}, chapter {c}."


def record(k, b, c, book, verses, out):
    parts, times, pos = [], [], 0.0

    def add(text, gap):
        nonlocal pos
        a, sr = k.create(text, voice=VOICE, speed=SPEED, lang=LANG)
        assert sr == SR
        parts.append(a.astype(np.float32))
        parts.append(np.zeros(int(gap * SR), dtype=np.float32))
        pos += len(a) / SR + gap

    add(heading(book, c), INTRO_GAP)
    for v, t in verses:
        times.append([v, round(pos, 2)])
        add(clean(t), VERSE_GAP)
    audio = np.concatenate(parts)
    dest = os.path.join(out, "kjv", str(b))
    os.makedirs(dest, exist_ok=True)
    with tempfile.NamedTemporaryFile(suffix=".wav") as w:
        sf.write(w.name, audio, SR)
        subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", w.name, "-ac", "1", "-b:a", "48k",
                        os.path.join(dest, f"{c}.mp3")], check=True)
    json.dump({"voice": VOICE, "duration": round(len(audio) / SR, 2), "verses": times},
              open(os.path.join(dest, f"{c}.json"), "w"), separators=(",", ":"))


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--data", required=True)
    p.add_argument("--out", required=True)
    p.add_argument("--model", default="kokoro-v1.0.onnx")
    p.add_argument("--voices", default="voices-v1.0.bin")
    p.add_argument("--shard", type=int, default=0)
    p.add_argument("--shards", type=int, default=1)
    p.add_argument("--books", default="", help="comma-separated book numbers, for a quick test")
    a = p.parse_args()
    items = chapters(a.data)
    if a.books:
        keep = {int(x) for x in a.books.split(",")}
        items = [i for i in items if i[0] in keep]
    mine = shard(items, a.shards, a.shard)
    print(f"shard {a.shard}/{a.shards}: {len(mine)} chapters, {sum(i[4] for i in mine)} characters", flush=True)
    k = Kokoro(a.model, a.voices)
    for n, (b, c, book, verses, _) in enumerate(mine, 1):
        record(k, b, c, book, verses, a.out)
        print(f"{n}/{len(mine)} {book} {c}", flush=True)


if __name__ == "__main__":
    sys.exit(main())
