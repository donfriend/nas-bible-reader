"""Tests for NAS Bible Reader. Run: python -m pytest tests"""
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
    flat = [x for d in plans.schedule("bible-year", chapters) for x in d]
    assert flat == [(b, c) for b in range(1, 67) for c in range(1, 21)]
    assert plans.describe([(1, 1), (1, 2), (1, 3), (40, 1)]) == "Genesis 1\u20133, Matthew 1"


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
    assert "Add them back" in page and "prepared for this app by Claude" in page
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
         "digest": "sha256:" + "cd" * 32, "size": 10}]}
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


# ---------------------------------------------------------------- sermons

def _new_sermon(client, tok, title="All things for good", passage="Romans 8:28"):
    r = client.post("/sermons/new", data={"csrf_token": tok, "title": title, "passage": passage})
    assert r.status_code == 302
    return int(re.search(r"/sermons/(\d+)", r.headers["Location"]).group(1))


def test_sermon_create_edit_delete(client):
    tok = csrf(client)
    assert 'href="/sermons"' in client.get("/read/43/3").get_data(as_text=True)
    sid = _new_sermon(client, tok)
    page = client.get(f"/sermons/{sid}").get_data(as_text=True)
    assert "All things for good" in page and "work together for good" in page   # passage text shown
    assert page.count("data-point>") >= 3 and "sermon.js" in page and "<script>" not in page
    body = {"title": "Good, always", "passage": "Romans 8:28", "big_idea": "God works all things for good.",
            "introduction": "A hard week.", "conclusion": "Rest.", "response": "Trust him.", "notes": "",
            "points": [{"heading": "God is at work", "verses": "John 3:16", "explanation": "x",
                        "illustration": "", "application": "Pray"},
                       {"heading": "", "verses": "", "explanation": "", "illustration": "", "application": ""}]}
    r = post_json(client, f"/api/sermons/{sid}", body, tok)
    assert r.status_code == 200 and r.json["saved"]
    page = client.get(f"/sermons/{sid}").get_data(as_text=True)
    assert "Good, always" in page and "God is at work" in page and page.count("data-point>") == 3  # blank points are kept (+template)
    assert "Good, always" in client.get("/sermons").get_data(as_text=True)
    # the plain form (no JavaScript) saves too
    client.post(f"/sermons/{sid}", data={"csrf_token": tok, "title": "Plain", "passage": "Romans 8:28",
                                         "point_heading": ["One", "Two"], "point_verses": ["", "Psalm 23:1"],
                                         "point_explanation": ["", ""], "point_illustration": ["", ""],
                                         "point_application": ["", ""]})
    page = client.get(f"/sermons/{sid}").get_data(as_text=True)
    assert "Plain" in page and 'value="Two"' in page and 'value="Psalm 23:1"' in page
    client.post(f"/sermons/{sid}/delete", data={"csrf_token": tok})
    assert client.get(f"/sermons/{sid}").status_code == 404
    assert "No sermons yet" in client.get("/sermons").get_data(as_text=True)


def test_sermon_preach_and_export(client):
    tok = csrf(client)
    sid = _new_sermon(client, tok, "Loved", "John 3:16-17")
    post_json(client, f"/api/sermons/{sid}", {
        "title": "Loved", "passage": "John 3:16-17", "big_idea": "God gave his Son.",
        "points": [{"heading": "The giver", "verses": "Romans 8:28; Nowhere 9:9", "explanation": "See Psalm 23:1.",
                    "illustration": "A gift", "application": "Receive"}]}, tok)
    page = client.get(f"/sermons/{sid}/preach").get_data(as_text=True)
    assert "God gave his Son." in page and "The giver" in page
    assert "work together for good" in page          # supporting verse text pulled in
    assert "God sent not his Son" in page            # passage verse 17
    assert 'href="/read/19/23#v1"' in page           # references in text are linked
    assert "Nowhere 9:9" in page                     # unknown references kept as written
    assert "printing" in client.get(f"/sermons/{sid}/preach?print=1").get_data(as_text=True)
    md = client.get(f"/sermons/{sid}/export.md")
    assert md.mimetype == "text/markdown" and 'filename="Loved.md"' in md.headers["Content-Disposition"]
    text = md.get_data(as_text=True)
    assert text.startswith("# Loved") and "**Big idea:** God gave his Son." in text
    assert "## 1. The giver" in text and "*Scripture:* Romans 8:28; Nowhere 9:9" in text and "For God so loved" in text


def test_sermon_helpers_and_search(client):
    tok = csrf(client)
    _import(client, tok, "from,to,note\nRomans 8:28,John 3:16,God's love\n", "x.csv", source="t")
    post_json(client, "/api/note", {"book": 45, "chapter": 8, "verse": 28, "note": "My favourite", "tags": ""}, tok)
    post_json(client, "/api/highlight", {"book": 45, "chapter": 8, "verse": 28, "color": "green"}, tok)
    h = client.get("/api/sermons/helpers?ref=Romans 8:28").json
    assert h["ok"] and h["label"] == "Romans 8:28"
    assert h["crossrefs"][0]["label"] == "John 3:16" and h["crossrefs"][0]["note"] == "God's love"
    assert h["notes"][0]["note"] == "My favourite" and h["highlights"][0]["color"] == "green"
    assert h["history"] == [] and h["ai"] is False
    assert client.get("/api/sermons/helpers?ref=nonsense").json["ok"] is False
    p = client.get("/api/sermons/passage?ref=John 3:16-17").json
    assert [v["n"] for v in p["verses"]] == [16, 17]
    s = client.get("/api/sermons/search?q=shepherd").json
    assert s["total"] == 1 and s["rows"][0]["label"] == "Psalms 23:1" and "<mark>" in s["rows"][0]["html"]
    sid = _new_sermon(client, tok)
    r = post_json(client, f"/api/sermons/{sid}/suggest", {"section": "big_idea"}, tok)
    assert r.status_code == 501   # AI hook present but not configured


def test_sermons_are_per_profile_and_need_csrf(client):
    tok = csrf(client)
    sid = _new_sermon(client, tok, "Mine")
    # CSRF required for every change
    assert client.post("/sermons/new", data={"title": "x"}).status_code == 400
    assert client.post(f"/api/sermons/{sid}", json={"title": "Hacked"}).status_code == 400
    assert client.post(f"/sermons/{sid}/delete").status_code == 400
    assert "Mine" in client.get(f"/sermons/{sid}").get_data(as_text=True)
    # another profile can't see, change or delete it
    client.post("/profiles/new", data={"csrf_token": tok, "name": "Anna"})
    assert "Mine" not in client.get("/sermons").get_data(as_text=True)
    assert client.get(f"/sermons/{sid}").status_code == 404
    assert client.get(f"/sermons/{sid}/preach").status_code == 404
    assert client.get(f"/sermons/{sid}/export.md").status_code == 404
    assert post_json(client, f"/api/sermons/{sid}", {"title": "Hacked"}, tok).status_code == 404
    client.post(f"/sermons/{sid}/delete", data={"csrf_token": tok})
    client.post("/login/1", data={"csrf_token": tok})
    assert "Mine" in client.get(f"/sermons/{sid}").get_data(as_text=True)
