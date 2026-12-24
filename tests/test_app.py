"""Tests for Gather Bible. Run: python -m pytest tests"""
import html
import json
import os
import re
import sqlite3
import sys
from datetime import date, timedelta

import pytest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)

from bible import create_app, db, plans  # noqa: E402
from bible.refs import autolink, format_ref, parse_reference  # noqa: E402

VERSES = [
    (1, 1, 1, "In the beginning God created the heaven and the earth."),
    (1, 1, 2, "And the earth was without form, and void."),
    (1, 2, 1, "Thus the heavens and the earth were finished."),
    (19, 23, 1, "The LORD is my shepherd; I shall not want."),
    (43, 3, 16, "For God so loved the world, that he gave his only begotten Son."),
    (43, 3, 17, "For God sent not his Son into the world to condemn the world."),
    (45, 8, 28, "And we know that all things work together for good to them that love God."),
    (46, 13, 13, "And now abideth faith, hope, charity, these three."),
    (66, 22, 21, "The grace of our Lord Jesus Christ be with you all. Amen."),
]


def make_bible(path, verses, prefix=""):
    con = sqlite3.connect(path)
    con.execute("CREATE TABLE verses (id INTEGER PRIMARY KEY AUTOINCREMENT, book_id INTEGER, "
                "chapter INTEGER, number INTEGER, text TEXT)")
    con.executemany("INSERT INTO verses (book_id, chapter, number, text) VALUES (?,?,?,?)",
                    [(b, c, v, prefix + t) for b, c, v, t in verses])
    con.commit()
    con.close()


def make_strongs(path):
    con = sqlite3.connect(path)
    con.executescript("""
      CREATE TABLE tagged (book_id INT, chapter INT, number INT, text TEXT);
      CREATE TABLE lexicon (id TEXT PRIMARY KEY, lemma TEXT, translit TEXT, pron TEXT,
                            derivation TEXT, strongs_def TEXT, kjv_def TEXT);
      INSERT INTO tagged VALUES (43,3,16,'For[G1063] God[G2316] so[G3779] loved[G25] the world,[G2889]');
      INSERT INTO lexicon VALUES ('G25','ἀγαπάω','agapáō','','perhaps from G5689','to love','love');
    """)
    con.commit()
    con.close()


@pytest.fixture
def data_dir(tmp_path):
    make_bible(tmp_path / "kjv.sqlite", VERSES)
    make_bible(tmp_path / "web.sqlite", VERSES, prefix="WEB: ")
    make_strongs(tmp_path / "strongs.sqlite")
    return tmp_path


@pytest.fixture
def app(data_dir):
    return create_app({"DATA_DIR": str(data_dir), "TESTING": True, "SECRET_KEY": "test"})


@pytest.fixture
def client(app):
    return app.test_client()


def csrf(client, path="/read/43/3"):
    html = client.get(path).get_data(as_text=True)
    return re.search(r'name="csrf-token" content="([^"]+)"', html).group(1)


def post_json(client, url, body, token):
    return client.post(url, json=body, headers={"X-CSRF-Token": token})


# ---------------------------------------------------------------- references

@pytest.mark.parametrize("text,expect", [
    ("John 3:16", (43, 3, 16, None)),
    ("jn 3.16", (43, 3, 16, None)),
    ("1 Cor 13", (46, 13, None, None)),
    ("I Corinthians 13:13", (46, 13, 13, None)),
    ("first john 4:8", (62, 4, 8, None)),
    ("ps23", (19, 23, None, None)),
    ("Song of Solomon 2:1", (22, 2, 1, None)),
    ("Rom 8:28-30", (45, 8, 28, 30)),
    ("Revelation", (66, 1, None, None)),
    ("deuter 6:4", (5, 6, 4, None)),
])
def test_parse_reference(text, expect):
    r = parse_reference(text)
    assert (r["book"], r["chapter"], r["verse"], r["verse_end"]) == expect


@pytest.mark.parametrize("text", ["grace", "love one another", "", "Jo 3", "xyz 1:1"])
def test_parse_reference_rejects(text):
    assert parse_reference(text) is None


def test_parse_reference_checks_chapter_range():
    assert parse_reference("Jude 2", {65: 1}) is None


def test_autolink_escapes_and_links():
    html = str(autolink("See Rom 8:28 & Psalm 23. <b>I am 5</b>", lambda b, c, v: f"/r/{b}/{c}/{v}"))
    assert '<a class="xref" href="/r/45/8/28">Rom 8:28</a>' in html
    assert '<a class="xref" href="/r/19/23/None">Psalm 23</a>' in html
    assert "&lt;b&gt;" in html and "<b>" not in html
    assert "am 5" in html and "/r/30/" not in html


def test_format_ref():
    assert format_ref(43, 3, 16) == "John 3:16"
    assert format_ref(45, 8, 28, 30) == "Romans 8:28\u201330"


# ---------------------------------------------------------------- reader

def test_reader_and_legacy_links(client):
    assert client.get("/?book=43&chapter=3").headers["Location"].endswith("/read/43/3")
    html = client.get("/read/43/3").get_data(as_text=True)
    assert "For God so loved the world" in html
    assert client.get("/read/1/99").status_code == 302
    assert client.get("/read/99/1").status_code == 404


def test_remembers_last_chapter(client):
    client.get("/read/19/23")
    assert client.get("/").headers["Location"].endswith("/read/19/23")


def test_parallel_translation(client):
    html = client.get("/read/43/3?p=web").get_data(as_text=True)
    assert "WEB: For God so loved" in html


def test_go_box(client):
    assert client.get("/go?q=John+3:16").headers["Location"].endswith("/read/43/3#v16")
    assert "/search?q=grace" in client.get("/go?q=grace").headers["Location"]


def test_security_headers(client):
    r = client.get("/read/1/1")
    assert "script-src 'self'" in r.headers["Content-Security-Policy"]
    assert r.headers["X-Frame-Options"] == "DENY"


# ---------------------------------------------------------------- study API

def test_post_requires_csrf(client):
    client.get("/read/43/3")
    assert client.post("/api/bookmark", json={"book": 43, "chapter": 3, "verse": 16}).status_code == 400


def test_bookmark_highlight_note_roundtrip(client):
    tok = csrf(client)
    assert post_json(client, "/api/bookmark", {"book": 43, "chapter": 3, "verse": 16}, tok).json == {"saved": True}
    assert post_json(client, "/api/highlight", {"book": 43, "chapter": 3, "verse": 16, "color": "blue"}, tok).json == {"color": "blue"}
    r = post_json(client, "/api/note", {"book": 43, "chapter": 3, "verse": 16,
                                        "note": "Compare Rom 8:28 <x>", "tags": "Love, #grace love"}, tok).json
    assert r["tags"] == "love,grace"
    assert 'href="/read/45/8#v28"' in r["html"] and "&lt;x&gt;" in r["html"]
    html = client.get("/read/43/3").get_data(as_text=True)
    assert 'hl-blue' in html and 'is-bm' in html and 'has-note' in html
    study = client.get("/study?tag=grace").get_data(as_text=True)
    assert "John 3:16" in study
    assert "John 3:16" in client.get("/study?tab=highlights&color=blue").get_data(as_text=True)
    assert "John 3:16" in client.get("/study?tab=bookmarks").get_data(as_text=True)
    # toggling and clearing
    assert post_json(client, "/api/bookmark", {"book": 43, "chapter": 3, "verse": 16}, tok).json == {"saved": False}
    assert post_json(client, "/api/note", {"book": 43, "chapter": 3, "verse": 16, "note": " "}, tok).json == {"note": None}


def test_rejects_unknown_verse(client):
    tok = csrf(client)
    assert post_json(client, "/api/bookmark", {"book": 43, "chapter": 99, "verse": 1}, tok).status_code == 400


# ---------------------------------------------------------------- search

def test_search_modes_and_filters(client):
    page = lambda q: client.get("/search?" + q).get_data(as_text=True)
    assert "1 verse found" in page("q=faith+hope+charity")
    assert "<mark>faith</mark>" in page("q=faith")
    assert "2 verses found" in page("q=God+world&scope=nt")
    assert "0 verses found" in page("q=God+world&scope=ot")
    assert "1 verse found" in page("q=only+begotten&mode=phrase")
    assert "1 verse found" in page("q=begott&mode=prefix")
    assert "3 verses found" in page("q=shepherd+charity+grace&mode=any")
    assert "3 verses found" in page("q=earth&book=1")
    assert "Open John 3:16" in page("q=John+3:16")


def test_search_escapes_html(client):
    html = client.get("/search?q=%3Cscript%3E").get_data(as_text=True)
    assert "<script>alert" not in html


# ---------------------------------------------------------------- Strong's

def test_strongs(client):
    words = client.get("/api/words/43/3/16").json["words"]
    assert {"text": "loved", "ids": ["G25"]} in words
    e = client.get("/api/strongs/G25").json
    assert e["strongs_def"] == "to love" and 'href="/strongs/G5689"' in e["derivation_html"]
    page = client.get("/strongs/G25").get_data(as_text=True)
    assert "John 3:16" in page and "loved" in page
    assert client.get("/strongs/X1").status_code == 404


# ---------------------------------------------------------------- plans

def test_plan_schedules_cover_everything():
    chapters = {b: 20 for b in range(1, 67)}
    for pid, (_, _, days) in plans.PLANS.items():
        sched = plans.schedule(pid, chapters)
        assert len(sched) == days and all(sched)
    flat = [x for d in plans.schedule("bible-year") for x in d]
    assert len(flat) == 1189 and flat[0] == (1, 1) and flat[-1] == (66, 22)
    assert len(plans.PLANS) >= 40 and "advent-25" in plans.PLANS
    assert plans.describe([(1, 1), (1, 2), (1, 3), (40, 1)]) == "Genesis 1\u20133, Matthew 1"
    assert plans.describe([(19, 23), (43, 3, 1, 21)]) == "Psalm 23, John 3:1\u201321"
    assert plans.day_title("anxiety-7", 1) == "Cast your cares"


def test_plan_status():
    st = plans.status("gospels-30", (date.today() - timedelta(days=4)).isoformat(), {1, 2},
                      {b: 20 for b in range(1, 67)})
    assert st["due_day"] == 5 and st["behind"] == 3 and st["next_day"] == 3


def test_plan_flow(client):
    tok = csrf(client)
    client.post("/plans/gospels-30/start", data={"csrf_token": tok})
    assert "Day 1" in client.get("/plans/gospels-30").get_data(as_text=True)
    r = post_json(client, "/api/plan/gospels-30/day/1", {"done": True}, tok).json
    assert r["status"]["done"] == 1
    assert "1 of 30 days" in client.get("/plans").get_data(as_text=True)


# ---------------------------------------------------------------- profiles & passwords

def test_profiles_are_separate(client):
    tok = csrf(client)
    post_json(client, "/api/bookmark", {"book": 43, "chapter": 3, "verse": 16}, tok)
    client.post("/profiles/new", data={"csrf_token": tok, "name": "Anna", "password": "secret1"})
    assert "is-bm" not in client.get("/read/43/3").get_data(as_text=True)
    client.post("/logout", data={"csrf_token": tok})
    assert client.get("/read/43/3").headers["Location"].startswith("/profiles")
    # Anna's profile needs her password
    anna = next(u for u in client.get("/profiles").get_data(as_text=True).split("/login/")[1:] if "Anna" in u)
    anna_id = int(re.match(r"\d+", anna).group())
    assert "t right" in client.post(f"/login/{anna_id}", data={"csrf_token": tok, "password": "nope"}).get_data(as_text=True)
    assert client.post(f"/login/{anna_id}", data={"csrf_token": tok, "password": "secret1"}).status_code == 302


def test_site_password(client):
    tok = csrf(client)
    client.post("/settings", data={"csrf_token": tok, "action": "site_password", "site_password": "household"})
    other = client.application.test_client()
    r = other.get("/read/1/1")
    assert "/unlock" in r.headers["Location"]
    assert other.get("/api/words/43/3/16").status_code == 401
    tok2 = re.search(r'csrf-token" content="([^"]+)', other.get("/unlock").get_data(as_text=True)).group(1)
    assert "t right" in other.post("/unlock", data={"csrf_token": tok2, "password": "x"}).get_data(as_text=True)
    assert other.post("/unlock", data={"csrf_token": tok2, "password": "household", "next": "/read/1/1"}).status_code == 302
    assert other.get("/read/1/1").status_code == 200


def test_safe_redirects(client):
    tok = csrf(client)
    r = client.post("/login/1", data={"csrf_token": tok, "next": "//evil.example"})
    assert r.headers["Location"] == "/"


# ---------------------------------------------------------------- export / import

def test_export_import_roundtrip(client):
    tok = csrf(client)
    post_json(client, "/api/highlight", {"book": 19, "chapter": 23, "verse": 1, "color": "pink"}, tok)
    post_json(client, "/api/note", {"book": 19, "chapter": 23, "verse": 1, "note": "Comfort", "tags": "peace"}, tok)
    data = client.get("/export/json").json
    assert data["notes"][0]["reference"] == "Psalms 23:1"
    assert "Comfort" in client.get("/export/md").get_data(as_text=True)
    assert "Psalms 23:1" in client.get("/export/csv").get_data(as_text=True)
    client.post("/profiles/new", data={"csrf_token": tok, "name": "Ben"})
    import io
    r = client.post("/import", data={"csrf_token": tok, "file": (io.BytesIO(json.dumps(data).encode()), "b.json")},
                    content_type="multipart/form-data", follow_redirects=True)
    assert "Imported 0 bookmarks, 1 highlights, 1 notes" in r.get_data(as_text=True)
    assert "hl-pink" in client.get("/read/19/23").get_data(as_text=True)
    bad = client.post("/import", data={"csrf_token": tok, "file": (io.BytesIO(b"nope"), "x.json")},
                      content_type="multipart/form-data", follow_redirects=True)
    assert "a valid export" in bad.get_data(as_text=True)


# ---------------------------------------------------------------- migration

def test_migrates_original_study_db(data_dir):
    path = data_dir / "study.sqlite"
    con = sqlite3.connect(path)
    con.executescript("""
      CREATE TABLE bookmarks (id INTEGER PRIMARY KEY AUTOINCREMENT, book_id INTEGER NOT NULL,
        chapter INTEGER NOT NULL, verse INTEGER NOT NULL, label TEXT DEFAULT '',
        created_at TEXT DEFAULT CURRENT_TIMESTAMP, UNIQUE(book_id, chapter, verse));
      CREATE TABLE highlights (id INTEGER PRIMARY KEY AUTOINCREMENT, book_id INTEGER NOT NULL,
        chapter INTEGER NOT NULL, verse INTEGER NOT NULL, color TEXT NOT NULL DEFAULT 'yellow',
        UNIQUE(book_id, chapter, verse));
      CREATE TABLE notes (id INTEGER PRIMARY KEY AUTOINCREMENT, book_id INTEGER NOT NULL,
        chapter INTEGER NOT NULL, verse INTEGER NOT NULL, note TEXT NOT NULL,
        updated_at TEXT DEFAULT CURRENT_TIMESTAMP, UNIQUE(book_id, chapter, verse));
      INSERT INTO bookmarks (book_id, chapter, verse) VALUES (43, 3, 16);
      INSERT INTO highlights (book_id, chapter, verse, color) VALUES (43, 3, 17, 'green');
      INSERT INTO notes (book_id, chapter, verse, note) VALUES (43, 3, 16, 'old note');
    """)
    con.commit()
    con.close()
    app = create_app({"DATA_DIR": str(data_dir), "TESTING": True, "SECRET_KEY": "t"})
    html = app.test_client().get("/read/43/3").get_data(as_text=True)
    assert "old note" in html and "hl-green" in html and "is-bm" in html
    assert any(p.name.startswith("study.sqlite.before-upgrade-") for p in data_dir.iterdir())
    # running again is a no-op
    db.init_study(str(path))
    assert sqlite3.connect(path).execute("SELECT count(*) FROM notes").fetchone()[0] == 1


def test_works_without_fts(data_dir, monkeypatch):
    monkeypatch.setattr(db, "fts_available", lambda: False)
    app = create_app({"DATA_DIR": str(data_dir), "TESTING": True, "SECRET_KEY": "t"})
    html = app.test_client().get("/search?q=charity").get_data(as_text=True)
    assert "1 verse found" in html and "<mark>charity</mark>" in html


def test_works_without_strongs(data_dir):
    (data_dir / "strongs.sqlite").unlink()
    app = create_app({"DATA_DIR": str(data_dir), "TESTING": True, "SECRET_KEY": "t"})
    c = app.test_client()
    html = c.get("/read/43/3").get_data(as_text=True)
    assert 'data-act="words"' not in html and "Open Scriptures" not in html
    assert c.get("/api/words/43/3/16").status_code == 404
    assert c.get("/strongs/G25").status_code == 404


# ---------------------------------------------------------------- desktop mode

def test_bundled_texts_with_separate_user_folder(data_dir, tmp_path_factory):
    user = tmp_path_factory.mktemp("user")
    app = create_app({"DATA_DIR": str(user), "TEXT_DIR": str(data_dir), "TESTING": True,
                      "SECRET_KEY": "t", "DESKTOP": True})
    c = app.test_client()
    assert "For God so loved" in c.get("/read/43/3").get_data(as_text=True)
    assert (user / "study.sqlite").exists() and (user / "index.sqlite").exists()
    assert not (data_dir / "study.sqlite").exists()
    html = c.get("/settings").get_data(as_text=True)
    assert str(user) in html and "Network access" not in html
    assert 'data-desktop="1"' in html


def test_host_check(data_dir):
    app = create_app({"DATA_DIR": str(data_dir), "TESTING": True, "SECRET_KEY": "t",
                      "ALLOWED_HOSTS": {"127.0.0.1:5999"}})
    c = app.test_client()
    assert c.get("/read/1/1", base_url="http://127.0.0.1:5999").status_code == 200
    assert c.get("/read/1/1", base_url="http://evil.example:5999").status_code == 403


def test_strongs_download_from_settings(data_dir, monkeypatch):
    import time
    from bible import datafetch
    (data_dir / "strongs.sqlite").rename(data_dir / "strongs.bak")

    def fake_build(dest, log=print, progress=None):
        progress(1, 2)
        os.replace(data_dir / "strongs.bak", os.path.join(dest, "strongs.sqlite"))
        progress(2, 2)
    monkeypatch.setattr(datafetch, "build_strongs", fake_build)
    app = create_app({"DATA_DIR": str(data_dir), "TESTING": True, "SECRET_KEY": "t"})
    c = app.test_client()
    assert "Download Strong" in c.get("/settings").get_data(as_text=True)
    tok = csrf(c)
    assert c.post("/settings/strongs", json={}, headers={"X-CSRF-Token": tok}).status_code == 200
    for _ in range(50):
        if c.get("/api/strongs-status").json["installed"]:
            break
        time.sleep(0.05)
    assert c.get("/api/strongs-status").json["installed"]
    assert c.get("/api/words/43/3/16").status_code == 200
    assert 'data-act="words"' in c.get("/read/43/3").get_data(as_text=True)


# ---------------------------------------------------------------- cross-references

def _import(c, tok, content, name, **extra):
    import io
    data = {"csrf_token": tok, "action": "import", "file": (io.BytesIO(content.encode()), name)}
    data.update(extra)
    return c.post("/settings/xrefs", data=data, content_type="multipart/form-data",
                  follow_redirects=True).get_data(as_text=True)


def test_crossrefs_csv_json_and_display(client):
    tok = csrf(client)
    html = client.get("/read/43/3").get_data(as_text=True)
    assert "data-xrefs-toggle" in html and 'class="xrefs"' not in html
    csv_text = ("from,to,note,weight\n"
                "John 3:16,Romans 5:8,God's love shown,5\n"
                "Jn 3:16,Psalm 23:1,,1\n"
                "nonsense,Romans 5:8,,\n")
    page = _import(client, tok, csv_text, "mine.csv", source="My AI refs")
    assert "Imported 2 cross-references" in page and "Skipped 1" in page
    js = '[{"from": "John 3:17", "to": "Revelation 22:21", "note": "grace"}]'
    assert "Imported 1 cross-references" in _import(client, tok, js, "more.json")
    html = client.get("/read/43/3").get_data(as_text=True)
    assert 'class="xrefs"' in html and 'href="/read/45/8#v28"' not in html
    assert '>Rom 5:8</a>' in html and 'href="/read/45/5#v8"' in html and html.index("Rom 5:8") < html.index("Ps 23:1")  # weight order
    refs = client.get("/api/xrefs/43/3/16").json["refs"]
    assert refs[0]["label"] == "Romans 5:8" and refs[0]["note"] == "God's love shown"
    # replace a set, then remove it
    page = _import(client, tok, "from,to\nJohn 3:16,Romans 8:28\n", "mine.csv", source="My AI refs", replace="1")
    assert [r["label"] for r in client.get("/api/xrefs/43/3/16").json["refs"]] == ["Romans 8:28"]
    assert "“My AI refs”" in client.get("/settings").get_data(as_text=True)
    client.post("/settings/xrefs", data={"csrf_token": tok, "action": "delete", "source": "My AI refs"})
    assert client.get("/api/xrefs/43/3/16").json["refs"] == []


def test_builtin_crossrefs_load_once_and_stay_removed(data_dir):
    from bible import xrefs
    cfg = {"DATA_DIR": str(data_dir), "TESTING": True, "SECRET_KEY": "t", "BUILTIN_XREFS": True}
    app = create_app(cfg)
    c = app.test_client()
    with app.app_context():
        total = xrefs.count()
    assert total > 50_000
    refs = c.get("/api/xrefs/43/3/16").json["refs"]
    assert any(r["label"] == "Romans 5:8" and "love" in r["note"] for r in refs)
    assert any(r["label"] == "Numbers 21:9" for r in c.get("/api/xrefs/43/3/14").json["refs"])
    # reverse links exist too
    assert any(r["label"].startswith("John 3:") for r in c.get("/api/xrefs/4/21/9").json["refs"])
    # a second start does not reload
    with app.app_context():
        assert xrefs.load_builtin() == 0
    # removing it sticks across restarts, and it can be restored
    tok = csrf(c)
    c.post("/settings/xrefs", data={"csrf_token": tok, "action": "delete", "source": "Built-in"})
    create_app(cfg)
    assert c.get("/api/xrefs/43/3/16").json["refs"] == []
    page = c.get("/settings").get_data(as_text=True)
    assert "Add them back" in page and "prepared for this app" in page
    page = c.post("/settings/xrefs", data={"csrf_token": tok, "action": "restore"},
                  follow_redirects=True).get_data(as_text=True)
    assert "Added back" in page and "Add them back" not in page
    assert c.get("/api/xrefs/43/3/16").json["refs"]


def test_builtin_crossrefs_file_is_valid():
    import csv, gzip
    from bible import xrefs
    from bible.refs import BOOKS
    with gzip.open(xrefs.BUILTIN_FILE, "rt", encoding="utf-8") as f:
        rows = list(csv.reader(f))
    assert rows[0] == ["fb", "fc", "fv", "tb", "tc", "tv", "tv2", "note", "weight"]
    seen = set()
    for r in rows[1:]:
        key = tuple(r[:6])
        assert key not in seen
        seen.add(key)
        assert 1 <= int(r[0]) <= len(BOOKS) and 1 <= int(r[3]) <= len(BOOKS)
        assert key[:3] != key[3:]


def test_crossref_popup(client):
    tok = csrf(client)
    _import(client, tok, "from,to,note\nJohn 3:16,Romans 8:28,God's love shown\nRomans 8:28,John 3:16,\n", "m.csv", source="t")
    html = client.get("/read/43/3").get_data(as_text=True)
    assert 'data-ref="45/8/28"' in html and 'data-note="God&#39;s love shown"' in html and 'id="xmodal"' in html
    r = client.get("/api/passage/45/8/28?to=28").json
    assert r["label"] == "Romans 8:28" and r["url"] == "/read/45/8#v28"
    assert [v["n"] for v in r["verses"] if v["target"]] == [28] and "work together" in r["verses"][0]["text"]
    assert r["related"][0]["label"] == "John 3:16"
    assert client.get("/api/passage/45/99/1").status_code == 404
    assert client.get("/api/passage/99/1/1").status_code == 404


def test_crossrefs_bad_file(client):
    tok = csrf(client)
    assert "needs a header row" in _import(client, tok, "a,b\n1,2\n", "x.csv").replace("&#34;", '"')
    assert "couldn" in _import(client, tok, "[not json", "x.json")


# ---------------------------------------------------------------- desktop updates

def test_version_compare():
    from bible import updater
    assert updater.is_newer("v2.3.0", "2.2.0") and updater.is_newer("2.10.0", "2.9.9")
    assert not updater.is_newer("v2.2.0", "2.2.0") and not updater.is_newer("v2.1.0", "2.2.0")
    assert not updater.is_newer("nightly", "2.2.0")


def _fake_release(monkeypatch, tag, kind):
    from bible import updater
    rel = {"tag_name": tag, "html_url": "https://github.com/x/y/releases/tag/" + tag, "assets": [
        {"name": updater.MAC_DMG, "browser_download_url": "https://example.invalid/m.dmg",
         "digest": "sha256:" + "ab" * 32, "size": 10},
        {"name": updater.WIN_SETUP, "browser_download_url": "https://example.invalid/s.exe",
         "digest": "sha256:" + "cd" * 32, "size": 10},
        {"name": updater.WIN_EXE, "browser_download_url": "https://example.invalid/one.exe",
         "digest": "sha256:" + "ef" * 32, "size": 10},
        {"name": updater.WIN_ZIP, "browser_download_url": "https://example.invalid/p.zip",
         "digest": "sha256:" + "12" * 32, "size": 10}]}
    monkeypatch.setattr(updater, "_fetch_json", lambda url: rel)
    monkeypatch.setattr(updater, "install_kind", lambda: kind)
    updater.state.update(checked_at=0, phase="idle")
    return updater


def test_update_check_and_banner(data_dir, monkeypatch):
    up = _fake_release(monkeypatch, "v9.0.0", "mac-app")
    app = create_app({"DATA_DIR": str(data_dir), "TESTING": True, "SECRET_KEY": "t", "DESKTOP": True})
    c = app.test_client()
    assert 'id="update-bar"' in c.get("/read/43/3").get_data(as_text=True)
    s = c.get("/api/update").json
    assert s["available"] and s["latest"] == "9.0.0" and s["kind"] == "mac-app"
    assert up.state["asset_url"].endswith("m.dmg")
    # turning automatic checks off hides the banner
    tok = csrf(c)
    c.post("/settings/updates", data={"csrf_token": tok})
    assert c.get("/api/update").json["available"] is False
    assert c.get("/api/update?force=1").json["available"] is True


def test_every_windows_copy_updates_in_app(data_dir, monkeypatch):
    for kind, ending in (("windows-installer", "s.exe"), ("windows-exe", "one.exe"), ("windows-portable", "p.zip")):
        up = _fake_release(monkeypatch, "v9.0.0", kind)
        app = create_app({"DATA_DIR": str(data_dir), "TESTING": True, "SECRET_KEY": "t", "DESKTOP": True})
        s = app.test_client().get("/api/update?force=1").json
        assert s["kind"] == kind and up.state["asset_url"].endswith(ending)


def test_mac_update_goes_to_applications_when_stuck(monkeypatch, tmp_path):
    from bible import updater
    apps = tmp_path / "Applications"
    apps.mkdir()
    real = updater._writable
    monkeypatch.setattr(updater.os.path, "expanduser", lambda p: str(apps) if p == "~/Applications" else p)
    monkeypatch.setattr(updater, "_writable", lambda d: d == str(apps) or (not d.startswith("/") and real(d)))
    for running in ("/private/var/folders/x/AppTranslocation/ABC/d/NAS Bible Reader.app",
                    "/Volumes/Gather Bible/Gather Bible.app"):
        monkeypatch.setattr(updater, "mac_bundle_path", lambda r=running: r)
        assert updater.mac_target() == str(apps / "Gather Bible.app")
    ok = tmp_path / "Mine"
    ok.mkdir()
    monkeypatch.setattr(updater, "_writable", lambda d: True)
    monkeypatch.setattr(updater, "mac_bundle_path", lambda: str(ok / "Gather Bible.app"))
    assert updater.mac_target() == str(ok / "Gather Bible.app")
    # A copy from before the rename is replaced by one with the new name, in the same folder.
    monkeypatch.setattr(updater, "mac_bundle_path", lambda: str(ok / "NAS Bible Reader.app"))
    assert updater.mac_target() == str(ok / "Gather Bible.app")


def test_update_not_offered_when_current(data_dir, monkeypatch):
    from bible import __version__
    _fake_release(monkeypatch, "v" + __version__, "windows-installer")
    app = create_app({"DATA_DIR": str(data_dir), "TESTING": True, "SECRET_KEY": "t", "DESKTOP": True})
    assert app.test_client().get("/api/update?force=1").json["available"] is False


def test_update_api_only_in_desktop_app(client):
    assert client.get("/api/update").status_code == 404
    assert 'id="update-bar"' not in client.get("/read/43/3").get_data(as_text=True)


def test_update_rejects_bad_checksum(monkeypatch):
    import pytest as _pytest
    from bible import updater
    updater.state["asset_digest"] = "sha256:" + "00" * 32
    with _pytest.raises(RuntimeError, match="checksum"):
        updater._verify("ff" * 32)
    updater._verify("00" * 32)  # matching digest passes


def test_manual_copies_get_download_link(data_dir, monkeypatch):
    _fake_release(monkeypatch, "v9.0.0", "manual")
    app = create_app({"DATA_DIR": str(data_dir), "TESTING": True, "SECRET_KEY": "t", "DESKTOP": True})
    c = app.test_client()
    s = c.get("/api/update?force=1").json
    assert s["available"] and s["kind"] == "manual"
    tok = csrf(c)
    assert c.post("/api/update/install", json={}, headers={"X-CSRF-Token": tok}).status_code == 400


# ---------------------------------------------------------------- history notes

def test_history_button_and_sheet(client):
    html = client.get("/read/1/1").get_data(as_text=True)
    assert "data-history-open" in html and 'id="hmodal"' in html


def test_history_api_chapter_with_finds(client):
    r = client.get("/api/history/1/1").json
    assert r["reference"] == "Genesis 1"
    assert r["chapter"] and r["chapter"][0]["title"]
    finds = r["chapter"][0]["finds"]
    assert finds and all(f["name"] and f["where"] and f["why"] for f in finds)
    assert r["book"] and "Genesis" in r["book"][0]["text"]
    assert all(s["url"].startswith("https://") for n in r["chapter"] + r["book"] for s in n["sources"])
    assert "Claude" in r["credit"]


def test_history_api_book_note_only_and_404s(client):
    r = client.get("/api/history/43/3").json
    assert r["chapter"] == [] and r["book"] and "John" in r["book"][0]["text"]
    for url in ("/api/history/0/1", "/api/history/67/1", "/api/history/1/99"):
        assert client.get(url).status_code == 404


def test_history_library_covers_every_book():
    import gzip, json
    from bible import history
    with gzip.open(history.BUILTIN_FILE, "rt", encoding="utf-8") as f:
        data = json.load(f)
    assert sorted(int(b) for b in data["books"]) == list(range(1, 67))
    assert len(data["chapters"]) >= 200
    for key, n in data["chapters"].items():
        b, c = (int(x) for x in key.split(":"))
        assert 1 <= b <= 66 and c >= 1 and n["title"] and len(n["text"].split()) >= 80
        for f in n["finds"]:
            assert f["id"] in data["finds"] and f["why"]
        for s in n["sources"]:
            assert s in data["sources"]
    assert all(s["url"].startswith("https://") for s in data["sources"].values())
    # A few well-known finds are where they should be
    assert any(f["id"] == "teldan" for f in data["chapters"]["10:7"]["finds"])
    assert any(f["id"] == "mesha" for f in data["chapters"]["12:3"]["finds"])
    assert any(f["id"] == "delphi" for f in data["chapters"]["44:18"]["finds"])


def test_history_family_notes(app, client, data_dir):
    import json
    local = {"chapters": {"43:3": [{"title": "Our trip", "text": "We saw the Jordan river.",
                                   "finds": [{"name": "A pebble", "what": "From the river", "where": "Grandma's shelf", "why": "A keepsake"}],
                                   "sources": [{"title": "Family album", "url": "https://example.com/album"}, "javascript:alert(1)"]}]}}
    (data_dir / "history-local.json").write_text(json.dumps(local))
    r = client.get("/api/history/43/3").json
    assert r["chapter"][0]["label"] == "Family note" and r["chapter"][0]["title"] == "Our trip"
    assert r["chapter"][0]["finds"][0]["name"] == "A pebble"
    assert [s["url"] for s in r["chapter"][0]["sources"]] == ["https://example.com/album"]
    (data_dir / "history-local.json").write_text("{not json")
    import os, time
    os.utime(data_dir / "history-local.json", (time.time() + 5, time.time() + 5))
    assert client.get("/api/history/43/3").json["chapter"] == []


def test_devotional_page(client):
    html = client.get("/devotional?date=01-01").get_data(as_text=True)
    assert "January 1" in html and "They did eat of the fruit of the land of Canaan" in html
    assert 'id="morning"' in html and 'id="evening"' in html
    assert 'href="/read/6/5#v12"' in html and 'data-ref="6/5/12"' in html
    assert "Morning and Evening (1865), public domain" in html
    assert 'href="/devotionals"' in client.get("/read/43/3").get_data(as_text=True)  # the top menu opens the Devotionals hub
    assert 'href="/devotionals"' in html                                             # and this page links back to it


def test_devotional_leap_day_and_wrapping(client):
    from bible import devotional
    assert devotional.neighbours("12-31") == ("12-30", "01-01")
    assert devotional.neighbours("01-01") == ("12-31", "01-02")
    assert devotional.neighbours("02-28") == ("02-27", "02-29")
    assert devotional.neighbours("02-29") == ("02-28", "03-01")
    html = client.get("/devotional?date=02-29").get_data(as_text=True)
    assert "February 29" in html and "/devotional?date=03-01" in html
    html = client.get("/devotional?date=12-31").get_data(as_text=True)
    assert "The harvest is past" in html and "/devotional?date=01-01" in html
    data = devotional.readings()
    assert len(data) == 366 and all(set(v) == {"morning", "evening"} for v in data.values())


def test_devotional_bad_date_falls_back_to_today(client):
    import datetime
    from bible import devotional
    assert devotional.parse_key("13-45") == datetime.date.today().strftime("%m-%d")
    assert devotional.parse_key("2-3") == "02-03"
    assert client.get("/devotional?date=nonsense").status_code == 200


# ---------------------------------------------------------------- original words (STEPBible data)

def test_original_words_hebrew_greek_and_lexicon(client):
    html = client.get("/read/43/3").get_data(as_text=True)
    assert 'data-act="original"' in html and 'data-act="topics"' in html and 'id="smodal"' in html
    r = client.get("/api/original/43/3/16").json
    assert r["reference"] == "John 3:16" and "STEP Bible" in r["credit"]
    loved = next(w for w in r["words"] if w["strong"] == "G0025")
    assert loved["word"] == "ἠγάπησεν" and loved["lang"] == "Greek" and loved["gloss"] == "loved"
    assert loved["grammar"].startswith("Verb, Aorist, Active, Indicative, 3rd person")
    gen = client.get("/api/original/1/1/1").json["words"]
    assert gen[1]["strong"] == "H1254A" and gen[1]["lang"] == "Hebrew" and gen[1]["translit"] == "bara'"
    assert "Qal stem" in gen[1]["grammar"]
    # Psalm 23's title ("A Psalm of David") is verse 0 in Hebrew; it's shown with verse 1
    ps = client.get("/api/original/19/23/1").json["words"]
    assert ps[0]["title"] and not ps[-1]["title"]
    e = client.get("/api/lexicon/G0025").json
    assert e["lemma"] == "ἀγαπάω" and e["occurrences"] == 143 and e["verses_total"] == 110
    assert e["verses"][0]["label"] == "Matthew 5:43" and e["url"] == "/word/G0025"
    assert 'href="/read/40/5#v43" data-ref="40/5/43" data-to="43"' in e["definition"]
    page = client.get("/word/G0025").get_data(as_text=True)
    assert "ἀγαπάω" in page and "Where it" in page and "page 1 of 2" in page
    assert client.get("/word/G0025?page=2").status_code == 200
    for url in ("/api/lexicon/X1", "/word/H99999", "/api/original/99/1/1", "/api/original/43/99/1"):
        assert client.get(url).status_code == 404


def test_original_words_definition_is_sanitised():
    from bible import words
    assert str(words.definition_html('<b>love</b><br><a data-ref="43/3/16">Jn 3:16</a>')) == (
        '<b>love</b><br><a href="/read/43/3#v16" data-ref="43/3/16" data-to="16">Jn 3:16</a>')
    unsafe = str(words.definition_html('<img src=x onerror=alert(1)>hi <script>x</script>'))
    assert "<img" not in unsafe and "<script" not in unsafe and "hi" in unsafe


def test_original_words_data_files():
    import lzma
    from bible import words
    assert words.available()
    with lzma.open(os.path.join(words.HERE, "words.tsv.xz"), "rt", encoding="utf-8") as f:
        verses = sum(1 for line in f if line.split("\t", 1)[0])
    assert verses > 31000          # every KJV verse, plus Psalm titles
    total = sum(os.path.getsize(os.path.join(words.HERE, n)) for n in words.FILES)
    assert total < 6_000_000       # keep the download small


# ---------------------------------------------------------------- topics and doctrines

def test_topics_pages(client):
    html = client.get("/topics").get_data(as_text=True)
    assert "Major doctrines" in html and "/doctrine/doctrine-baptism" in html and 'href="/topics"' in html
    html = client.get("/topics?q=prayer").get_data(as_text=True)
    assert "/topics/torrey-prayer" in html and "/topics/nave-prayer" in html
    html = client.get("/topics?letter=Z&source=Torrey").get_data(as_text=True)
    assert "/topics/torrey-zeal" in html and "nave-" not in html.split("Major doctrines")[0]
    html = client.get("/topics/torrey-prayer").get_data(as_text=True)
    assert "Commanded" in html and 'data-ref="23/55/6"' in html and "/doctrine/doctrine-prayer" in html
    html = client.get("/doctrine/doctrine-baptism").get_data(as_text=True)
    assert "A study aid" in html and "infants" in html and 'data-ref="40/28/19"' in html
    for url in ("/topics/nope", "/doctrine/nope", "/api/topics/99/1/1"):
        assert client.get(url).status_code == 404


def test_topics_for_a_verse(client):
    r = client.get("/api/topics/43/3/16").json
    names = [t["name"] for t in r["topics"]]
    assert "Faith" in names and "Torrey" in r["credit"] and "Nave" in r["credit"]
    first = r["topics"][0]
    assert first["doctrines"] and first["url"].startswith("/topics/")


def test_topics_data_is_complete():
    from bible import topics
    data = topics._load()
    assert len(data["topics"]) > 5900 and len(data["doctrines"]) >= 20
    ids = set(data["by_id"])
    for d in data["doctrines"]:
        assert all(t in ids for t in d["topics"]) and d["verses"]
    assert sum(len(s["refs"]) for t in data["topics"] for s in t["subs"]) > 100_000


def test_settings_links_to_this_versions_notes(data_dir):
    from bible import __version__
    app = create_app({"DATA_DIR": str(data_dir), "TESTING": True, "SECRET_KEY": "t", "DESKTOP": True})
    html = app.test_client().get("/settings").get_data(as_text=True)
    assert f'data-notes-open="{__version__}"' in html and "What's new in this version" in html
    assert 'target="_blank"' not in html.split('id="updates"')[1].split("</section>")[0]  # stays in the app


def test_update_waits_while_release_files_upload(data_dir, monkeypatch):
    import time
    from bible import updater
    rel = {"tag_name": "v9.0.0", "html_url": "https://github.com/x/y/releases/tag/v9.0.0", "assets": []}
    monkeypatch.setattr(updater, "_fetch_json", lambda url: rel)
    monkeypatch.setattr(updater, "install_kind", lambda: "windows-installer")
    updater.state.update(checked_at=0, phase="idle", available=False, kind=None)
    app = create_app({"DATA_DIR": str(data_dir), "TESTING": True, "SECRET_KEY": "t", "DESKTOP": True})
    c = app.test_client()
    s = c.get("/api/update?force=1").json
    assert s["available"] is False  # no "Download" fallback while files are uploading
    # it looks again in about five minutes rather than six hours
    assert time.time() - updater.state["checked_at"] > updater.CHECK_EVERY - updater.RETRY_PENDING - 5
    rel["assets"] = [{"name": updater.WIN_SETUP, "browser_download_url": "https://example.invalid/s.exe",
                      "digest": "sha256:" + "cd" * 32, "size": 10}]
    s = c.get("/api/update?force=1").json
    assert s["available"] and s["kind"] == "windows-installer"


def test_release_notes_in_app(data_dir, monkeypatch):
    from bible import updater
    calls = []
    def fake(url):
        calls.append(url)
        return {"name": "NAS Bible Reader 9.1.0", "published_at": "2026-12-20T14:17:34Z", "body": "- **New** thing"}
    monkeypatch.setattr(updater, "_fetch_json", fake)
    updater._notes_cache.clear()
    app = create_app({"DATA_DIR": str(data_dir), "TESTING": True, "SECRET_KEY": "t", "DESKTOP": True})
    c = app.test_client()
    r = c.get("/api/release-notes/9.1.0").json
    assert r == {"version": "9.1.0", "title": "NAS Bible Reader 9.1.0", "date": "2026-12-20", "body": "- **New** thing"}
    c.get("/api/release-notes/v9.1.0")
    assert calls == ["https://api.github.com/repos/nfrienddeveloper/nas-bible-reader-releases/releases/tags/v9.1.0"]  # cached
    assert c.get("/api/release-notes/../../etc").status_code == 404
    assert c.get("/api/release-notes/nightly").status_code == 404
    monkeypatch.setattr(updater, "_fetch_json", lambda url: (_ for _ in ()).throw(OSError("offline")))
    r = c.get("/api/release-notes/9.2.0")
    assert r.status_code == 502 and "online" in r.json["error"]
    html = c.get("/read/43/3").get_data(as_text=True)
    assert 'id="rnmodal"' in html and "data-update-notes" in html


def test_release_notes_only_in_desktop_app(client):
    assert client.get("/api/release-notes/2.4.0").status_code == 404


def test_stylesheet_braces_balance():
    # An unclosed block silently swallows every rule after it (it happened once in 2.3.1).
    import os
    css = open(os.path.join(os.path.dirname(__file__), "..", "bible", "static", "app.css")).read()
    depth = 0
    for ch in css:
        depth += ch == "{"
        depth -= ch == "}"
        assert depth >= 0
    assert depth == 0


def test_search_finds_every_form_of_a_word():
    from bible import search, wordforms
    q = search._fts_query(["go"], "all")
    for f in ("go", "goeth", "went", "gone"):
        assert f'"{f}"' in q
    assert '"believeth"' in search._fts_query(["believe"], "all")
    assert '"forgiven"' in search._fts_query(["forgave"], "all")
    assert wordforms.related("spake") == wordforms.related("speak")
    assert search._fts_query(["love", "god"], "phrase") == '"love god"'


def test_search_needs_no_settings(client):
    html = client.get("/search?q=" + "%22only begotten%22").get_data(as_text=True)
    assert "found" in html
    from bible import search
    with client.application.test_request_context():
        assert search.search('"for god so loved"')["mode"] == "phrase"
        assert search.search("love")["mode"] == "all"


# ---------------------------------------------------------------- everyday features

def test_verse_of_the_day_list_is_complete_and_valid():
    import datetime, sqlite3
    from bible import everyday
    refs = everyday.votd_refs()
    assert len(refs) == 366 and len(set(refs)) == 366
    assert all(parse_reference(r) and parse_reference(r)["verse"] for r in refs)
    assert everyday.day_index(datetime.date(2025, 1, 1)) == 0
    assert everyday.day_index(datetime.date(2024, 2, 29)) == 59
    assert everyday.day_index(datetime.date(2025, 3, 1)) == 60      # same verse every year
    assert everyday.day_index(datetime.date(2025, 12, 31)) == 365
    assert refs[everyday.day_index(datetime.date(2025, 12, 25))] == "John 1:14"


def test_verse_of_the_day_api_and_pages(client):
    import datetime
    from bible import everyday
    i = everyday.votd_refs().index("Romans 8:28")
    d = datetime.date(2024, 1, 1) + datetime.timedelta(days=i)
    today = datetime.date.today()
    if abs((d.replace(year=today.year) - today).days) > 1:
        d = today  # the API only trusts dates within a day of the server's
    r = client.get(f"/api/votd?date={d.replace(year=today.year).isoformat()}")
    if r.status_code == 200:
        assert r.json["label"] and r.json["url"].startswith("/read/")
    with client.application.test_request_context():
        v = everyday.verse_of_day(datetime.date(2024, 1, 1) + datetime.timedelta(days=i))
        assert v["label"] == "Romans 8:28" and "work together" in v["text"] and v["url"] == "/read/45/8#v28"
    html = client.get("/read/43/3").get_data(as_text=True)
    assert "data-listen" in html and "data-share-image" in html and "everyday.js" in html


def test_streaks(client):
    import datetime
    from bible import everyday
    with client.application.test_request_context():
        client.get("/read/43/3")
    tok = csrf(client)
    today = datetime.date.today()
    r = client.post("/api/streak", json={"kind": "read", "date": today.isoformat()}, headers={"X-CSRF-Token": tok})
    assert r.json["current"] == 1 and r.json["today"]
    assert client.post("/api/streak", json={"kind": "nope"}, headers={"X-CSRF-Token": tok}).status_code == 400
    assert client.post("/api/streak", json={"kind": "read"}).status_code in (400, 403)   # CSRF
    with client.application.test_request_context():
        uid = 1
        for back in (1, 2, 5, 6, 7, 8):
            everyday.record(uid, today - datetime.timedelta(days=back), "read")
        s = everyday.streaks(uid, today)
        assert s["current"] == 3 and s["best"] == 4 and s["total"] == 7
        # not broken until a whole day is missed: tomorrow it still counts
        s = everyday.streaks(uid, today + datetime.timedelta(days=1))
        assert s["current"] == 3 and not s["today"]
        assert all(len(w) == 7 for w in s["weeks"])
    assert "days in a row" in client.get("/study").get_data(as_text=True)


def test_plan_and_devotional_count_towards_streak(client):
    from bible import plans
    tok = csrf(client)
    pid = next(iter(plans.PLANS))
    client.post(f"/plans/{pid}/start", data={"csrf_token": tok})
    client.post(f"/api/plan/{pid}/day/1", json={"done": True}, headers={"X-CSRF-Token": tok})
    assert client.get("/api/streak").json["current"] == 1
    assert client.post("/api/devotional-read", json={}, headers={"X-CSRF-Token": tok}).json["ok"]
    import sqlite3
    con = sqlite3.connect(client.application.config["DATA_DIR"] + "/study.sqlite")
    kinds = con.execute("SELECT kinds FROM reading_days").fetchone()[0]
    assert "devotional" in kinds and "plan" in kinds


def test_prayer_list(client):
    tok = csrf(client)
    page = client.post("/prayer", data={"csrf_token": tok, "title": "Healing for Grandma", "details": "Surgery Tuesday",
                                        "verses": "Jn 3:16; nonsense 9:9", "tags": "family #Health"},
                       follow_redirects=True).get_data(as_text=True)
    assert "Prayer request added" in page and "Couldn" in page and "nonsense" in page
    assert "Healing for Grandma" in page and 'data-ref="43/3/16"' in page and "#family" in page and "#health" in page
    import re
    pid = re.search(r"/prayer/(\d+)/answered", page).group(1)
    page = client.post(f"/prayer/{pid}/answered", data={"csrf_token": tok, "note": "Surgery went well"},
                       follow_redirects=True).get_data(as_text=True)
    assert "<h3>Healing for Grandma</h3>" not in page   # moved out of the active list
    page = client.get("/prayer?show=answered").get_data(as_text=True)
    assert "<h3>Healing for Grandma</h3>" in page and "Surgery went well" in page
    page = client.get("/prayer?show=answered&tag=family").get_data(as_text=True)
    assert "<h3>Healing for Grandma</h3>" in page
    page = client.get(f"/prayer?edit={pid}").get_data(as_text=True)
    assert 'value="Healing for Grandma"' in page
    client.post("/prayer", data={"csrf_token": tok, "id": pid, "title": "Healing for Gran"})
    assert "<h3>Healing for Gran</h3>" in client.get("/prayer?show=all").get_data(as_text=True)
    assert client.post(f"/prayer/{pid}/delete", data={}).status_code in (400, 403)   # CSRF
    client.post(f"/prayer/{pid}/delete", data={"csrf_token": tok})
    assert "<h3>Healing for Gran</h3>" not in client.get("/prayer?show=all").get_data(as_text=True)
    assert client.post("/prayer/99999/delete", data={"csrf_token": tok}).status_code == 404
    assert "Prayer" in client.get("/study").get_data(as_text=True)


def test_prayer_list_is_per_profile(client):
    tok = csrf(client)
    client.post("/prayer", data={"csrf_token": tok, "title": "Private request"})
    import re
    pid = re.search(r"/prayer/(\d+)/answered", client.get("/prayer").get_data(as_text=True)).group(1)
    from bible import db as dbm
    import sqlite3
    con = sqlite3.connect(client.application.config["DATA_DIR"] + "/study.sqlite")
    con.execute("INSERT INTO users (name) VALUES ('Second')")
    other = con.execute("SELECT id FROM users WHERE name='Second'").fetchone()[0]
    con.commit()
    with client.session_transaction() as s:
        s["uid"] = other
    assert "Private request" not in client.get("/prayer?show=all").get_data(as_text=True)
    assert client.get(f"/prayer?edit={pid}").status_code == 404
    assert client.post(f"/prayer/{pid}/delete", data={"csrf_token": tok}).status_code == 404


def test_save_image_only_in_desktop_app(client, data_dir, monkeypatch, tmp_path):
    tok = csrf(client)
    assert client.post("/api/save-image", json={"png": "x"}, headers={"X-CSRF-Token": tok}).status_code == 404
    app = create_app({"DATA_DIR": str(data_dir), "TESTING": True, "SECRET_KEY": "t", "DESKTOP": True})
    c = app.test_client()
    tok = csrf(c)
    monkeypatch.setenv("HOME", str(tmp_path))
    monkeypatch.setenv("USERPROFILE", str(tmp_path))
    import base64
    png = "data:image/png;base64," + base64.b64encode(b"\x89PNG\r\n\x1a\n" + b"0" * 20).decode()
    r = c.post("/api/save-image", json={"png": png, "name": "John 3:16/../x"}, headers={"X-CSRF-Token": tok})
    assert r.status_code == 200 and r.json["name"] == "John 316x.png"
    assert (tmp_path / "Downloads" / "John 316x.png").exists()
    r2 = c.post("/api/save-image", json={"png": png, "name": "John 3:16/../x"}, headers={"X-CSRF-Token": tok})
    assert r2.json["name"] == "John 316x (2).png"
    bad = "data:image/png;base64," + base64.b64encode(b"not a png").decode()
    assert c.post("/api/save-image", json={"png": bad}, headers={"X-CSRF-Token": tok}).status_code == 400


def test_no_flowing_column_layouts_with_spanning_cards():
    # CSS multi-column with column-span made Settings cards overlap in the Mac app (2.7.0).
    import os, re
    css = open(os.path.join(os.path.dirname(__file__), "..", "bible", "static", "app.css")).read()
    assert "column-span" not in css


def test_update_check_explains_github_rate_limit(data_dir, monkeypatch):
    import time
    from bible import updater
    calls = []
    def limited(url):
        calls.append(url)
        raise updater.RateLimited(time.time() + 1800)
    monkeypatch.setattr(updater, "_fetch_json", limited)
    monkeypatch.setattr(updater, "_blocked_until", [0.0])
    updater.state.update(checked_at=0, phase="idle", error=None)
    app = create_app({"DATA_DIR": str(data_dir), "TESTING": True, "SECRET_KEY": "t", "DESKTOP": True})
    c = app.test_client()
    s = c.get("/api/update?force=1").json
    assert "pausing update checks" in s["error"] and "try again after" in s["error"]
    c.get("/api/update?force=1")
    assert len(calls) == 1  # doesn't keep asking while GitHub says wait
    assert c.get("/api/release-notes/9.9.9").status_code == 503


def test_update_check_reuses_notes_from_latest(data_dir, monkeypatch):
    from bible import updater
    rel = {"tag_name": "v9.1.0", "name": "NAS Bible Reader 9.1.0", "body": "- new", "published_at": "2026-12-20T00:00:00Z",
           "html_url": "https://x", "assets": []}
    calls = []
    monkeypatch.setattr(updater, "_fetch_json", lambda url: calls.append(url) or rel)
    monkeypatch.setattr(updater, "_blocked_until", [0.0])
    updater._notes_cache.clear()
    updater.state.update(checked_at=0, phase="idle")
    updater.check("1.0.0", force=True)
    assert updater.release_notes("9.1.0")["body"] == "- new" and len(calls) == 1


def test_listen_uses_recorded_voice_for_kjv(client):
    """Read-aloud plays the recorded KJV voice from the ministry's audio site; the security policy allows exactly that host."""
    resp = client.get("/read/1/1")
    csp = resp.headers["Content-Security-Policy"]
    assert "media-src 'self' https://nas-bible-audio.pages.dev" in csp
    assert "connect-src 'self' https://nas-bible-audio.pages.dev" in csp
    js = client.get("/static/everyday.js").get_data(as_text=True)
    assert "https://nas-bible-audio.pages.dev" in js and "Natural voice (George)" in js
    assert 'data-code="kjv"' in resp.get_data(as_text=True)


# ---------------------------------------------------------------- accounts and sync

class FakeCloud:
    """Stands in for Supabase sign-in and the API's /v1/sync, with the same newest-wins rule."""
    def __init__(self):
        self.records, self.seq, self.calls = {}, 0, []

    def __call__(self, method, url, body=None, headers=None):
        self.calls.append(url)
        if "/auth/v1/token" in url and "password" in url:
            if body["password"] != "right-password":
                return 400, {"error_description": "Invalid login credentials"}
            return 200, {"access_token": "tok", "refresh_token": "ref", "expires_in": 3600, "user": {"email": body["email"]}}
        if "/auth/v1/logout" in url:
            return 204, {}
        if url.endswith("/v1/sync"):
            for coll, rows in (body.get("changes") or {}).items():
                for r in rows:
                    cur = self.records.get((coll, r["id"]))
                    if not cur or r["updated_at"] > cur[1]["updated_at"]:
                        self.seq += 1
                        self.records[(coll, r["id"])] = (self.seq, r)
            out = {}
            for (coll, _), (seq, r) in sorted(self.records.items(), key=lambda x: x[1][0]):
                if seq > body["since"]:
                    out.setdefault(coll, []).append(r)
            return 200, {"cursor": self.seq, "changes": out, "more": False}
        raise AssertionError("unexpected call " + url)


@pytest.fixture
def cloudfake(monkeypatch):
    from bible import cloud
    fake = FakeCloud()
    monkeypatch.setattr(cloud, "_http", fake)
    return fake


def test_first_run_asks_to_sign_in_and_can_be_skipped(data_dir):
    app = create_app({"DATA_DIR": str(data_dir), "TESTING": True, "SECRET_KEY": "test", "CLOUD_PROMPT": True})
    c = app.test_client()
    r = c.get("/read/43/3")
    assert r.status_code == 302 and "/account?first=1" in r.headers["Location"]
    page = c.get(r.headers["Location"]).get_data(as_text=True)
    assert "Welcome! Sign in" in page and "Not now" in page and "Create an account" in page
    tok = re.search(r'name="csrf_token" value="([^"]+)"', page).group(1)
    r = c.post("/account/skip", data={"csrf_token": tok, "next": "/read/43/3"})
    assert r.headers["Location"].endswith("/read/43/3")
    assert c.get("/read/43/3").status_code == 200          # asked once, not again
    assert "Sign in" in c.get("/read/43/3").get_data(as_text=True)   # the header button stays


def test_sign_in_and_two_way_sync(client, cloudfake):
    from bible import cloud
    tok = csrf(client)
    post_json(client, "/api/bookmark", {"book": 43, "chapter": 3, "verse": 16}, tok)
    r = client.post("/account/sign-in", data={"csrf_token": tok, "email": "me@example.org", "password": "wrong"})
    assert "/account" in r.headers["Location"]
    assert "match. Check them" in client.get("/account").get_data(as_text=True)
    r = client.post("/account/sign-in", data={"csrf_token": tok, "email": "me@example.org", "password": "right-password"})
    assert r.status_code == 302
    assert ("bookmarks", "bm-43-3-16") in cloudfake.records       # this computer's bookmark went up
    page = client.get("/account").get_data(as_text=True)
    assert "Signed in as <strong>me@example.org</strong>" in page

    # Another device adds a note and removes the bookmark; this computer picks both up.
    later = cloud._now()   # changed on the phone just now
    cloudfake.seq += 1
    cloudfake.records[("notes", "nt-43-3-17")] = (cloudfake.seq, {"id": "nt-43-3-17", "updated_at": later, "deleted": False,
                                                               "book_id": 43, "chapter": 3, "verse": 17, "note": "From my phone", "tags": ["love"]})
    cloudfake.seq += 1
    cloudfake.records[("bookmarks", "bm-43-3-16")] = (cloudfake.seq, {"id": "bm-43-3-16", "updated_at": later, "deleted": True})
    uid = cloud._connect().execute("SELECT user_id FROM cloud_accounts").fetchone()[0]
    assert cloud.sync(uid) == "Synced."
    con = cloud._connect()
    assert con.execute("SELECT note FROM notes WHERE verse=17").fetchone()[0] == "From my phone"
    assert con.execute("SELECT count(*) FROM bookmarks").fetchone()[0] == 0

    # Nothing changed here, so the next sync sends nothing back.
    before = dict(cloudfake.records)
    assert cloud.sync(uid) == "Synced."
    assert cloudfake.records == before

    # A local edit and a local delete both go up.
    post_json(client, "/api/note", {"book": 43, "chapter": 3, "verse": 17, "note": "Edited here", "tags": "love"}, tok)
    assert cloud.sync(uid) == "Synced."
    assert cloudfake.records[("notes", "nt-43-3-17")][1]["note"] == "Edited here"
    post_json(client, "/api/note", {"book": 43, "chapter": 3, "verse": 17, "note": "", "tags": ""}, tok)
    cloud.sync(uid)
    assert cloudfake.records[("notes", "nt-43-3-17")][1]["deleted"] is True

    r = client.post("/account/sign-out", data={"csrf_token": tok})
    assert cloud._connect().execute("SELECT count(*) FROM cloud_accounts").fetchone()[0] == 0


def test_sync_offline_keeps_changes_for_later(client, cloudfake, monkeypatch):
    from bible import cloud
    tok = csrf(client)
    client.post("/account/sign-in", data={"csrf_token": tok, "email": "me@example.org", "password": "right-password"})
    uid = cloud._connect().execute("SELECT user_id FROM cloud_accounts").fetchone()[0]
    post_json(client, "/api/bookmark", {"book": 1, "chapter": 1, "verse": 1}, tok)

    def offline(*a, **k):
        raise cloud.Offline("no network")
    monkeypatch.setattr(cloud, "_http", offline)
    assert cloud.sync(uid).startswith("Offline")
    monkeypatch.setattr(cloud, "_http", cloudfake)
    assert cloud.sync(uid) == "Synced."
    assert ("bookmarks", "bm-1-1-1") in cloudfake.records


def test_sync_calls_use_the_bundled_certificates(monkeypatch):
    """Frozen apps have no system CA store; every sync request must pass the certifi-based context."""
    from bible import cloud, updater
    seen = {}

    class Resp:
        status = 200
        def __enter__(self): return self
        def __exit__(self, *a): return False
        def read(self): return b'{"ok": true}'

    def fake_urlopen(req, timeout=None, context=None):
        seen["context"] = context
        return Resp()
    monkeypatch.setattr(cloud.urllib.request, "urlopen", fake_urlopen)
    sentinel = object()
    monkeypatch.setattr(updater, "_ssl_context", lambda: sentinel)
    assert cloud._http("GET", "https://example.org") == (200, {"ok": True})
    assert seen["context"] is sentinel


def test_share_image_backgrounds_and_no_double_tap_zoom(client):
    js = client.get("/static/backgrounds.js").get_data(as_text=True)
    assert "NBRBackgrounds" in js and "picker" in js and "randomIndex" in js
    html = client.get("/read/43/3").get_data(as_text=True)
    assert html.index("backgrounds.js") < html.index("everyday.js")
    assert "maximum-scale=1" in html
    assert "touch-action: manipulation" in client.get("/static/app.css").get_data(as_text=True)


def test_study_tools_need_an_account_but_reading_does_not(data_dir, cloudfake):
    app = create_app({"DATA_DIR": str(data_dir), "TESTING": True, "SECRET_KEY": "test", "REQUIRE_ACCOUNT": True})
    c = app.test_client()
    html = c.get("/read/43/3").get_data(as_text=True)
    assert "For God so loved the world" in html                  # reading is open
    assert 'href="/study"' not in html and 'href="/plans"' not in html   # menu hides account-only pages
    assert "create a free account" in html and 'data-act="bookmark"' not in html
    for path in ("/study", "/plans", "/prayer"):
        r = c.get(path)
        assert r.status_code == 302 and "/account?mode=up" in r.headers["Location"], path
    tok = csrf(c)
    r = post_json(c, "/api/bookmark", {"book": 43, "chapter": 3, "verse": 16}, tok)
    assert r.status_code == 403 and r.get_json()["error"] == "account_required"
    assert c.get("/search?q=love").status_code == 200 and c.get("/devotional").status_code == 302   # devotionals need an account
    assert c.get("/export/json").status_code == 302
    # After signing in, everything opens up.
    c.post("/account/sign-in", data={"csrf_token": tok, "email": "me@example.org", "password": "right-password"})
    html = c.get("/read/43/3").get_data(as_text=True)
    assert 'href="/study"' in html and 'data-act="bookmark"' in html
    assert c.get("/study").status_code == 200
    assert post_json(c, "/api/bookmark", {"book": 43, "chapter": 3, "verse": 16}, tok).status_code == 200


def test_reader_bar_more_menu_and_overview_video(client):
    html = client.get("/read/43/3").get_data(as_text=True)
    assert 'id="more-menu"' in html and "Compare with" in html
    assert "youtube-nocookie.com" not in html                       # the player is only built when asked for
    assert "data-overview=" in html and "RUfh_wOsauk" in html      # John overview, part 2
    csp = client.get("/read/43/3").headers["Content-Security-Policy"]
    assert "frame-src https://www.youtube-nocookie.com" in csp
    js = client.get("/static/everyday.js").get_data(as_text=True)
    assert "BibleProject is the author" not in js                   # credit comes from the data file
    assert "tts-gear" in js
    assert "MutationObserver" in client.get("/static/prefs.js").get_data(as_text=True)


# ---------------------------------------------------------------- archaeology and community

def test_finds_data_ties_every_find_to_verses():
    from bible import history
    finds = history.finds()
    assert len(finds) >= 140 and all(f.get("verses") for f in finds)
    kh = [f for f in finds if f["name"].startswith("Ketef Hinnom")][0]
    assert (kh["book"], kh["chapter"], kh["verses"][0]) == (4, 6, 24)


def test_reader_shows_chapter_chips_and_find_markers(client, monkeypatch):
    from bible import history
    fake = [{"book": 43, "chapter": 3, "name": "Test pool", "what": "A pool.", "where": "Jerusalem", "why": "It matters.", "verses": [16, 17]}]
    monkeypatch.setitem(history._cache, "finds-list", fake)
    html = client.get("/read/43/3").get_data(as_text=True)
    assert 'class="ch-extras"' in html and "Watch: John overview" in html
    assert "1 archaeological find<" in html
    v16 = html[html.index('id="v16"'):html.index('id="v17"')]
    assert 'class="find-mark"' in v16 and "Test pool" in v16
    assert "find-mark" not in html[html.index('id="v17"'):html.index('class="pager"')]   # only on the first verse
    js = client.get("/static/everyday.js").get_data(as_text=True)
    assert "[data-find]" in js and "All archaeology" in js


def test_archaeology_page_searches_and_filters(client):
    html = client.get("/finds").get_data(as_text=True)
    assert "Archaeology" in html and "Ketef Hinnom" in html and "Pilate stone" in html
    ot = client.get("/finds?part=ot").get_data(as_text=True)
    assert "Ketef Hinnom" in ot and "Pilate stone" not in ot
    hit = client.get("/finds?q=hinnom").get_data(as_text=True)
    assert "Ketef Hinnom" in hit and "Pilate stone" not in hit and "/read/4/6#v24" in hit
    assert "No finds match" in client.get("/finds?q=zzzznothing").get_data(as_text=True)
    assert 'href="/finds"' in client.get("/topics").get_data(as_text=True)
    css = client.get("/static/app.css").get_data(as_text=True)
    assert ".ch-extras" in css and ".find-mark" in css and ".finds-grid" in css


def test_community_needs_an_account_and_passes_calls_through(data_dir, cloudfake):
    from bible import cloud
    seen = []
    base = cloudfake.__call__

    def fake(method, url, body=None, headers=None):
        if "/v1/profile" in url or "/v1/feed" in url or "/v1/posts" in url:
            seen.append((method, url, body, (headers or {}).get("Authorization")))
            if url.endswith("/v1/posts/5/react"):
                return 400, {"error": {"message": "Post not found.", "code": "not_found"}}
            return 200, {"profile": {"name": "Nathan", "handle": "nathan"}, "posts": [], "next": None}
        return base(method, url, body, headers)
    cloud._http = fake   # restored by the cloudfake fixture's monkeypatch
    app = create_app({"DATA_DIR": str(data_dir), "TESTING": True, "SECRET_KEY": "test", "REQUIRE_ACCOUNT": True})
    c = app.test_client()
    # The Bible | Community switch is always at the top; signed out, Community leads to sign-in.
    assert 'data-mode="community" href="/community"' in c.get("/read/43/3").get_data(as_text=True)
    r = c.get("/community")
    assert r.status_code == 302 and "/account?mode=up" in r.headers["Location"]
    tok = csrf(c)
    assert c.get("/api/community/feed?scope=friends").status_code == 403
    c.post("/account/sign-in", data={"csrf_token": tok, "email": "me@example.org", "password": "right-password"})
    assert 'href="/community"' in c.get("/read/43/3").get_data(as_text=True)
    page = c.get("/community").get_data(as_text=True)
    assert 'id="view" data-community' in page and "cm/boot.js" in page and "cm/community.css" in page
    d = c.get("/api/community/feed?scope=friends").get_json()
    assert d["profile"]["handle"] == "nathan"
    assert seen[-1][1].endswith("/v1/feed?scope=friends") and seen[-1][3] == "Bearer tok"
    r = post_json(c, "/api/community/posts", {"kind": "text", "body": "Hello", "visibility": "friends"}, tok)
    assert r.status_code == 200 and seen[-1][0] == "POST" and seen[-1][2]["body"] == "Hello"
    r = post_json(c, "/api/community/posts/5/react", {"kind": "amen", "on": True}, tok)
    assert r.status_code == 400 and r.get_json()["error"] == "Post not found."
    assert c.get("/api/community/../sync").status_code == 404
    assert c.get("/api/community/sync").status_code == 404           # only community calls pass through
    r = c.post("/api/community/posts", json={"kind": "text"})        # no CSRF token
    assert r.status_code in (400, 403)


def test_tab_title_says_the_holy_bible(client):
    import re
    home = client.get("/", follow_redirects=True).get_data(as_text=True)
    assert re.search(r"<title>(.*?)</title>", home).group(1).endswith("Gather Bible")
    assert "NAS Bible Reader" not in re.search(r"<title>(.*?)</title>", home).group(1)
    finds = client.get("/finds").get_data(as_text=True)
    assert "<title>Archaeology · Gather Bible</title>" in finds or "· Gather Bible</title>" in finds


def test_expired_sign_in_goes_back_to_sign_in(client, app, monkeypatch):
    from bible import cloud
    client.get("/", follow_redirects=True)
    with app.app_context():
        from bible import db
        uid = db.study().execute("SELECT id FROM users ORDER BY id LIMIT 1").fetchone()
    assert uid is not None
    uid = uid[0]
    con = None
    with app.app_context():
        con = cloud._connect()
        con.execute("INSERT OR REPLACE INTO cloud_accounts (user_id, email, access_token, refresh_token, expires_at) VALUES (?,?,?,?,?)",
                    (uid, "e@x.com", "old", "r", 1))
        con.commit()

        def refused(*a, **k):
            raise cloud.CloudError("Invalid Refresh Token")
        monkeypatch.setattr(cloud, "_auth", refused)
        assert cloud._token(con, uid) is None
        assert cloud.account(uid, con) is None
        assert cloud.expired(uid)
        con.close()
    r = client.get("/read/43/3")
    assert r.status_code == 302 and "/account?expired=1" in r.headers["Location"]
    page = client.get(r.headers["Location"]).get_data(as_text=True)
    assert "Your sign-in expired" in page
    assert client.get("/api/account/expired").get_json() == {"expired": True}


def test_offline_refresh_keeps_you_signed_in(client, app, monkeypatch):
    from bible import cloud
    client.get("/", follow_redirects=True)
    with app.app_context():
        from bible import db
        uid = db.study().execute("SELECT id FROM users ORDER BY id LIMIT 1").fetchone()[0]
        con = cloud._connect()
        con.execute("INSERT OR REPLACE INTO cloud_accounts (user_id, email, access_token, refresh_token, expires_at) VALUES (?,?,?,?,?)",
                    (uid, "e@x.com", "old", "r", 1))
        con.commit()

        def offline(*a, **k):
            raise cloud.Offline("no internet")
        monkeypatch.setattr(cloud, "_auth", offline)
        assert cloud._token(con, uid) is None
        assert cloud.account(uid, con) is not None
        assert not cloud.expired(uid)
        con.close()
def test_chapter_chips_also_in_study_column(client):
    html = client.get("/read/43/3").get_data(as_text=True)
    assert 'class="sp-extras"' in html
    assert html.count("Watch: John overview") >= 2   # under the title and in the Study column


def test_bible_community_switch_in_header(client):
    page = client.get("/read/43/3", follow_redirects=True).get_data(as_text=True)
    assert 'class="modes modes-3"' in page and 'data-mode="bible"' in page and 'data-mode="lamp"' in page and 'data-mode="community"' in page
    assert 'class="goto"' not in page   # the header search box is gone; Search is in the menu
    assert 'aria-selected="true"' in page.split('data-mode="bible"')[1].split(">")[0] or 'data-on="bible"' in page


def test_lamp_page_runs_the_websites_lamp(client):
    page = client.get("/lamp", follow_redirects=True).get_data(as_text=True)
    assert 'data-lamp="home"' in page and 'id="devo-progress"' in page and 'data-on="lamp"' in page
    assert 'data-lamp="circle"' in client.get("/lamp/circle", follow_redirects=True).get_data(as_text=True)
    assert 'data-id="7"' in client.get("/lamp/ask/7", follow_redirects=True).get_data(as_text=True)
    idx = client.get("/api/lamp-data/index").get_json()
    assert "the-turn" in idx["devotionals"] and idx["meta"]["the-turn"]["days"] == 31
    t = client.get("/api/lamp-data/devotional/the-turn").get_json()
    assert len(t["days"]) == 31
    ch = client.get("/api/lamp-data/chapter/kjv/43/3").get_json()
    assert isinstance(ch, list) and all(len(r) == 2 for r in ch)
    assert client.get("/api/lamp-data/devotional/../x").status_code == 404
    img = client.get("/img/evening.webp")
    assert img.status_code == 200 and img.mimetype == "image/webp"
    assert client.get("/img/../app.py").status_code == 404


# ---------------------------------------------------------------- devotionals: The Turn

def test_the_turn_data_has_31_days():
    with open(os.path.join(ROOT, "bible", "data", "devotionals", "the-turn.json"), encoding="utf-8") as f:
        t = json.load(f)
    assert t["id"] == "the-turn" and len(t["days"]) == 31
    for i, d in enumerate(t["days"], 1):
        assert d["day"] == i and d["chapter"] == i
        for k in ("title", "theme", "question", "turn", "todo", "prayer"):
            assert d[k].strip(), (i, k)
        assert d["keyVerse"]["ref"].startswith(f"Proverbs {i}:") and d["keyVerse"]["text"] and d["jesus"]["text"]
        assert len(d["reflection"]) >= 3
    assert t["introduction"]["paragraphs"] and t["closing"]["paragraphs"] and len(t["why"]["pillars"]) == 5


@pytest.fixture
def turn_dir(tmp_path):
    verses = VERSES + [(20, 3, 5, "Trust in the LORD with all thine heart; and lean not unto thine own understanding."),
                       (20, 3, 6, "In all thy ways acknowledge him, and he shall direct thy paths.")]
    make_bible(tmp_path / "kjv.sqlite", verses)
    return tmp_path


def test_devotionals_need_an_account(turn_dir, cloudfake):
    from bible import cloud
    app = create_app({"DATA_DIR": str(turn_dir), "TESTING": True, "SECRET_KEY": "test", "REQUIRE_ACCOUNT": True})
    c = app.test_client()
    for path in ("/devotionals", "/devotional", "/devotionals/the-turn", "/devotionals/the-turn/begin",
                 "/devotionals/the-turn/day/3?step=2"):
        r = c.get(path)
        assert r.status_code == 302 and "need=Devotionals" in r.headers["Location"], path
    gate = html.unescape(c.get(c.get("/devotionals").headers["Location"]).get_data(as_text=True))
    assert "Devotionals are part of a free account" in gate
    assert 'href="/devotionals"' not in gate                             # no Devotional tab while signed out
    assert ">Settings</span>" in gate                                    # not the profile's name
    tok = re.search(r'name="csrf_token" value="([^"]+)"', gate).group(1)
    c.post("/account/sign-in", data={"csrf_token": tok, "email": "me@example.org", "password": "right-password"})
    hub = c.get("/devotionals").get_data(as_text=True)
    assert "The Turn" in hub and "Spurgeon’s Morning and Evening" in hub and 'href="/devotionals"' in hub
    assert c.get("/devotional").status_code == 200                       # Spurgeon keeps its address
    over = c.get("/devotionals/the-turn").get_data(as_text=True)
    assert over.count('href="/devotionals/the-turn/day/') >= 31 and "Wisdom calls" in over
    assert "A hard place to start" in c.get("/devotionals/the-turn/begin").get_data(as_text=True)
    assert "Turn, and build" in c.get("/devotionals/the-turn/end").get_data(as_text=True)
    day = c.get("/devotionals/the-turn/day/3?step=2").get_data(as_text=True)
    assert "Lean Not" in day and "lean not unto thine own understanding" in day and "The words of Jesus" in day
    assert "Proverbs 3:5" in day and 'aria-current="step"' in day
    assert c.get("/devotionals/the-turn/day/32").status_code == 404

    # Signed in: what you write and finishing the day are kept, and count for the streak.
    r = c.post("/devotionals/the-turn/day/3", data={"csrf_token": tok, "step": "4", "journal": "Lord, teach me."})
    assert r.headers["Location"].endswith("/devotionals/the-turn/day/3?step=4")
    assert "Lord, teach me." in c.get("/devotionals/the-turn/day/3?step=4").get_data(as_text=True)
    c.post("/devotionals/the-turn/day/3", data={"csrf_token": tok, "step": "5", "did_form": "1", "did": "1", "turn_note": "Trust Him"})
    c.post("/devotionals/the-turn/day/3", data={"csrf_token": tok, "step": "6", "done": "1"})
    assert "1 of 31 days complete" in c.get("/devotionals/the-turn").get_data(as_text=True)
    hub2 = c.get("/devotionals").get_data(as_text=True)
    assert ">Continue</h2>" in hub2 and ">Day 1</a>" in hub2        # in progress, so it's first, under Continue
    # Leave it: kept, but no longer under Continue; a reminder link still goes to the next day.
    c.post("/devotionals/the-turn/leave", data={"csrf_token": tok})
    assert ">Continue</h2>" not in c.get("/devotionals").get_data(as_text=True)
    over2 = c.get("/devotionals/the-turn").get_data(as_text=True)
    assert "You left this one" in over2 and "1 of 31 days complete" in over2
    r = c.get("/devotionals/the-turn?continue=1")
    assert r.status_code == 302 and r.headers["Location"].endswith("/devotionals/the-turn/day/1")
    c.post("/devotionals/the-turn/day/3", data={"csrf_token": tok, "step": "6"})     # doing a day picks it back up
    assert ">Continue</h2>" in c.get("/devotionals").get_data(as_text=True)
    con = cloud._connect()
    uid = con.execute("SELECT user_id FROM cloud_accounts").fetchone()[0]
    row = con.execute("SELECT * FROM devotional_days WHERE user_id=?", (uid,)).fetchone()
    assert (row["day"], row["done"], row["did"], row["step"], row["journal"], row["turn_note"]) == (3, 1, 1, 6, "Lord, teach me.", "Trust Him")
    assert "devotional" in con.execute("SELECT kinds FROM reading_days WHERE user_id=?", (uid,)).fetchone()[0]

    # It syncs with the website under the same id, both ways.
    assert cloud.sync(uid) == "Synced."
    sent = cloudfake.records[("devotionals", "dv-the-turn-3")][1]
    assert sent["done"] is True and sent["journal"] == "Lord, teach me." and sent["devotional"] == "the-turn"
    cloudfake.seq += 1
    cloudfake.records[("devotionals", "dv-the-turn-4")] = (cloudfake.seq, {
        "id": "dv-the-turn-4", "updated_at": cloud._now(), "deleted": False, "devotional": "the-turn", "day": 4,
        "done": True, "did": False, "step": 6, "journal": "From the website", "turn_note": ""})
    assert cloud.sync(uid) == "Synced."
    assert cloud._connect().execute("SELECT journal FROM devotional_days WHERE day=4").fetchone()[0] == "From the website"
    assert "2 of 31 days complete" in c.get("/devotionals/the-turn").get_data(as_text=True)


def test_sharing_the_turn_and_day_1_narration(turn_dir, cloudfake):
    import html
    app = create_app({"DATA_DIR": str(turn_dir), "TESTING": True, "SECRET_KEY": "test", "REQUIRE_ACCOUNT": True})
    c = app.test_client()
    site = "https://gatherbible.app/devotionals/the-turn"
    assert c.get("/devotionals").status_code == 302                       # signed out: sign in first
    gate = c.get(c.get("/devotionals").headers["Location"]).get_data(as_text=True)
    tok = re.search(r'name="csrf_token" value="([^"]+)"', gate).group(1)
    c.post("/account/sign-in", data={"csrf_token": tok, "email": "me@example.org", "password": "right-password"})
    # One Share button with a menu (share sheet, Post to Community, Copy link), on the hub, the overview and each day.
    hub = c.get("/devotionals").get_data(as_text=True)
    assert 'data-share-toggle' in hub and f'data-url="{site}"' in hub and 'data-share-act="post"' in hub
    assert "Post to friends" not in hub and hub.count("data-share-toggle") >= 3          # a Share button on every card
    assert 'aria-haspopup="menu"' in hub and 'role="menu"' in hub
    over = c.get("/devotionals/the-turn").get_data(as_text=True)
    assert "Share this devotional" in over and "Share my progress" not in over and "devoshare.js" in over and 'data-share-act="copy"' in over
    day3 = c.get("/devotionals/the-turn/day/3").get_data(as_text=True)
    assert "Share this day" in day3 and f'data-url="{site}/day/3"' in day3
    assert "Listen to today" in day3 and "day-03.mp3" in day3          # every day has its narration
    assert "in the reader</a></div>" not in c.get("/devotionals/the-turn/day/3?step=2").get_data(as_text=True)
    # Day 1 has Nathan's narration, served from this app.
    day1 = html.unescape(c.get("/devotionals/the-turn/day/1").get_data(as_text=True))
    assert "Listen to today’s devotional" in day1 and 'src="/static/audio/devotionals/the-turn/day-01.mp3"' in day1
    assert 'preload="none"' in day1 and "introduction to The Turn" in day1
    r = c.get("/static/audio/devotionals/the-turn/day-01.mp3")
    assert r.status_code == 200 and r.content_length > 1_000_000
    r.close()
    # After finishing a day: Post to friends, and Share my progress.
    tok = re.search(r'name="csrf-token" content="([^"]+)"', day3).group(1)
    c.post("/devotionals/the-turn/day/3", data={"csrf_token": tok, "step": "6", "done": "1"})
    done = html.unescape(c.get("/devotionals/the-turn/day/3?step=6").get_data(as_text=True))
    assert 'data-share-act="post"' in done and "I just finished Day 3 of 31 in The Turn" in done
    over = html.unescape(c.get("/devotionals/the-turn").get_data(as_text=True))
    assert "Share my progress" in over and "I’ve finished 1 of 31 days of The Turn" in over


def test_day_1_text_matches_the_narration():
    with open(os.path.join(ROOT, "bible", "data", "devotionals", "the-turn.json"), encoding="utf-8") as f:
        t = json.load(f)
    d1 = t["days"][0]
    text = " ".join(d1["reflection"])
    assert d1["audio"] == "/audio/devotionals/the-turn/day-01.mp3"
    assert os.path.getsize(os.path.join(ROOT, "bible", "static", d1["audio"].lstrip("/"))) > 1_000_000
    assert "So you’re never too far behind to start." in text and "“eat of the fruit of their own way.”" in text
    for i, d in enumerate(t["days"], 1):
        assert d["audio"] == "/audio/devotionals/the-turn/day-%02d.mp3" % i
        assert os.path.getsize(os.path.join(ROOT, "bible", "static", d["audio"].lstrip("/"))) > 500_000


def test_verse_tools_are_a_compact_icon_bar(client):
    page = client.get("/read/43/3", follow_redirects=True).get_data(as_text=True)
    assert 'class="ab-tools"' in page and 'class="ab-tool"' in page
    assert "create a free account</a>" not in page.split('id="actionbar"')[1].split("</div>")[0]
    assert 'data-act="copy"' in page and 'data-share-image' in page and 'data-act="link"' in page


# ---------------------------------------------------------------- sign in with Google (desktop)

def test_google_sign_in_opens_the_browser_and_comes_back(app, client, cloudfake):
    import base64, hashlib, urllib.parse
    from bible import cloud
    page = client.get("/account").get_data(as_text=True)
    assert "Continue with Google" in page and "/account/google" in page
    assert "Sign up with Google" in client.get("/account?mode=up").get_data(as_text=True)

    wait = client.get("/account/google?next=/read/43/3").get_data(as_text=True)
    assert "Open Google in my browser" in wait and 'target="_blank"' in wait and "google-signin.js" in wait
    url = html.unescape(re.search(r'id="google-open" href="([^"]+)"', wait).group(1))
    assert url.startswith(cloud.SUPABASE_URL + "/auth/v1/authorize?")
    q = urllib.parse.parse_qs(urllib.parse.urlsplit(url).query)
    assert q["provider"] == ["google"] and q["code_challenge_method"] == ["s256"]
    back = q["redirect_to"][0]
    assert back.startswith("http://127.0.0.1") and "/account/google/done/" in back
    state = back.rsplit("/", 1)[1]
    status_url = f"/account/google/status/{state}"
    assert client.get(status_url).get_json() == {"ok": True, "done": False, "error": "", "next": "/read/43/3"}

    seen = {}
    def fake(method, u, body=None, headers=None):
        if "grant_type=pkce" in u:
            seen.update(body)
            return 200, {"access_token": "gtok", "refresh_token": "gref", "expires_in": 3600,
                         "user": {"email": "nathan@example.org"}}
        return cloudfake(method, u, body, headers)
    cloud._http = fake

    browser = app.test_client()                       # the computer's browser: no profile sign-in
    r = browser.get(f"/account/google/done/{state}?code=one-time-code")
    assert r.status_code == 200 and "You're signed in" in html.unescape(r.get_data(as_text=True))
    challenge = base64.urlsafe_b64encode(hashlib.sha256(seen["code_verifier"].encode()).digest()).rstrip(b"=").decode()
    assert seen["auth_code"] == "one-time-code" and challenge == q["code_challenge"][0]
    assert browser.get(f"/account/google/done/{state}?code=again").status_code == 400   # one use only

    s = client.get(status_url).get_json()
    assert s["done"] and not s["error"] and s["next"] == "/read/43/3"
    assert client.get(status_url).get_json().get("gone")                              # forgotten once read
    assert "Signed in as <strong>nathan@example.org</strong>" in client.get("/account").get_data(as_text=True)


def test_google_sign_in_errors_and_other_devices(app, client, cloudfake):
    import urllib.parse
    wait = client.get("/account/google").get_data(as_text=True)
    url = html.unescape(re.search(r'id="google-open" href="([^"]+)"', wait).group(1))
    state = urllib.parse.parse_qs(urllib.parse.urlsplit(url).query)["redirect_to"][0].rsplit("/", 1)[1]
    r = app.test_client().get(f"/account/google/done/{state}?error=access_denied&error_description=You+cancelled")
    assert r.status_code == 400 and "You cancelled" in r.get_data(as_text=True)
    s = client.get(f"/account/google/status/{state}").get_json()
    assert s["done"] and "You cancelled" in s["error"]
    assert app.test_client().get("/account/google/done/made-up").status_code == 400
    # Opened from another device on the network, Google can't come back here, so it isn't offered.
    lan = app.test_client()
    page = lan.get("/account", base_url="http://192.168.1.20:5001").get_data(as_text=True)
    assert "Continue with Google" not in page
    assert lan.get("/account/google", base_url="http://192.168.1.20:5001").status_code == 302


def test_signed_out_menu_and_community_tab(data_dir, cloudfake):
    app = create_app({"DATA_DIR": str(data_dir), "TESTING": True, "SECRET_KEY": "test", "REQUIRE_ACCOUNT": True})
    c = app.test_client()
    page = c.get("/read/43/3").get_data(as_text=True)
    assert ">Settings</span>" in page and 'href="/devotionals"' not in page
    r = c.get("/community")
    gate = c.get(r.headers["Location"]).get_data(as_text=True)
    assert 'data-on="community"' in gate                                  # the Community tab lights up
    tok = re.search(r'name="csrf_token" value="([^"]+)"', gate).group(1)
    c.post("/account/sign-in", data={"csrf_token": tok, "email": "me@example.org", "password": "right-password"})
    page = c.get("/read/43/3").get_data(as_text=True)
    assert 'href="/devotionals"' in page


def _cm(name):
    return open(os.path.join(ROOT, "bible", "static", "cm", name), encoding="utf-8").read()


def test_community_composer_starts_as_a_slim_row():
    js, css = _cm("views/community.js"), _cm("community.css")
    assert "composer((r) => go(`/community?tab=${tab}${r && r.id && !r.held ? `&new=${r.id}` : \"\"}`, { replace: true }), { collapsed: true, name: me.profile.name, me: me.profile })" in js
    assert 'el("button.cm-pill", { type: "button", "aria-expanded": "false", "aria-controls": "cm-compose"' in js
    assert 'form.hidden = true' in js and '"Cancel"' in js and "body.focus()" in js and "pill.focus()" in js
    assert ".cm-compose[hidden], .cm-start[hidden] { display: none; }" in css and "min-height: 44px" in css


def test_overcoming_anxiety_devotional(tmp_path, cloudfake):
    import html
    verses = VERSES + [(19, 55, v, f"Psalm fifty-five verse {v}.") for v in range(1, 12)]
    make_bible(tmp_path / "kjv.sqlite", verses)
    app = create_app({"DATA_DIR": str(tmp_path), "TESTING": True, "SECRET_KEY": "test", "REQUIRE_ACCOUNT": True})
    c = app.test_client()
    assert "need=Devotionals" in c.get("/devotionals/overcoming-anxiety/day/1").headers["Location"]   # still needs an account
    gate = c.get(c.get("/devotionals").headers["Location"]).get_data(as_text=True)
    tok = re.search(r'name="csrf_token" value="([^"]+)"', gate).group(1)
    c.post("/account/sign-in", data={"csrf_token": tok, "email": "me@example.org", "password": "right-password"})

    hub = html.unescape(c.get("/devotionals").get_data(as_text=True))
    assert hub.index("The Turn") < hub.index("Overcoming Anxiety") < hub.index("Spurgeon")
    assert 'href="/devotionals/overcoming-anxiety"' in hub and ">7 days<" in hub and "All 31 days" in hub
    over = html.unescape(c.get("/devotionals/overcoming-anxiety").get_data(as_text=True))
    assert over.count('href="/devotionals/overcoming-anxiety/day/') >= 7 and "Psalm 55:1–8" in over
    assert "Why this journey" not in over and "After Day" not in over
    assert c.get("/devotionals/overcoming-anxiety/begin").status_code == 404           # no introduction page
    assert c.get("/devotionals/overcoming-anxiety/day/8").status_code == 404

    d1 = html.unescape(c.get("/devotionals/overcoming-anxiety/day/1?step=1").get_data(as_text=True))
    assert "Day 1 of 7" in d1 and "The Dread Before Anything Happens" in d1 and "tired of being afraid" in d1
    assert "Listen to today" not in d1                                                  # no narration yet
    assert 'data-url="https://gatherbible.app/devotionals/overcoming-anxiety/day/1"' in d1
    read = c.get("/devotionals/overcoming-anxiety/day/1?step=2").get_data(as_text=True)
    assert "Psalm 55:1–8" in read and "verse 8." in read and "verse 9." not in read     # the passage only
    last = html.unescape(c.get("/devotionals/overcoming-anxiety/day/7?step=6").get_data(as_text=True))
    assert "Back to Overcoming Anxiety" in last and "Read the closing" not in last

    tok = re.search(r'name="csrf-token" content="([^"]+)"', d1).group(1)
    c.post("/devotionals/overcoming-anxiety/day/1", data={"csrf_token": tok, "step": "6", "done": "1"})
    with sqlite3.connect(tmp_path / "study.sqlite") as con:
        rows = con.execute("SELECT devotional, day, done FROM devotional_days").fetchall()
    assert [tuple(r) for r in rows] == [("overcoming-anxiety", 1, 1)]                  # progress per devotional
    assert "1 of 7 days complete" in c.get("/devotionals/overcoming-anxiety").get_data(as_text=True)
    assert "0 of 31 days complete" in c.get("/devotionals/the-turn").get_data(as_text=True)


# ---------------------------------------------------------------- devotionals published from the website

def _new_devo(dv="be-still", days=2):
    day = lambda n: {"day": n, "title": f"Quiet Day {n}", "theme": "Rest", "reading": {"label": "John 3:16", "book": 43, "chapter": 3, "from": 16, "to": 16},
                     "keyVerse": {"ref": "John 3:16", "text": "For God so loved the world"}, "jesus": {"ref": "John 3:16", "text": "For God so loved"},
                     "reflection": ["A short reflection."], "question": "Q?", "turn": "Turn.", "todo": "Do.", "prayer": "Amen.",
                     **({"audio": f"/audio/devotionals/{dv}/day-01.mp3"} if n == 1 else {})}
    return {"id": dv, "title": "Be Still", "subtitle": "Rest in Him.", "tagline": "A 2-day journey", "lede": "Two quiet days.",
            "source": "", "author": "Nathan, Friend Family Ministries", "days": [day(n) for n in range(1, days + 1)]}


class FakeSite:
    def __init__(self, docs):
        self.docs, self.calls, self.down = docs, [], False

    def __call__(self, url):
        self.calls.append(url)
        if self.down:
            raise OSError("offline")
        name = url.rsplit("/", 1)[1]
        if name not in self.docs:
            raise OSError("404")
        return json.loads(json.dumps(self.docs[name]))


def _devo_app(data_dir, monkeypatch, site):
    from bible import devotionals
    monkeypatch.setattr(devotionals, "_fetch", site)
    app = create_app({"DATA_DIR": str(data_dir), "TESTING": True, "SECRET_KEY": "test", "DEVOTIONALS_REMOTE": True})
    return app, devotionals


def test_a_devotional_published_on_the_website_appears_in_the_app(data_dir, monkeypatch):
    site = FakeSite({"index.json": {"devotionals": ["be-still", "the-turn", "bad id!", "broken"]},
                     "be-still.json": _new_devo(), "broken.json": {"id": "broken", "title": "No days"}})
    app, devotionals = _devo_app(data_dir, monkeypatch, site)
    c = app.test_client()
    hub = html.unescape(c.get("/devotionals").get_data(as_text=True))
    assert hub.index("Be Still") < hub.index("The Turn")                 # the website's order
    assert "broken" not in hub and "Overcoming Anxiety" not in hub       # malformed skipped; only listed ones
    assert c.get("/devotionals/broken").status_code == 404
    day = html.unescape(c.get("/devotionals/be-still/day/1?step=2").get_data(as_text=True))
    assert "Quiet Day 1" in day and "John 3:16" in day
    assert 'src="https://gather-bible-media.nyc3.cdn.digitaloceanspaces.com/audio/devotionals/be-still/day-01.mp3"' in day   # narration from media storage
    assert "https://gather-bible-media.nyc3.cdn.digitaloceanspaces.com" in c.get("/devotionals").headers["Content-Security-Policy"].split("media-src")[1].split(";")[0]
    # Kept in the data folder for offline use.
    saved = json.load(open(os.path.join(str(data_dir), "devotionals-cache", "index.json")))
    assert saved["devotionals"][0] == "be-still"
    # Checked again at most every 10 minutes, in the background.
    n = len(site.calls)
    c.get("/devotionals")
    assert len(site.calls) == n


def test_offline_uses_the_saved_copy_then_the_bundled_devotionals(data_dir, monkeypatch):
    site = FakeSite({"index.json": {"devotionals": ["be-still", "the-turn"]}, "be-still.json": _new_devo()})
    app, devotionals = _devo_app(data_dir, monkeypatch, site)
    app.test_client().get("/devotionals")                                 # first run online: saved to disk
    site.down = True
    app2 = create_app({"DATA_DIR": str(data_dir), "TESTING": True, "SECRET_KEY": "test", "DEVOTIONALS_REMOTE": True})
    hub = html.unescape(app2.test_client().get("/devotionals").get_data(as_text=True))
    assert "Be Still" in hub and "The Turn" in hub                        # offline: the saved copy
    import shutil
    shutil.rmtree(os.path.join(str(data_dir), "devotionals-cache"))
    app3 = create_app({"DATA_DIR": str(data_dir), "TESTING": True, "SECRET_KEY": "test", "DEVOTIONALS_REMOTE": True})
    hub = html.unescape(app3.test_client().get("/devotionals").get_data(as_text=True))
    assert "Be Still" not in hub and "The Turn" in hub and "Overcoming Anxiety" in hub   # nothing saved: bundled


# ---------------------------------------------------------------- the devotional library

def test_library_hub_groups_devotionals_and_shows_the_classics(turn_dir):
    import html
    from bible import devotionals as dv
    app = create_app({"DATA_DIR": str(turn_dir), "TESTING": True, "SECRET_KEY": "test"})
    c = app.test_client()
    hub = html.unescape(c.get("/devotionals").get_data(as_text=True))
    assert hub.index("The Turn") < hub.index("Overcoming Anxiety") < hub.index("devos-sechead\">Classics<")
    assert hub.index("devos-sechead\">Classics<") < hub.index("Daily Light on the Daily Path") < hub.index("Faith’s Checkbook") < hub.index("Spurgeon’s Morning")
    assert "Samuel Bagster &amp; Sons, 1875" in c.get("/devotionals").get_data(as_text=True)
    # Grouping and seasons follow the website's rules.
    its = [{"t": {"id": "the-turn"}}, {"t": {"id": "grief", "category": "Topics"}}, {"t": {"id": "advent", "category": "Seasons"}},
           {"t": {"id": "john", "category": "Bible journeys"}}, {"t": {"id": "x", "category": "Odd"}}]
    assert [n for n, _ in dv.group_library(its)] == ["Featured", "Topics", "Seasons", "Bible journeys"]
    assert [i["t"]["id"] for i in dv.group_library(its)[0][1]] == ["the-turn", "x"]
    import datetime as d
    assert dv.easter(2027) == d.date(2027, 3, 28) and dv.easter(2026) == d.date(2026, 4, 5)
    assert dv.in_season({"id": "advent"}, d.date(2026, 12, 21)) and not dv.in_season({"id": "advent"}, d.date(2026, 12, 26))
    assert dv.in_season({"id": "holy-week"}, d.date(2027, 3, 25)) and dv.in_season({"id": "fresh-start"}, d.date(2027, 1, 3))
    assert not dv.in_season({"id": "grief"}, d.date(2027, 1, 3))


def test_daily_classics_read_by_date_with_morning_and_evening(turn_dir):
    import html
    from bible import devotionals as dv
    app = create_app({"DATA_DIR": str(turn_dir), "TESTING": True, "SECRET_KEY": "test"})
    c = app.test_client()
    page = html.unescape(c.get("/devotionals/daily-light?date=07-04&part=evening").get_data(as_text=True))
    assert "July 4" in page and "Morning</a>" in page and 'aria-selected="true" aria-current="page">Evening' in page
    assert "Jesus Christ the righteous" in page and "date=07-03" in page and "date=07-05" in page
    leap = html.unescape(c.get("/devotionals/faiths-checkbook?m=2&d=29").get_data(as_text=True))
    assert "February 29" in leap and "date=03-01" in leap and "<h2>" in leap
    assert "Back to today" in leap
    assert c.get("/devotionals/faiths-checkbook/day/1").status_code == 404      # not a guided journey
    assert c.get("/devotionals/daily-light/begin").status_code == 404
    assert dv.step_key("12-31", 1) == "01-01" and dv.step_key("03-01", -1) == "02-29" and not dv.valid_key("02-30")
    for name in ("daily-light", "faiths-checkbook"):          # every day of the year is there
        assert sum(len(dv.daily_month(name, f"{m:02d}")) for m in range(1, 13)) == 366
    assert dv.valid_month({"01": {"verse": {"ref": "Ps 1:1", "text": "Blessed"}, "paragraphs": ["x"]}})
    assert not dv.valid_month({"01": {"paragraphs": [1]}}) and not dv.valid_month({"1x": {}})
    assert dv.valid({"id": "z", "type": "daily", "title": "Z", "author": "A"}, "z") and not dv.valid({"id": "z", "type": "daily"}, "z")


def test_devotional_search_matching_and_hub_filters(turn_dir):
    import html
    from bible import devotionals as dv
    anx = {"id": "overcoming-anxiety", "title": "Overcoming Anxiety", "tags": ["anxiety", "worry", "fear"],
           "days": [{"title": "The Dread Before Anything Happens", "theme": "Naming the fear honestly"}]}
    adv = {"id": "advent", "title": "Advent", "category": "Seasons", "tags": ["christmas", "nativity"]}
    for q in ("worry", "worried", "worrying", "WORRIES", "anx", "dread", "honest", ""):
        assert dv.matches(anx, q), q
    assert dv.matches(adv, "Christmas") and dv.matches(adv, "Chrïstmas") and dv.matches(adv, "nativity seasons")
    assert not dv.matches(adv, "worry") and not dv.matches(anx, "christmas")
    assert dv.stem("praying") == "pray" and dv.fold("Nathan’s Café") == "nathans cafe"
    app = create_app({"DATA_DIR": str(turn_dir), "TESTING": True, "SECRET_KEY": "test"})
    hub = html.unescape(app.test_client().get("/devotionals").get_data(as_text=True))
    assert 'class="devos-search"' in hub and "devosearch.js" in hub and "No devotionals match." in hub
    for name in ("All", "Featured", "Topics", "Seasons", "Bible journeys", "Classics"):
        assert f'data-section="{name}" aria-pressed' in hub
    assert 'data-section="Featured" data-words="overcoming overcom anxiety' in hub and " worry " in hub
    assert 'data-section="Classics" data-words="daily light on the path' in hub


# ---------------------------------------------------------------- joining the Community

class FakeCommunity(FakeCloud):
    """FakeCloud plus the Community profile API; "nathanfriend" is already taken."""
    def __init__(self, profile=None):
        super().__init__()
        self.profile, self.tried = profile, []

    def __call__(self, method, url, body=None, headers=None):
        if "grant_type=refresh_token" in url:
            return 200, {"access_token": "tok2", "refresh_token": "ref2", "expires_in": 3600 * 24 * 365}
        if url.endswith("/v1/profile"):
            if method == "POST":
                self.tried.append(body["handle"])
                if body["handle"] == "nathanfriend":
                    return 409, {"error": {"code": "handle_taken", "message": f"@{body['handle']} is taken."}}
                self.profile = {"name": body["name"], "handle": body["handle"]}
            return 200, {"profile": self.profile}
        return super().__call__(method, url, body, headers)


def _welcome_app(data_dir, monkeypatch, profile=None):
    from bible import cloud
    fake = FakeCommunity(profile)
    monkeypatch.setattr(cloud, "_http", fake)
    app = create_app({"DATA_DIR": str(data_dir), "TESTING": True, "SECRET_KEY": "test", "COMMUNITY_WELCOME": True})
    return app, app.test_client(), fake


def _sign_in(c, email="nathan.friend@example.org", nxt="/read/43/3"):
    tok = csrf(c)
    return tok, c.post("/account/sign-in", data={"csrf_token": tok, "email": email, "password": "right-password", "next": nxt})


def test_community_name_and_handle_suggestions():
    from bible import cloud
    assert cloud.suggest_name("nathan.friend42@example.org") == "Nathan Friend"
    assert cloud.suggest_name("x@y.org", "Nathan Friend") == "Nathan Friend"
    assert cloud.suggest_name("") == "Friend"
    assert cloud.suggest_handle("Nathan Friend") == "nathanfriend"
    assert cloud.suggest_handle("José Núñez") == "josenunez"
    assert cloud.suggest_handle("", "jo@x.org") == "jofriend"
    assert cloud.handle_try("nathanfriend", 1) == "nathanfriend2"
    assert re.fullmatch(r"abcdefghijklmnopq\d{3}", cloud.handle_try("abcdefghijklmnopqrst", 3, lambda: 0.5))
    day = 86400
    assert cloud.should_remind({}, 100 * day)
    assert not cloud.should_remind({"declinedAt": 98 * day}, 100 * day)
    assert cloud.should_remind({"declinedAt": 90 * day}, 100 * day)
    assert not cloud.should_remind({"declinedAt": 90 * day}, 100 * day, True)
    assert not cloud.should_remind({"lastShown": 10 * day, "reminders": 4}, 100 * day)
    assert not cloud.should_remind({"member": True}, 100 * day)


def test_first_sign_in_without_a_profile_offers_the_community(data_dir, monkeypatch):
    app, c, fake = _welcome_app(data_dir, monkeypatch)
    tok, r = _sign_in(c)
    assert r.status_code == 302 and "/welcome?next=" in r.headers["Location"]
    page = html.unescape(c.get(r.headers["Location"]).get_data(as_text=True))
    assert "Welcome to Gather Bible" in page and "Join the Community" in page and "Not now" in page
    assert "Nathan Friend" in page and "@nathanfriend" in page and "See how the app works" in page
    # One tap: the suggested @handle is taken, so a number goes on the end.
    r = c.post("/welcome/join", data={"csrf_token": tok, "name": "Nathan Friend", "handle": "nathanfriend",
                                       "suggested": "nathanfriend", "next": "/read/43/3"})
    done = html.unescape(r.get_data(as_text=True))
    assert "You're in" in done and "@nathanfriend2" in done and "Find friends" in done and "Start reading" in done
    assert fake.tried == ["nathanfriend", "nathanfriend2"]
    # A handle typed by hand isn't changed behind their back.
    r = c.post("/welcome/join", data={"csrf_token": tok, "name": "N", "handle": "nathanfriend", "suggested": "other", "next": "/"})
    assert "is taken" in html.unescape(r.get_data(as_text=True))
    # Signed in again later: a member goes straight on.
    _, r = _sign_in(c)
    assert r.headers["Location"].endswith("/read/43/3")


def test_with_a_profile_sign_in_goes_straight_on(data_dir, monkeypatch):
    app, c, fake = _welcome_app(data_dir, monkeypatch, profile={"name": "N", "handle": "n1"})
    _, r = _sign_in(c)
    assert r.headers["Location"].endswith("/read/43/3")


def test_not_now_and_the_occasional_reminder(data_dir, monkeypatch):
    import time as _time
    from bible import cloud
    app, c, fake = _welcome_app(data_dir, monkeypatch)
    tok, r = _sign_in(c)
    assert "/welcome" in r.headers["Location"]
    c.get(r.headers["Location"])
    r = c.post("/welcome/later", data={"csrf_token": tok, "next": "/read/43/3"})
    assert r.headers["Location"].endswith("/read/43/3")
    _, r = _sign_in(c)
    assert r.headers["Location"].endswith("/read/43/3"), "the welcome shows once"
    # Not in the same session as Not now, and not within a week.
    assert "data-cm-remind" not in c.get("/read/43/3").get_data(as_text=True)
    c2 = app.test_client()
    _sign_in(c2)
    assert "data-cm-remind" not in c2.get("/read/43/3").get_data(as_text=True)
    real = _time.time
    monkeypatch.setattr(cloud.time, "time", lambda: real() + 8 * 86400)
    page = c2.get("/read/43/3").get_data(as_text=True)
    assert "data-cm-remind" in page and "welcome.js" in page
    tok2 = csrf(c2)
    assert c2.post("/welcome/check", json={}, headers={"X-CSRF-Token": tok2}).get_json() == {"show": True}
    assert c2.post("/welcome/check", json={}, headers={"X-CSRF-Token": tok2}).get_json() == {"show": False}, "once a week"
    # One-tap Join from the card.
    r = c2.post("/welcome/join", json={}, headers={"X-CSRF-Token": tok2}).get_json()
    assert r["ok"] and r["profile"]["handle"] == "nathanfriend2"
    monkeypatch.setattr(cloud.time, "time", lambda: real() + 30 * 86400)
    assert "data-cm-remind" not in c2.get("/read/43/3").get_data(as_text=True), "members aren't reminded"

# ---------------------------------------------------------------- how to use, and the welcome card

def test_help_page_shows_the_guide_safely(client):
    page = client.get("/help").get_data(as_text=True)
    assert "How to use Gather Bible" in page and 'href="#verse-tools"' in page and 'id="troubleshooting"' in page
    assert "<strong>Sign in</strong>" in page and "**" not in page           # bold marks become <strong>
    assert "<table>" in page and "Posting only" in page
    with open(os.path.join(ROOT, "bible", "data", "help.json"), encoding="utf-8") as f:
        assert len(json.load(f)["sections"]) >= 10
    assert 'href="/help"' in client.get("/settings").get_data(as_text=True)
    read = client.get("/read/43/3").get_data(as_text=True)
    assert read.count('href="/help"') >= 2                                  # ⋯ menu and the side menu


def test_welcome_card_shows_once_per_profile(client):
    page = client.get("/read/43/3").get_data(as_text=True)
    assert "Welcome to Gather Bible" in page and "Take the quick tour" in page
    tok = re.search(r'name="csrf_token" value="([^"]+)"', page).group(1)
    r = client.post("/welcome/dismiss", data={"csrf_token": tok, "next": "/read/43/3"})
    assert r.status_code == 302 and r.headers["Location"].endswith("/read/43/3")
    assert "Welcome to Gather Bible" not in client.get("/read/43/3").get_data(as_text=True)
    assert client.post("/welcome/dismiss", data={"csrf_token": tok, "next": "//evil.example"}).headers["Location"] == "/"


def test_taking_the_tour_also_dismisses_the_welcome(client):
    assert "Welcome to Gather Bible" in client.get("/read/43/3").get_data(as_text=True)
    assert client.get("/help?from=welcome").status_code == 200
    assert "Welcome to Gather Bible" not in client.get("/read/43/3").get_data(as_text=True)
def test_verse_image_posts_draw_the_same_picture(client):
    """The image sheet carries the translation name and account flag, can post the image, and Community
    redraws a posted image from the same settings (not a plain quote)."""
    page = client.get("/read/43/3").get_data(as_text=True)
    assert 'data-trans-name="King James Version"' in page
    js = open(os.path.join(ROOT, "bible", "static", "everyday.js"), encoding="utf-8").read()
    assert "window.NBRDrawVerseImage = draw" in js and 'kind: "image"' in js and "translation_name: transName" in js
    cm = _cm("views/community.js")
    assert 'p.kind === "image"' in cm and 'import { draw } from "../everyday.js"' in cm and "canvas.cm-image" in cm
    assert ".cm-image {" in _cm("community.css")


def test_quick_tour_is_wired_on_desktop(client):
    import html as _h
    read = _h.unescape(client.get("/read/43/3").get_data(as_text=True))
    assert "tour.js" in read and "data-tour-start" in read and "Take the quick tour" in read
    assert 'class="welcome-guide"' in read                                    # the full guide stays one tap away
    assert "data-tour-start" in client.get("/help").get_data(as_text=True)
    assert "data-tour-start" in client.get("/settings").get_data(as_text=True)
    src = client.get("/static/tour.js")
    body = src.get_data(as_text=True); src.close()
    assert "Skip tour" in body and "Bible and Community" in body and '"Escape"' in body


def test_terms_page(client):
    import html as _h
    page = _h.unescape(client.get("/terms").get_data(as_text=True))
    assert "Terms and disclosures" in page and "December 21, 2026" in page
    for s in ("Community rules", "Not professional advice", "988", "support@friendfamilyministries.org", "at least 13", "as is"):
        assert s in page, s
    body = page.split("<article", 1)[1].split("</article>", 1)[0]
    assert not re.search(r"\b(AI|artificial intelligence|Claude|Anthropic|OpenAI|GPT)\b", body)
    assert 'href="/terms"' in client.get("/help").get_data(as_text=True)
    assert 'href="/terms"' in client.get("/settings").get_data(as_text=True)
def test_community_comments_reactions_and_link_cards(data_dir, cloudfake):
    from bible import cloud
    seen = []
    base = cloudfake.__call__

    def fake(method, url, body=None, headers=None):
        if "/v1/posts" in url or "/v1/comments" in url:
            seen.append((method, url, body))
            if url.endswith("/comments?last=3"):
                return 200, {"post": 7, "total": 1, "comments": [{"id": 1, "body": "Amen", "author": {"handle": "don", "name": "Don"}}], "next": None}
            return 200, {"ok": True}
        return base(method, url, body, headers)
    cloud._http = fake
    app = create_app({"DATA_DIR": str(data_dir), "TESTING": True, "SECRET_KEY": "test", "REQUIRE_ACCOUNT": True})
    c = app.test_client()
    tok = csrf(c)
    c.post("/account/sign-in", data={"csrf_token": tok, "email": "me@example.org", "password": "right-password"})
    page = c.get("/community").get_data(as_text=True)
    assert "cm/boot.js" in page and 'data-acct data-cloud="me@example.org"' in page
    # Comments and the new reactions pass through to the API.
    assert c.get("/api/community/posts/7/comments?last=3").get_json()["total"] == 1
    assert post_json(c, "/api/community/posts/7/comments", {"body": "Praying for you"}, tok).status_code == 200
    assert seen[-1][0] == "POST" and seen[-1][1].endswith("/v1/posts/7/comments") and seen[-1][2]["body"] == "Praying for you"
    assert c.delete("/api/community/comments/3", headers={"X-CSRF-Token": tok}).status_code == 200
    assert seen[-1][0] == "DELETE" and seen[-1][1].endswith("/v1/comments/3")
    assert post_json(c, "/api/community/posts/7/react", {"kind": "love", "on": True}, tok).status_code == 200
    assert c.get("/api/community/comments/abc").status_code == 404
    # Links to the website show as cards: what they point to, looked up here.
    info = lambda p: c.get("/api/link-info", query_string={"path": p}).get_json()
    t = info("/devotionals/the-turn/day/3")
    assert t["title"] == "The Turn" and t["sub"].startswith("Day 3: ")
    assert info("/devotionals/the-turn")["title"] == "The Turn"
    assert info("/read/43/3#v16")["title"] == "John 3:16"
    assert info("/devotionals")["title"] == "Devotionals"
    assert info("/somewhere")["title"] == "Open in Gather Bible"
    assert info("/devotionals/no-such-one/day/1")["title"] == "Open in Gather Bible"
    # The shared link cards (bible/static/cm/data.js) read titles and book names from this app.
    d = c.get("/api/devotional-info/the-turn").get_json()
    assert d["title"] == "The Turn" and d["days"][2]["day"] == 3 and d["days"][2]["title"]
    assert c.get("/api/devotional-info/no-such-one").status_code == 404
    assert c.get("/api/devotional-info/..%2Fsecret").status_code == 404
    assert c.get("/api/books").get_json()["books"][42] == "John"
    # The share composer on devotional pages uses the same link cards.
    assert "postlinks.js" in c.get("/devotionals").get_data(as_text=True)


def test_notifications_bell_and_moderator_removal(data_dir, cloudfake):
    """Signed-in pages carry the bell; its list comes through the Community proxy. Delete only shows on
    your own posts and comments; a moderator's removal sits in the ⋯ menu with its own confirm."""
    from bible import cloud
    seen = []
    base = cloudfake.__call__

    def fake(method, url, body=None, headers=None):
        if "/v1/notifications" in url:
            seen.append((method, url))
            return 200, {"seen_at": None, "unread": 1, "requests": 1, "items": []}
        return base(method, url, body, headers)
    cloud._http = fake
    app = create_app({"DATA_DIR": str(data_dir), "TESTING": True, "SECRET_KEY": "test", "REQUIRE_ACCOUNT": True})
    c = app.test_client()
    tok = csrf(c)
    assert "data-cloud" not in c.get("/account/sign-in").get_data(as_text=True)
    c.post("/account/sign-in", data={"csrf_token": tok, "email": "me@example.org", "password": "right-password"})
    page = c.get("/read/43/3").get_data(as_text=True)
    assert "data-acct data-cloud=" in page and "cm/boot.js" in page and "cm/community.css" in page
    assert c.get("/api/community/notifications").get_json()["unread"] == 1
    assert post_json(c, "/api/community/notifications/seen", {}, tok).status_code == 200
    assert [m for m, _ in seen] == ["GET", "POST"] and seen[-1][1].endswith("/v1/notifications/seen")
    assert c.get("/api/community/notifications/other").status_code == 404
    js = _cm("notify.js")
    assert "friends/respond" in js and "Mark all read" in js and "has-dot" in js and "60 * 1000" in js
    cm = _cm("views/community.js")
    assert "p.mine && p.can_delete" in cm and "c.mine && c.can_delete" in cm
    assert "Remove post (moderator)" in cm and "Remove comment (moderator)" in cm and "someone else's post" in cm
    assert 'q.get("open") === "comments"' in cm


def test_devotionals_come_from_the_api_first_then_the_website(data_dir, monkeypatch):
    """Devotional Studio publishes to the API, so the app reads it first; the website's copy is the fallback."""
    from bible import devotionals as dmod
    api_doc = _new_devo("be-still")
    api_doc["title"] = "Be Still (just published)"
    calls = []

    def fetch(url):
        calls.append(url)
        name = url.rsplit("/", 1)[1]
        if url.startswith(dmod.API_REMOTE):
            if fetch.api_down:
                raise OSError("api down")
            return json.loads(json.dumps({"index.json": {"devotionals": ["be-still", "the-turn"]}, "be-still.json": api_doc}[name]))
        return json.loads(json.dumps({"index.json": {"devotionals": ["be-still", "the-turn"]}, "be-still.json": _new_devo("be-still")}[name]))
    fetch.api_down = False
    app, devotionals = _devo_app(data_dir, monkeypatch, fetch)
    c = app.test_client()
    assert "Be Still (just published)" in html.unescape(c.get("/devotionals").get_data(as_text=True))
    assert calls[0] == dmod.API_REMOTE + "/index.json"
    assert not any(u.startswith(dmod.REMOTE) for u in calls if not u.endswith("the-turn.json"))
    # With the API down, the website's copy is used.
    fetch.api_down = True
    calls.clear()
    with app.app_context():
        assert devotionals.refresh_now()
    assert calls[0].startswith(dmod.API_REMOTE) and any(u == dmod.REMOTE + "/index.json" for u in calls)
    assert "Be Still (just published)" not in html.unescape(c.get("/devotionals").get_data(as_text=True))


def test_community_code_is_the_websites_byte_for_byte():
    """The desktop Community page runs the website's own Community code and styles. bible/static/cm holds
    exact copies (scripts/sync_community.py refreshes them from the website); SHARED.json records each
    file's hash, so a hand edit here fails until it's made on the website and synced back."""
    import hashlib
    import json as _json
    cm = os.path.join(ROOT, "bible", "static", "cm")
    shared = _json.load(open(os.path.join(cm, "SHARED.json"), encoding="utf-8"))
    assert set(shared) == {"views/community.js", "postlinks.js", "util.js", "welcome.js", "everyday.js", "notify.js", "mentions.js", "churches.js", "churchlife.js", "community.css",
                           "lamp.css", "path.js", "views/lamp.js", "messages.js", "avatar.js", "checkin.js", "miniplayer.js",
                           "views/home.js", "views/talks.js", "views/profile.js", "views/about.js", "pages.css",
                           "views/findchurch.js", "feedmix.js", "interests.js", "churchclaim.js", "churchteams.js", "stories.js",
                           "storyeditor.js", "views/videos.js", "partner.js", "views/churchclaim.js", "qr.js",
                           "devoshare.js", "tour.js", "churchtools.js", "songlinks.js", "alarms.js", "sundaymode.js", "views/sunday.js",
                           "views/sundayplan.js", "views/reminders.js", "views/family.js", "qrshare.js"}
    for name, meta in shared.items():
        with open(os.path.join(cm, name), "rb") as f:
            assert hashlib.sha256(f.read()).hexdigest() == meta["sha256"], f"{name} differs from the website's {meta['web']}"
    # Only the small adapters are the desktop's own; every module the shared code imports is here.
    own = {"account.js", "main.js", "data.js", "boot.js", "store.js", "common.js", "plans.js", "reminders.js", "live.js"}
    present = {os.path.relpath(os.path.join(d, n), cm).replace(os.sep, "/") for d, _, ns in os.walk(cm) for n in ns}
    assert present == set(shared) | own | {"SHARED.json"}
    for name in shared:
        if name.endswith(".js"):
            for imp in re.findall(r'(?:from |import\()"(\.{1,2}/[^"]+)"', _cm(name)):
                target = os.path.normpath(os.path.join(os.path.dirname(name), imp)).replace(os.sep, "/")
                assert target in present, f"{name} imports {imp}"
    # The adapters talk to this app's server, never straight to the website or the API.
    adapters = "".join(_cm(n) for n in own)
    assert "/api/community/" in adapters and "workers.dev" not in adapters and "supabase" not in adapters


def test_shared_community_modules_are_served_as_javascript(client):
    for path in ("/static/cm/boot.js", "/static/cm/views/community.js", "/static/cm/community.css"):
        r = client.get(path)
        assert r.status_code == 200, path
        assert r.mimetype == ("text/css" if path.endswith(".css") else "text/javascript"), path
        r.close()


def test_community_proxy_reaches_churches_and_church_life():
    """The desktop's Community runs the website's church pages, so their API paths go through."""
    from bible.cloud import COMMUNITY_PATHS as P
    for ok in ("churches", "churches/all", "churches/lookup", "churches/join", "churches/12/members", "churches/12/settings",
               "churches/12/home", "churches/12/prayers", "churches/12/prayers/5/pray", "churches/12/events/3/rsvp",
               "churches/12/groups/4/members", "churches/12/plans/2/days/7/comments", "churches/12/plans/2/comments/9",
               "churches/12/sermons/1/notes", "churches/12/serve/8/withdraw"):
        assert P.match(ok), ok
    for bad in ("churches/../admin", "churches/12/events/3/rsvp/../../x", "admin/users", "churches/x"):
        assert not P.match(bad), bad


def test_home_talks_and_profiles_run_the_websites_pages(client):
    """Home, Talks, profiles and Our mission are the website's own pages, drawn into #view; the Talks
    list is bundled and its recordings play from the website."""
    for path, page in [("/home", "home"), ("/talks", "talks"), ("/about", "about"), ("/me", "me"), ("/u/pastordave", "profile")]:
        r = client.get(path)
        assert r.status_code == 200, path
        assert f'data-spa="{page}"' in r.get_data(as_text=True)
    assert client.get("/u/bad handle!").status_code == 404
    t = client.get("/api/lamp-data/talks").get_json()
    assert len(t["episodes"]) > 50 and t["episodes"][0]["audio"].startswith("https://gatherbible.app/audio/talks/")
    csp = client.get("/home").headers["Content-Security-Policy"]
    assert "https://gatherbible.app" in csp
    nav = client.get("/home").get_data(as_text=True)
    assert 'href="/talks"' in nav and 'href="/home"' in nav


def test_find_a_church_and_the_new_plans_pages(client):
    html = client.get("/churches").get_data(as_text=True)
    assert 'data-spa="churches"' in html and "Find a church" in html
    assert client.get("/api/public/v1/places/photo?name=../../x").status_code == 404
    r = client.get("/api/public/v1/places/photo?name=places/abc/photos/def")
    assert r.status_code == 302 and r.headers["Location"].startswith("https://gatherbible.app/v1/places/photo?name=places%2Fabc")
    html = client.get("/plans").get_data(as_text=True)
    for label in ("Start here", "Seasons", "For life&#39;s moments", "Book by book", "The whole Bible"):
        assert label in html
    assert "When You&#39;re Anxious" in html or "When You're Anxious" in html
