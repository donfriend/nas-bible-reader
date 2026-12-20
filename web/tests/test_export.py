"""Checks the static data export (web/public/data) made by web/build/export.py."""
import json
from pathlib import Path

import pytest

DATA = Path(__file__).resolve().parents[1] / "public" / "data"
pytestmark = pytest.mark.skipif(not (DATA / "meta.json").exists(), reason="run web/build/export.py first")


def load(rel):
    return json.loads((DATA / rel).read_text(encoding="utf-8"))


@pytest.fixture(scope="module")
def meta():
    return load("meta.json")


def test_books_and_chapters(meta):
    assert len(meta["books"]) == 66 and len(meta["short"]) == 66
    for code in ("kjv", "asv", "web"):
        assert sum(meta["chapters"][code]) == 1189, code
    assert meta["ot_last"] == 39


def test_every_kjv_chapter_file_and_verse_count(meta):
    total = 0
    for b, n in enumerate(meta["chapters"]["kjv"], 1):
        for c in range(1, n + 1):
            verses = load(f"text/kjv/{b}/{c}.json")
            assert verses and verses[0][0] == 1, (b, c)
            total += len(verses)
    assert total == 31102


def test_search_files_match_chapter_files():
    for code, want in (("kjv", 31102), ("asv", 31086), ("web", 31098)):
        allv = load(f"text/{code}/all.json")
        assert len(allv) == 1189
        assert sum(len(v) for _, _, v in allv) == want, code
    assert load("text/kjv/43/3.json")[15][1].startswith("For God so loved the world")


def test_cross_references_present(meta):
    xr = load("xrefs/43/3.json")
    labels = [r[0] for r in xr["16"]]
    assert "Romans 5:8" in labels
    weights = [r[6] for r in xr["16"]]
    assert weights == sorted(weights, reverse=True)
    chapters_with = sum(1 for b, n in enumerate(meta["chapters"]["kjv"], 1) for c in range(1, n + 1)
                        if (DATA / f"xrefs/{b}/{c}.json").exists())
    assert chapters_with > 1100


def test_words_for_every_verse(meta):
    missing = []
    for b, n in enumerate(meta["chapters"]["kjv"], 1):
        for c in range(1, n + 1):
            words = load(f"words/{b}/{c}.json")["v"]
            for v, _ in load(f"text/kjv/{b}/{c}.json"):
                if not words.get(str(v)):
                    missing.append((b, c, v))
    # The KJV numbers a few verses differently from the Hebrew/Greek text; allow a handful.
    assert len(missing) <= 25, missing[:30]


def test_lexicon_and_attribution(meta):
    entry = load("lex/G0.json")["G0026"]
    assert entry["lemma"] == "ἀγάπη" and entry["uses"]
    assert meta["credits"]["words_url"] == "https://www.STEPBible.org"
    assert "STEP Bible" in meta["credits"]["words"] and "CC BY 4.0" in meta["credits"]["words"]


def test_no_unlicensed_strongs_data():
    for p in DATA.rglob("*.json"):
        assert "kaiserlik" not in p.name.lower()
    assert "kaiserlik" not in (DATA / "meta.json").read_text().lower()


def test_topics_devotional_votd_history_plans(meta):
    assert len(load("topics/index.json")) > 5000
    assert len(load("topics/doctrines.json")) >= 20
    assert any(t[0] == "torrey-faith" for t in load("topics/verse/43.json")["3:16"])
    days = {}
    for m in range(1, 13):
        days.update(load(f"devo/{m:02d}.json"))
    assert len(days) == 366 and days["02-29"]["morning"]["body"]
    assert len(load("votd.json")) == 366
    assert load("history/2.json")["chapters"]["1"]["title"]
    assert set(meta["plans"]) == {"bible-year", "bible-90", "nt-90", "gospels-30", "psalms-proverbs"}


def test_within_cloudflare_pages_limits():
    files = [p for p in DATA.rglob("*") if p.is_file()]
    assert len(files) < 19000
    assert max(p.stat().st_size for p in files) < 25 * 1024 * 1024
